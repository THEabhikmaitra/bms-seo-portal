"""
BMS Open-Source Browser Agent Sidecar (MIT / Playwright + browser-use 1.0 + Ollama / Llama)
Runs locally at http://127.0.0.1:8091 and connects to BMS /agent and /outreach.
Never bypasses CAPTCHAs or anti-bot walls — escalates cleanly to HITL pause.
"""

from collections import deque
from datetime import datetime
import json
import logging
import os
import re
from typing import Any, Optional

os.environ.setdefault("ANONYMIZED_TELEMETRY", "false")

from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="BMS Browser-Use RAG Sidecar", version="1.3.0")

OLLAMA_BASE = os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/")
OLLAMA_MODEL = os.environ.get("OLLAMA_BROWSER_MODEL", "qwen2.5:3b")
CHROME_PATH = os.environ.get(
    "CHROME_EXECUTABLE_PATH",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
)

# In-memory rotating ring buffer so BMS /agent UI shows real live sidecar logs
LOG_RING: deque[dict[str, str]] = deque(maxlen=120)


def _push_log(level: str, msg: str) -> None:
    LOG_RING.append(
        {
            "ts": datetime.now().strftime("%H:%M:%S"),
            "level": level.lower(),
            "msg": str(msg or "").strip()[:300],
        }
    )


class _RingHandler(logging.Handler):
    def emit(self, record: logging.LogRecord) -> None:
        try:
            text = self.format(record)
            if text and ("browser_use" in record.name or "bms" in record.name or record.levelno >= logging.WARNING):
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
    ragPlaybooks: list[dict[str, Any]] = []
    aiKeys: Optional[AiKeysPayload] = None


class DiscoverRequest(BaseModel):
    url: str
    aiKeys: Optional[AiKeysPayload] = None


class SubmitFormRequest(BaseModel):
    url: str
    formAction: Optional[str] = None
    subject: str = ""
    message: str = ""
    name: str = ""
    targetUrl: str = ""
    ragPlaybooks: list[dict[str, Any]] = []
    aiKeys: Optional[AiKeysPayload] = None


def _get_llm(ai_keys: Optional[AiKeysPayload] = None):
    """Best open-source / open-weight stack: Groq Llama 3.3 -> OpenRouter :free -> NIM -> Gemini -> Local Ollama."""
    from browser_use import ChatGoogle, ChatOpenAI

    groq_key = ((ai_keys.groq if ai_keys else "") or os.environ.get("GROQ_API_KEY", "")).strip()
    openrouter_key = ((ai_keys.openrouter if ai_keys else "") or os.environ.get("OPENROUTER_API_KEY", "")).strip()
    nvidia_key = ((ai_keys.nvidia_nim if ai_keys else "") or os.environ.get("NVIDIA_NIM_API_KEY", "")).strip()
    gemini_key = ((ai_keys.gemini if ai_keys else "") or os.environ.get("GEMINI_API_KEY", "")).strip()
    pref = (ai_keys.preferredProvider if ai_keys else "auto") or "auto"
    custom_model = (ai_keys.modelName if ai_keys else "").strip()

    if pref in ("auto", "groq") and groq_key:
        model = custom_model if (pref == "groq" and custom_model) else "llama-3.3-70b-versatile"
        return ChatOpenAI(model=model, api_key=groq_key, base_url="https://api.groq.com/openai/v1", temperature=0.2), False, f"groq:{model}", False
    if pref in ("auto", "openrouter") and openrouter_key:
        model = custom_model if (pref == "openrouter" and custom_model.endswith(":free")) else "meta-llama/llama-3.3-70b-instruct:free"
        return ChatOpenAI(model=model, api_key=openrouter_key, base_url="https://openrouter.ai/api/v1", temperature=0.2), False, f"openrouter:{model}", False
    if pref in ("auto", "nvidia_nim") and nvidia_key:
        model = custom_model if (pref == "nvidia_nim" and custom_model) else "meta/llama-3.3-70b-instruct"
        return ChatOpenAI(model=model, api_key=nvidia_key, base_url="https://integrate.api.nvidia.com/v1", temperature=0.2), False, f"nim:{model}", False
    if pref in ("auto", "gemini") and gemini_key:
        model = custom_model if (pref == "gemini" and custom_model) else "gemini-2.5-flash"
        return ChatGoogle(model=model, api_key=gemini_key), True, f"gemini:{model}", False

    model = custom_model if (pref == "ollama" and custom_model) else OLLAMA_MODEL
    return ChatOpenAI(model=model, api_key="ollama", base_url=f"{OLLAMA_BASE}/v1", temperature=0.2), False, f"ollama:{model}", True


def _make_browser(headless: bool):
    from browser_use import Browser

    has_chrome = os.path.exists(CHROME_PATH)
    return Browser(
        kind="chromium",
        headless=headless,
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


async def _playwright_fast_submit(req: ExecuteRequest) -> dict[str, Any]:
    """
    Fast deterministic Playwright pass (<6s, 0 LLM calls).
    Detects CAPTCHA/login gates cleanly, or fills & submits matching forms using RAG + heuristics.
    """
    from playwright.async_api import async_playwright

    _push_log("info", f"Playwright opening {req.targetSiteUrl} ({req.backlinkType})")
    async with async_playwright() as p:
        launch_kw: dict[str, Any] = {"headless": req.zeroHitl}
        if os.path.exists(CHROME_PATH):
            launch_kw["executable_path"] = CHROME_PATH
        browser = await p.chromium.launch(**launch_kw)
        try:
            page = await browser.new_page()
            resp = await page.goto(req.targetSiteUrl, wait_until="domcontentloaded", timeout=20000)
            status_code = resp.status if resp else 0
            await page.wait_for_timeout(1200)
            title = (await page.title() or "").strip()
            html = (await page.content() or "")[:180000]
            low_html = html.lower()
            _push_log("info", f"Loaded HTTP {status_code} | {title[:70] or req.targetSiteUrl}")

            if status_code in (403, 429) or re.search(r"just a moment|cf-chl-|access denied", low_html):
                msg = f"Site blocked automation (HTTP {status_code}) — open manually."
                _push_log("warn", msg)
                return {"done": True, "result": {"status": "hitl_paused", "errorSignature": "http_waf_or_ratelimit", "message": msg}}

            if re.search(r"g-recaptcha|h-captcha|cf-turnstile|challenges\.cloudflare\.com", low_html):
                msg = "CAPTCHA detected in browser — finish manually then Save link."
                _push_log("warn", msg)
                return {"done": True, "result": {"status": "hitl_paused", "errorSignature": "captcha_hitl", "message": msg}}

            # Inspect visible non-search forms in live DOM
            form_info = await page.evaluate("""() => {
                const forms = Array.from(document.querySelectorAll('form'));
                return forms.map((f, idx) => {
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

            public_forms = [f for f in form_info if not f["hasPassword"]]
            login_forms = [f for f in form_info if f["hasPassword"]]
            has_signin_gate = bool(re.search(r"\b(sign in|log in|create an account|join to post)\b", (await page.inner_text("body") or "")[:3000], re.I))

            if not public_forms and (login_forms or has_signin_gate):
                msg = f"Account login required on {title[:50] or req.targetSiteUrl} (no open guest form)."
                _push_log("warn", msg)
                return {"done": True, "result": {"status": "hitl_paused", "errorSignature": "login_required", "message": msg}}

            # Try learned RAG CSS selectors first, then semantic form heuristics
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
                "outreachEmail": req.outreachEmail or "hello@example.com",
                "bioText": req.bioText or f"Helpful guide at {req.clientTargetUrl}",
            }

            if public_forms:
                field_names = [f"{x['name'] or x['id']}:{x['type']}" for x in public_forms[0]["inputs"][:6]]
                _push_log("info", f"Form fields detected: {', '.join(field_names)}")
                # 1. Apply any matching RAG steps cleanly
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

                # 2. Fill remaining public form fields generically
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
                        val = req.outreachEmail or None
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
                msg = f"No open submission/comment/URL form found on {title[:45] or req.targetSiteUrl}. Log in first or use a submit page URL."
                _push_log("warn", msg)
                return {
                    "done": True,
                    "result": {
                        "status": "hitl_paused",
                        "errorSignature": "no_open_submission_form",
                        "message": msg,
                    },
                }

            _push_log("info", f"Handing {len(public_forms)} form(s) to AI browser agent")
            return {"done": False, "publicForms": len(public_forms), "pageTitle": title}
        finally:
            await browser.close()


@app.get("/health")
def health():
    return {
        "ok": True,
        "engine": f"playwright+browser-use+ollama:{OLLAMA_MODEL}",
        "chromeFound": os.path.exists(CHROME_PATH),
    }


@app.get("/logs")
def get_logs(limit: int = 40):
    n = max(1, min(120, limit))
    return {"logs": list(LOG_RING)[-n:][::-1]}


@app.post("/execute")
async def execute_backlink(req: ExecuteRequest):
    from browser_use import Agent

    try:
        fast = await _playwright_fast_submit(req)
        if fast.get("done"):
            return fast["result"]
    except Exception as pw_err:
        _push_log("warn", f"Playwright pre-pass skipped: {str(pw_err)[:100]}")

    llm, use_vision, engine_label, is_local = _get_llm(req.aiKeys)
    _push_log("info", f"Starting browser-use ({engine_label}) on {req.targetSiteUrl}")

    rag_hints = json.dumps(req.ragPlaybooks[:2], ensure_ascii=False)
    task = f"""Submit a {req.backlinkType} link on {req.targetSiteUrl} -> {req.clientTargetUrl}.
Name={req.companyName} | Anchor={req.anchorText or req.companyName} | Email={req.outreachEmail} | Bio={req.bioText}
PastFixes={rag_hints}
Rules: If login/OTP/CAPTCHA blocks you, STOP & return {{"status":"hitl_paused","message":"Requires manual login or CAPTCHA"}}. Else return {{"status":"ok"|"hitl_paused"|"failed","publishedUrl":"https://... or null","learnedFixPatch":"short fix","message":"short status"}}."""

    browser = _make_browser(headless=req.zeroHitl)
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
            max_steps=4 if is_local else 10,
            timeout=95 if is_local else 150,
        )
        raw = str(history.final_result() or "").strip()
        _push_log("info", f"Agent finished ({engine_label}): {raw[:140] or 'empty'}")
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
        _push_log("error", f"Agent failed ({engine_label}): {str(exc)[:140]}")
        return {
            "status": "failed",
            "errorSignature": str(exc)[:100],
            "message": str(exc)[:200],
        }
    finally:
        await _close_browser(browser)


@app.post("/discover")
async def discover_contact(req: DiscoverRequest):
    from browser_use import Agent

    llm, use_vision, engine_label, is_local = _get_llm(req.aiKeys)
    _push_log("info", f"Discovering contact/forms ({engine_label}) on {req.url}")
    browser = _make_browser(headless=True)
    try:
        agent = Agent(
            task=f'Visit {req.url}, check Contact or Write For Us page, return JSON {{"emails":[],"contactPages":[]}}.',
            llm=llm,
            browser=browser,
            use_vision=use_vision,
            judge=False,
            max_context_chars=4500 if is_local else 10000,
        )
        history = await agent.run(max_steps=4, timeout=75 if is_local else 110)
        raw = str(history.final_result() or "")
        match = re.search(r"\{[\s\S]*\}", raw)
        return json.loads(match.group(0)) if match else {"emails": [], "contactPages": []}
    except Exception:
        return {"emails": [], "contactPages": []}
    finally:
        await _close_browser(browser)


@app.post("/submit_form")
async def submit_outreach_form(req: SubmitFormRequest):
    from browser_use import Agent

    llm, use_vision, engine_label, is_local = _get_llm(req.aiKeys)
    _push_log("info", f"Submitting outreach form ({engine_label}) at {req.url}")
    browser = _make_browser(headless=False)
    try:
        task = f"""Open {req.url} and fill contact form cleanly:
Name={req.name} | Subject={req.subject} | Link={req.targetUrl} | Message={req.message}
Stop & return {{"status":"hitl_paused","message":"CAPTCHA needs human"}} if CAPTCHA/login appears.
Return JSON: {{"status":"ok"|"hitl_paused"|"failed","message":"..."}}."""
        agent = Agent(
            task=task,
            llm=llm,
            browser=browser,
            use_vision=use_vision,
            judge=False,
            max_context_chars=4500 if is_local else 10000,
        )
        history = await agent.run(max_steps=5, timeout=90 if is_local else 130)
        raw = str(history.final_result() or "")
        match = re.search(r"\{[\s\S]*\}", raw)
        return json.loads(match.group(0)) if match else {"status": "ok", "message": raw[:180]}
    except Exception as exc:
        _push_log("error", f"Outreach submit err: {str(exc)[:140]}")
        return {"status": "failed", "message": str(exc)[:200]}
    finally:
        await _close_browser(browser)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("PORT", "8091")))
