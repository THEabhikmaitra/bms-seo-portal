"""
BMS Open-Source Browser Agent Sidecar (MIT / Playwright + browser-use 1.0 + Ollama / Llama)
Runs locally at http://127.0.0.1:8091 and connects to BMS /agent and /outreach.
Supports isolated per-project / per-account Chrome profiles (.chrome-profiles/<sessionKey>)
plus AES-decrypted auto-login credentials without logging secrets.
Never bypasses CAPTCHAs or anti-bot walls — escalates cleanly to HITL pause.
"""

import asyncio
from collections import defaultdict, deque
from datetime import datetime
import json
import logging
import os
import re
import subprocess
from typing import Any, Optional

os.environ.setdefault("ANONYMIZED_TELEMETRY", "false")

from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="BMS Browser-Use RAG Sidecar", version="1.5.0")

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
PROFILES_ROOT = os.path.join(BASE_DIR, ".chrome-profiles")
os.makedirs(PROFILES_ROOT, exist_ok=True)

OLLAMA_BASE = os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/")
OLLAMA_MODEL = os.environ.get("OLLAMA_BROWSER_MODEL", "qwen2.5:3b")
CHROME_PATH = os.environ.get(
    "CHROME_EXECUTABLE_PATH",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
)

CHROME_LOCKS: dict[str, asyncio.Lock] = defaultdict(asyncio.Lock)
LOG_RING: deque[dict[str, str]] = deque(maxlen=120)


def _push_log(level: str, msg: str) -> None:
    LOG_RING.append(
        {
            "ts": datetime.now().strftime("%H:%M:%S"),
            "level": level.lower(),
            "msg": str(msg or "").strip()[:300],
        }
    )


def _resolve_profile_dir(session_key: str) -> tuple[str, str]:
    safe = re.sub(r"[^a-zA-Z0-9_-]", "", str(session_key or "default"))[:32] or "default"
    p = os.path.join(PROFILES_ROOT, safe)
    os.makedirs(p, exist_ok=True)
    return safe, p


class _RingHandler(logging.Handler):
    def emit(self, record: logging.LogRecord) -> None:
        try:
            text = self.format(record)
            if text and (
                "browser_use" in record.name
                or "bms" in record.name
                or record.levelno >= logging.WARNING
            ):
                _push_log(record.levelname, text)
        except Exception:
            pass


_ring_handler = _RingHandler()
_ring_handler.setFormatter(logging.Formatter("%(name)s: %(message)s"))
logging.getLogger("browser_use").addHandler(_ring_handler)
logging.getLogger("browser_use").setLevel(logging.INFO)


class AiKeysPayload(BaseModel):
    preferredProvider: str = "auto"
    modelName: str = ""
    groq: str = ""
    openrouter: str = ""
    nvidia_nim: str = ""
    gemini: str = ""


class CredentialsPayload(BaseModel):
    accountId: Optional[int] = None
    loginUrl: str = ""
    username: str = ""
    password: str = ""


class ExecuteRequest(BaseModel):
    targetSiteUrl: str
    clientTargetUrl: str
    anchorText: str = ""
    companyName: str = "BMS Client"
    bioText: str = ""
    outreachEmail: str = ""
    backlinkType: str = "citation"
    cmsSignature: str = "generic"
    zeroHitl: bool = True
    sessionKey: str = "default"
    credentials: Optional[CredentialsPayload] = None
    ragPlaybooks: list[dict[str, Any]] = []
    aiKeys: Optional[AiKeysPayload] = None


class DiscoverRequest(BaseModel):
    url: str
    aiKeys: Optional[AiKeysPayload] = None


class OpenLoginRequest(BaseModel):
    url: str
    sessionKey: str = "default"


class SubmitFormRequest(BaseModel):
    url: str
    formAction: Optional[str] = None
    subject: str = ""
    message: str = ""
    name: str = ""
    targetUrl: str = ""
    sessionKey: str = "default"
    ragPlaybooks: list[dict[str, Any]] = []
    aiKeys: Optional[AiKeysPayload] = None


RETIRED_FREE_MODELS = {
    "google/gemma-3-27b-it:free": "nvidia/nemotron-3.5-super-vl:free",
    "meta-llama/llama-3.3-70b-instruct:free": "openrouter/free",
    "qwen/qwen-2.5-72b-instruct:free": "nvidia/nemotron-3.5-super-vl:free",
    "mistralai/mistral-small-3.1-24b-instruct:free": "openrouter/free",
    "meta/llama-3.3-70b-instruct": "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
    "qwen/qwen2.5-72b-instruct": "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning",
}


def _normalize_model(model: str, fallback: str) -> str:
    raw = (model or "").strip()
    mapped = RETIRED_FREE_MODELS.get(raw, raw)
    return mapped or fallback


def _build_llm_candidates(ai_keys: Optional[AiKeysPayload] = None) -> list[tuple[Any, bool, str, bool]]:
    """Ordered free/open-weight LLM chain: Cloud free tiers (current slugs) -> openrouter/free -> local Ollama."""
    from browser_use import ChatGoogle, ChatOpenAI

    groq_key = ((ai_keys.groq if ai_keys else "") or os.environ.get("GROQ_API_KEY", "")).strip()
    openrouter_key = ((ai_keys.openrouter if ai_keys else "") or os.environ.get("OPENROUTER_API_KEY", "")).strip()
    nvidia_key = ((ai_keys.nvidia_nim if ai_keys else "") or os.environ.get("NVIDIA_NIM_API_KEY", "")).strip()
    gemini_key = ((ai_keys.gemini if ai_keys else "") or os.environ.get("GEMINI_API_KEY", "")).strip()
    pref = (ai_keys.preferredProvider if ai_keys else "auto") or "auto"
    custom_model = (ai_keys.modelName if ai_keys else "").strip()

    candidates: list[tuple[Any, bool, str, bool]] = []

    if pref in ("auto", "groq") and groq_key:
        model = _normalize_model(custom_model if pref == "groq" else "", "llama-3.3-70b-versatile")
        candidates.append((ChatOpenAI(model=model, api_key=groq_key, base_url="https://api.groq.com/openai/v1", temperature=0.2), False, f"groq:{model}", False))

    if pref in ("auto", "openrouter") and openrouter_key:
        primary_or = _normalize_model(
            custom_model if (custom_model == "openrouter/free" or custom_model.endswith(":free")) else "",
            "nvidia/nemotron-3.5-super-vl:free",
        )
        candidates.append((ChatOpenAI(model=primary_or, api_key=openrouter_key, base_url="https://openrouter.ai/api/v1", temperature=0.2), False, f"openrouter:{primary_or}", False))
        if primary_or != "openrouter/free":
            candidates.append((ChatOpenAI(model="openrouter/free", api_key=openrouter_key, base_url="https://openrouter.ai/api/v1", temperature=0.2), False, "openrouter:openrouter/free", False))

    if pref in ("auto", "nvidia_nim") and nvidia_key:
        model = _normalize_model(custom_model if pref == "nvidia_nim" else "", "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning")
        candidates.append((ChatOpenAI(model=model, api_key=nvidia_key, base_url="https://integrate.api.nvidia.com/v1", temperature=0.2), False, f"nim:{model}", False))

    if pref in ("auto", "gemini") and gemini_key:
        model = _normalize_model(custom_model if pref == "gemini" else "", "gemini-2.5-flash")
        candidates.append((ChatGoogle(model=model, api_key=gemini_key), True, f"gemini:{model}", False))

    local_model = custom_model if (pref == "ollama" and custom_model) else OLLAMA_MODEL
    candidates.append((ChatOpenAI(model=local_model, api_key="ollama", base_url=f"{OLLAMA_BASE}/v1", temperature=0.2), False, f"ollama:{local_model}", True))
    return candidates


def _get_llm(ai_keys: Optional[AiKeysPayload] = None):
    return _build_llm_candidates(ai_keys)[0]


def _make_browser(headless: bool, profile_dir: str):
    from browser_use import Browser

    has_chrome = os.path.exists(CHROME_PATH)
    return Browser(
        kind="chromium",
        headless=headless,
        user_data_dir=profile_dir,
        executable_path=CHROME_PATH if has_chrome else None,
        block_ip_addresses=True,
    )


async def _close_browser(browser: Any):
    for method in ("stop", "close", "kill"):
        fn = getattr(browser, method, None)
        if fn:
            try:
                res = fn()
                if hasattr(res, "__await__"):
                    await res
                return
            except Exception:
                continue


async def _launch_playwright_context(p: Any, headless: bool, profile_dir: str):
    kwargs: dict[str, Any] = {
        "headless": headless,
        "viewport": {"width": 1280, "height": 840},
    }
    if os.path.exists(CHROME_PATH):
        kwargs["executable_path"] = CHROME_PATH
    try:
        return await p.chromium.launch_persistent_context(profile_dir, **kwargs), True
    except Exception as lock_err:
        _push_log("warn", f"Profile locked ({str(lock_err)[:55]}); close Login window or using temp browser")
        browser = await p.chromium.launch(**{k: v for k, v in kwargs.items() if k != "viewport"})
        return browser, False


async def _try_auto_login(page: Any, creds: CredentialsPayload, return_url: str) -> dict[str, Any]:
    """Safely attempts login using BMS-encrypted credentials without ever logging secrets or bypassing CAPTCHA."""
    if not creds.username or not creds.password:
        return {"ok": False, "reason": "Empty login credentials"}

    _push_log("info", f"Auto-login attempt on saved account #{creds.accountId or 'vault'}")

    # Navigate to loginUrl if specified, else click Sign In / Log In link when password input missing
    has_pw = await page.locator("input[type='password']").count() > 0
    if not has_pw and creds.loginUrl:
        target_login = creds.loginUrl if creds.loginUrl.startswith(("http://", "https://")) else f"https://{creds.loginUrl}"
        await page.goto(target_login, wait_until="domcontentloaded", timeout=18000)
        await page.wait_for_timeout(1200)
        has_pw = await page.locator("input[type='password']").count() > 0

    if not has_pw:
        sign_btn = page.locator("a:has-text('Sign in'), a:has-text('Log in'), a:has-text('Login'), button:has-text('Sign in'), button:has-text('Log in')").first
        if await sign_btn.count() > 0 and await sign_btn.is_visible():
            await sign_btn.click(timeout=5000)
            await page.wait_for_timeout(1500)
            has_pw = await page.locator("input[type='password']").count() > 0

    if not has_pw:
        return {"ok": False, "reason": "Could not find login password form."}

    html_low = (await page.content() or "").lower()
    if re.search(r"g-recaptcha|h-captcha|cf-turnstile|challenges\.cloudflare\.com", html_low):
        return {"ok": False, "hitl": True, "reason": "CAPTCHA on login page — use 'Log In' button once to save session."}

    # Fill username/email + password (NEVER log credential values)
    user_sel = "input[type='email'], input[name*='email' i], input[name*='user' i], input[name*='login' i], input[name='nick_name'], input[type='text']"
    u_loc = page.locator(user_sel).first
    p_loc = page.locator("input[type='password']").first
    if await u_loc.count() == 0 or await p_loc.count() == 0:
        return {"ok": False, "reason": "Username or password input hidden."}

    await u_loc.fill(creds.username, timeout=3500)
    await p_loc.fill(creds.password, timeout=3500)

    sub = page.locator("button[type='submit'], input[type='submit'], button:has-text('Log in'), button:has-text('Sign in'), #login_submit").first
    if await sub.count() > 0 and await sub.is_visible():
        await sub.click(timeout=5000)
    else:
        await p_loc.press("Enter")

    await page.wait_for_timeout(3200)
    still_pw = await page.locator("input[type='password']").count() > 0
    post_text = (await page.inner_text("body") or "")[:2000].lower()

    if re.search(r"two[- ]factor|2fa|verification code|enter otp|captcha", post_text):
        return {"ok": False, "hitl": True, "reason": "2FA / OTP or CAPTCHA appeared after login — use 'Log In' button once."}

    if still_pw and re.search(r"incorrect|invalid|wrong password|failed", post_text):
        return {"ok": False, "reason": "Saved username or password rejected by site."}

    if still_pw:
        return {"ok": False, "reason": "Login did not redirect — site may need manual 'Log In' check."}

    _push_log("info", "Auto-login succeeded; cookies saved in isolated session -> returning to target page")
    await page.goto(return_url, wait_until="domcontentloaded", timeout=18000)
    await page.wait_for_timeout(1500)
    return {"ok": True}


async def _try_composer_post(page: Any, req: ExecuteRequest) -> Optional[dict[str, Any]]:
    """Handles modern logged-in & JS composers (Plurk, Telegraph editor, Mastodon, generic contenteditable)."""
    url_low = page.url.lower()
    post_text = f"{req.anchorText or req.companyName} - {req.bioText or 'Verified resource'}: {req.clientTargetUrl}".strip()

    if "plurk.com" in url_low:
        plurk_box = page.locator("textarea#input_big, .plurk_box textarea").first
        if await plurk_box.count() > 0 and await plurk_box.is_visible():
            _push_log("info", "Plurk logged-in composer found -> posting Plurk with link")
            await plurk_box.fill(post_text[:340], timeout=4000)
            sub = page.locator(".submit_img, .plurk_btn, button:has-text('Plurk'), a:has-text('Plurk')").first
            if await sub.count() > 0 and await sub.is_visible():
                await sub.click(timeout=4000)
                await page.wait_for_timeout(3000)
                permalink = await page.evaluate("""() => {
                    const a = document.querySelector("a[href*='/p/']");
                    return a ? a.href : null;
                }""")
                pub_url = permalink or page.url
                msg = f"Posted on Plurk -> {pub_url}"
                _push_log("info", msg)
                return {
                    "status": "ok",
                    "publishedUrl": pub_url,
                    "errorSignature": "none",
                    "learnedFixPatch": "Plurk persistent profile fill textarea#input_big + click .submit_img",
                    "message": msg,
                }

    if "telegra.ph" in url_low:
        title_box = page.locator("h1[data-placeholder], [data-placeholder='Title']").first
        story_box = page.locator("[data-placeholder='Your story...'], .ql-editor, article [contenteditable='true']").last
        if await story_box.count() > 0 and await story_box.is_visible():
            _push_log("info", "Telegra.ph editor detected -> filling title, story & link")
            if await title_box.count() > 0:
                await title_box.click()
                await page.keyboard.type(req.anchorText or req.companyName, delay=10)
            await story_box.click()
            await page.keyboard.type(f"{req.bioText or 'Resource guide'} {req.clientTargetUrl} ", delay=8)
            pub_btn = page.locator("#_publish_button, button:has-text('PUBLISH')").first
            if await pub_btn.count() > 0 and await pub_btn.is_visible():
                await pub_btn.click(timeout=5000)
                await page.wait_for_timeout(2500)
                pub_url = page.url if page.url.rstrip("/") != "https://telegra.ph" else None
                if pub_url:
                    msg = f"Published Telegra.ph page -> {pub_url}"
                    _push_log("info", msg)
                    return {
                        "status": "ok",
                        "publishedUrl": pub_url,
                        "errorSignature": "none",
                        "learnedFixPatch": "Telegra.ph editor fill + #_publish_button",
                        "message": msg,
                    }

    ce = page.locator("[contenteditable='true'], textarea[placeholder*='Post'], textarea[placeholder*='Write'], textarea[placeholder*='Share']").first
    if await ce.count() > 0 and await ce.is_visible():
        btn = page.locator("button:has-text('Publish'), button:has-text('Post'), button:has-text('Submit'), button[type='submit']").first
        if await btn.count() > 0 and await btn.is_visible():
            _push_log("info", "Standalone composer detected -> filling & submitting")
            await ce.click()
            await page.keyboard.type(post_text, delay=8)
            await btn.click(timeout=5000)
            await page.wait_for_timeout(2500)
            final_url = page.url
            has_link = req.clientTargetUrl.rstrip("/").lower() in (await page.content() or "").lower()
            if has_link:
                msg = f"Posted via composer -> {final_url}"
                _push_log("info", msg)
                return {
                    "status": "ok",
                    "publishedUrl": final_url,
                    "errorSignature": "none",
                    "learnedFixPatch": "Composer [contenteditable]/textarea fill + publish button",
                    "message": msg,
                }
    return None


async def _playwright_fast_submit(req: ExecuteRequest) -> dict[str, Any]:
    """Fast deterministic Playwright pass (<12s, 0 LLM calls) using isolated per-project/account profile."""
    from playwright.async_api import async_playwright

    safe_key, profile_dir = _resolve_profile_dir(req.sessionKey)
    _push_log("info", f"Playwright opening {req.targetSiteUrl} (session={safe_key})")

    async with CHROME_LOCKS[safe_key]:
        async with async_playwright() as p:
            ctx_or_browser, is_persistent = await _launch_playwright_context(p, headless=req.zeroHitl, profile_dir=profile_dir)
            try:
                page = ctx_or_browser.pages[0] if (is_persistent and ctx_or_browser.pages) else await ctx_or_browser.new_page()
                resp = await page.goto(req.targetSiteUrl, wait_until="domcontentloaded", timeout=20000)
                status_code = resp.status if resp else 0
                await page.wait_for_timeout(1400)
                title = (await page.title() or "").strip()
                html = (await page.content() or "")[:180000]
                low_html = html.lower()
                _push_log("info", f"Loaded HTTP {status_code} | {title[:60] or req.targetSiteUrl} (session={safe_key})")

                if status_code in (403, 429) or re.search(r"just a moment|cf-chl-|access denied", low_html):
                    msg = f"Site blocked automation (HTTP {status_code}) — open manually."
                    _push_log("warn", msg)
                    return {"done": True, "result": {"status": "hitl_paused", "errorSignature": "http_waf_or_ratelimit", "message": msg}}

                if re.search(r"g-recaptcha|h-captcha|cf-turnstile|challenges\.cloudflare\.com", low_html):
                    msg = "CAPTCHA detected in browser — finish manually then Save link."
                    _push_log("warn", msg)
                    return {"done": True, "result": {"status": "hitl_paused", "errorSignature": "captcha_hitl", "message": msg}}

                # 1. Try modern logged-in / JS composers directly
                composer_hit = await _try_composer_post(page, req)
                if composer_hit:
                    return {"done": True, "result": composer_hit}

                # Inspect forms + check whether login is needed
                async def _inspect_dom():
                    forms = await page.evaluate("""() => {
                        const list = Array.from(document.querySelectorAll('form'));
                        return list.map((f, idx) => {
                            const cls = (f.className || '') + ' ' + (f.id || '') + ' ' + (f.action || '');
                            const inputs = Array.from(f.querySelectorAll('input, textarea, select')).map(el => ({
                                tag: el.tagName.toLowerCase(),
                                type: (el.getAttribute('type') || '').toLowerCase(),
                                name: el.getAttribute('name') || '',
                                id: el.getAttribute('id') || '',
                                placeholder: el.getAttribute('placeholder') || '',
                                visible: el.offsetParent !== null
                            })).filter(i => i.visible && i.type !== 'hidden' && i.type !== 'submit' && i.type !== 'button' && i.type !== 'search');
                            const hasPassword = inputs.some(i => i.type === 'password');
                            const isSearch = /search/i.test(cls) && inputs.length <= 1;
                            return { idx, inputs, hasPassword, isSearch };
                        }).filter(f => !f.isSearch && f.inputs.length > 0);
                    }""")
                    body_txt = (await page.inner_text("body") or "")[:3000]
                    gate = bool(re.search(r"\b(sign in|log in|create an account|join to post)\b", body_txt, re.I))
                    return [f for f in forms if not f["hasPassword"]], [f for f in forms if f["hasPassword"]], gate

                public_forms, login_forms, has_signin_gate = await _inspect_dom()

                # Auto-login with site vault credentials if no open public form yet and credentials provided
                if not public_forms and (login_forms or has_signin_gate) and req.credentials and req.credentials.username:
                    login_res = await _try_auto_login(page, req.credentials, req.targetSiteUrl)
                    if not login_res.get("ok"):
                        reason = str(login_res.get("reason") or "Login failed")
                        _push_log("warn", reason)
                        return {"done": True, "result": {"status": "hitl_paused", "errorSignature": "auto_login_failed", "message": reason}}
                    # Retry composer & form inspect after successful login!
                    composer_hit = await _try_composer_post(page, req)
                    if composer_hit:
                        return {"done": True, "result": composer_hit}
                    public_forms, login_forms, has_signin_gate = await _inspect_dom()

                if not public_forms and (login_forms or has_signin_gate):
                    msg = f"Login required for session '{safe_key}'. Save credentials under Logins or click 'Log In'."
                    _push_log("warn", msg)
                    return {"done": True, "result": {"status": "hitl_paused", "errorSignature": "login_required", "message": msg}}

                filled_fields: list[str] = []
                rag_selectors: list[dict[str, str]] = []
                for pb in req.ragPlaybooks[:3]:
                    for st in pb.get("steps") or []:
                        if st.get("action") == "fill" and st.get("selector"):
                            rag_selectors.append(st)

                value_map = {
                    "companyName": req.companyName or "BMS Client",
                    "anchorText": req.anchorText or req.companyName or "Resource",
                    "clientTargetUrl": req.clientTargetUrl,
                    "outreachEmail": req.outreachEmail or (req.credentials.username if req.credentials else "") or "hello@example.com",
                    "bioText": req.bioText or f"Helpful guide at {req.clientTargetUrl}",
                }

                if public_forms:
                    field_names = [f"{x['name'] or x['id']}:{x['type']}" for x in public_forms[0]["inputs"][:6]]
                    _push_log("info", f"Form fields detected: {', '.join(field_names)}")
                    for st in rag_selectors:
                        sel = st.get("selector", "")
                        val = value_map.get(st.get("valueHint", ""), req.clientTargetUrl)
                        try:
                            loc = page.locator(sel).first
                            if await loc.count() > 0 and await loc.is_visible():
                                await loc.fill(val, timeout=3000)
                                filled_fields.append(sel)
                        except Exception:
                            pass

                    target_f = public_forms[0]
                    for fld in target_f["inputs"]:
                        attr_str = f"{fld['name']} {fld['id']} {fld['placeholder']} {fld['type']}".lower()
                        sel = f"#{fld['id']}" if fld["id"] else f"{fld['tag']}[name='{fld['name']}']" if fld["name"] else ""
                        if not sel:
                            continue
                        val = None
                        if fld["type"] == "url" or re.search(r"url|website|homepage|link", attr_str):
                            val = req.clientTargetUrl
                        elif fld["type"] == "email" or "email" in attr_str:
                            val = value_map["outreachEmail"] if "@" in value_map["outreachEmail"] else None
                        elif fld["tag"] == "textarea" or re.search(r"comment|message|bio|desc|body|summary", attr_str):
                            val = f"{req.bioText} ({req.clientTargetUrl})".strip()
                        elif re.search(r"author|name|company|business|title", attr_str):
                            val = req.anchorText or req.companyName

                        if val:
                            try:
                                loc = page.locator(sel).first
                                if await loc.is_visible() and not (await loc.input_value()):
                                    await loc.fill(val, timeout=2500)
                                    filled_fields.append(fld["name"] or fld["id"])
                            except Exception:
                                pass

                    if filled_fields:
                        _push_log("info", f"Filled {len(filled_fields)} field(s): {', '.join(filled_fields[:4])}")
                        try:
                            sub = page.locator("form button[type='submit'], form input[type='submit'], form button:has-text('Submit'), form button:has-text('Post')").first
                            if await sub.count() > 0 and await sub.is_visible():
                                await sub.click(timeout=5000)
                                await page.wait_for_timeout(2500)
                                final_url = page.url
                                body_after = (await page.content() or "")[:150000]
                                has_link = req.clientTargetUrl.rstrip("/").lower() in body_after.lower()
                                msg = (
                                    f"Submitted ({len(filled_fields)} fields) -> live at {final_url}"
                                    if has_link
                                    else f"Form submitted on {final_url} (awaiting moderation)."
                                )
                                _push_log("info", msg)
                                return {
                                    "done": True,
                                    "result": {
                                        "status": "ok" if has_link else "failed",
                                        "publishedUrl": final_url if has_link else None,
                                        "errorSignature": "none" if has_link else "moderation_pending",
                                        "learnedFixPatch": f"Playwright direct fill on {', '.join(filled_fields[:4])}",
                                        "message": msg,
                                    },
                                }
                        except Exception as sub_err:
                            _push_log("warn", f"Deterministic submit retry via AI: {str(sub_err)[:90]}")

                has_target_inputs = any(
                    fld["type"] == "url"
                    or fld["tag"] == "textarea"
                    or re.search(r"url|website|comment|bio|desc|submit|listing", f"{fld['name']} {fld['id']} {fld['placeholder']}", re.I)
                    for f in public_forms
                    for fld in f["inputs"]
                )
                if not has_target_inputs and (has_signin_gate or not public_forms):
                    msg = f"No open form found on {title[:40] or req.targetSiteUrl} (session={safe_key})."
                    _push_log("warn", msg)
                    return {"done": True, "result": {"status": "hitl_paused", "errorSignature": "no_open_submission_form", "message": msg}}

                _push_log("info", f"Handing {len(public_forms)} form(s) to AI browser agent (session={safe_key})")
                return {"done": False, "publicForms": len(public_forms), "pageTitle": title}
            finally:
                await ctx_or_browser.close()


@app.get("/health")
def health():
    return {
        "ok": True,
        "engine": f"playwright+browser-use+ollama:{OLLAMA_MODEL}",
        "chromeFound": os.path.exists(CHROME_PATH),
        "profilesRoot": PROFILES_ROOT,
    }


@app.get("/logs")
def get_logs(limit: int = 40):
    n = max(1, min(120, limit))
    return {"logs": list(LOG_RING)[-n:][::-1]}


@app.post("/open_login")
def open_login_browser(req: OpenLoginRequest):
    """Launches Chrome pointing at isolated .chrome-profiles/<sessionKey> so multiple project logins never collide."""
    clean_url = req.url.strip()
    if not clean_url.startswith(("http://", "https://")):
        clean_url = f"https://{clean_url}"
    exe = CHROME_PATH if os.path.exists(CHROME_PATH) else None
    if not exe:
        return {"ok": False, "message": "Google Chrome binary not found at CHROME_PATH."}
    safe_key, profile_dir = _resolve_profile_dir(req.sessionKey)
    try:
        subprocess.Popen(
            [exe, f"--user-data-dir={profile_dir}", "--no-first-run", clean_url],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        msg = f"Opened Chrome login ({safe_key}) for {clean_url}. Sign in, close Chrome window, then click Start Bot."
        _push_log("info", msg)
        return {"ok": True, "openedUrl": clean_url, "sessionKey": safe_key, "message": msg}
    except Exception as exc:
        return {"ok": False, "message": str(exc)[:160]}


async def _run_browser_use_with_fallback(
    *,
    task: str,
    profile_dir: str,
    headless: bool,
    ai_keys: Optional[AiKeysPayload],
    max_steps_remote: int = 10,
    max_steps_local: int = 4,
    start_url: str = "",
) -> tuple[str, str]:
    """Runs browser-use Agent cleanly, automatically falling back across free LLM providers on 404/empty."""
    from browser_use import Agent

    candidates = _build_llm_candidates(ai_keys)[:3]
    last_label = candidates[0][2]
    for idx, (llm, use_vision, engine_label, is_local) in enumerate(candidates):
        last_label = engine_label
        _push_log("info", f"Starting browser-use ({engine_label}) {start_url}".strip())
        browser = _make_browser(headless=headless, profile_dir=profile_dir)
        try:
            agent = Agent(
                task=task,
                llm=llm,
                browser=browser,
                use_vision=use_vision,
                judge=False,
                max_context_chars=4500 if is_local else 12000,
            )
            history = await agent.run(
                max_steps=max_steps_local if is_local else max_steps_remote,
                timeout=95 if is_local else 150,
            )
            raw = str(history.final_result() or "").strip()
            _push_log("info", f"Agent finished ({engine_label}): {raw[:140] or 'empty'}")
            if raw:
                return raw, engine_label
            if idx + 1 < len(candidates):
                _push_log("warn", f"Empty output from {engine_label}; switching to next free LLM")
        except Exception as exc:
            _push_log("warn", f"Model {engine_label} error: {str(exc)[:110]}")
            if idx + 1 >= len(candidates):
                raise
        finally:
            await _close_browser(browser)
    return "", last_label


@app.post("/execute")
async def execute_backlink(req: ExecuteRequest):
    try:
        fast = await _playwright_fast_submit(req)
        if fast.get("done"):
            return fast["result"]
    except Exception as pw_err:
        err_str = str(pw_err)
        _push_log("warn", f"Playwright pre-pass skipped: {err_str[:100]}")
        if re.search(r"ERR_CONNECTION_RESET|ERR_NAME_NOT_RESOLVED|ERR_CONNECTION_REFUSED|ERR_CONNECTION_TIMED_OUT|ERR_TIMED_OUT", err_str, re.I):
            msg = f"Cannot reach {req.targetSiteUrl} from this network (ISP/connection reset). Try VPN/proxy or another site."
            _push_log("warn", msg)
            return {
                "status": "failed",
                "errorSignature": "network_connection_reset",
                "message": msg,
            }

    safe_key, profile_dir = _resolve_profile_dir(req.sessionKey)
    rag_hints = json.dumps(req.ragPlaybooks[:2], ensure_ascii=False)
    task = f"""Submit a {req.backlinkType} link on {req.targetSiteUrl} -> {req.clientTargetUrl}.
Name={req.companyName} | Anchor={req.anchorText or req.companyName} | Email={req.outreachEmail} | Bio={req.bioText}
PastFixes={rag_hints}
Rules: If login/OTP/CAPTCHA blocks you, STOP & return {{"status":"hitl_paused","message":"Requires manual login or CAPTCHA"}}. Else return {{"status":"ok"|"hitl_paused"|"failed","publishedUrl":"https://... or null","learnedFixPatch":"short fix","message":"short status"}}."""

    async with CHROME_LOCKS[safe_key]:
        try:
            raw, _ = await _run_browser_use_with_fallback(
                task=task,
                profile_dir=profile_dir,
                headless=req.zeroHitl,
                ai_keys=req.aiKeys,
                max_steps_remote=10,
                max_steps_local=4,
                start_url=f"(session={safe_key}) on {req.targetSiteUrl}",
            )
            match = re.search(r"\{[\s\S]*\}", raw)
            if match:
                try:
                    return json.loads(match.group(0))
                except Exception:
                    pass
            if re.search(r"sign in|log in|captcha|verify|account required|authentication", raw, re.I):
                return {
                    "status": "hitl_paused",
                    "errorSignature": "login_or_captcha_required",
                    "message": raw[:180] or "Sign in or CAPTCHA required before posting.",
                }
            url_match = re.search(r"https?://[^\s\"'<>]+", raw)
            pub = url_match.group(0) if url_match else None
            if pub and req.clientTargetUrl.rstrip("/") in pub.rstrip("/"):
                pub = None
            return {
                "status": "ok" if pub else "failed",
                "publishedUrl": pub,
                "errorSignature": "none" if pub else "no_submission_url",
                "learnedFixPatch": raw[:240],
                "message": raw[:180] or "No open submission form completed.",
            }
        except Exception as exc:
            _push_log("error", f"Agent failed: {str(exc)[:140]}")
            return {
                "status": "failed",
                "errorSignature": str(exc)[:100],
                "message": str(exc)[:200],
            }


@app.post("/discover")
async def discover_contact(req: DiscoverRequest):
    safe_key, profile_dir = _resolve_profile_dir("default")
    async with CHROME_LOCKS[safe_key]:
        try:
            raw, _ = await _run_browser_use_with_fallback(
                task=f'Visit {req.url}, check Contact or Write For Us page, return JSON {{"emails":[],"contactPages":[]}}.',
                profile_dir=profile_dir,
                headless=True,
                ai_keys=req.aiKeys,
                max_steps_remote=4,
                max_steps_local=3,
                start_url=f"discover {req.url}",
            )
            match = re.search(r"\{[\s\S]*\}", raw)
            return json.loads(match.group(0)) if match else {"emails": [], "contactPages": []}
        except Exception:
            return {"emails": [], "contactPages": []}


@app.post("/submit_form")
async def submit_outreach_form(req: SubmitFormRequest):
    safe_key, profile_dir = _resolve_profile_dir(req.sessionKey)
    async with CHROME_LOCKS[safe_key]:
        try:
            task = f"""Open {req.url} and fill contact form cleanly:
Name={req.name} | Subject={req.subject} | Link={req.targetUrl} | Message={req.message}
Stop & return {{"status":"hitl_paused","message":"CAPTCHA needs human"}} if CAPTCHA/login appears.
Return JSON: {{"status":"ok"|"hitl_paused"|"failed","message":"..."}}."""
            raw, _ = await _run_browser_use_with_fallback(
                task=task,
                profile_dir=profile_dir,
                headless=False,
                ai_keys=req.aiKeys,
                max_steps_remote=5,
                max_steps_local=4,
                start_url=f"outreach {req.url}",
            )
            match = re.search(r"\{[\s\S]*\}", raw)
            return json.loads(match.group(0)) if match else {"status": "ok", "message": raw[:180]}
        except Exception as exc:
            _push_log("error", f"Outreach submit err: {str(exc)[:140]}")
            return {"status": "failed", "message": str(exc)[:200]}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("PORT", "8091")))
