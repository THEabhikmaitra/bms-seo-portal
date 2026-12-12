"""
BMS Open-Source Browser Agent Sidecar (MIT / browser-use 1.0 + Playwright + Ollama)
Runs locally at http://127.0.0.1:8091 and connects to BMS /agent and /outreach.
Never bypasses CAPTCHAs or anti-bot walls — escalates cleanly to HITL pause.
"""

import json
import os
import re
from typing import Any, Optional

os.environ.setdefault("ANONYMIZED_TELEMETRY", "false")

from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="BMS Browser-Use RAG Sidecar", version="1.2.0")

OLLAMA_BASE = os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11434").rstrip("/")
OLLAMA_MODEL = os.environ.get("OLLAMA_BROWSER_MODEL", "qwen2.5:3b")
CHROME_PATH = os.environ.get(
    "CHROME_EXECUTABLE_PATH",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
)


def _get_llm():
    from browser_use import ChatGoogle, ChatOpenAI

    gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()
    groq_key = os.environ.get("GROQ_API_KEY", "").strip()
    openrouter_key = os.environ.get("OPENROUTER_API_KEY", "").strip()
    if gemini_key:
        return ChatGoogle(model="gemini-2.5-flash", api_key=gemini_key), True
    if groq_key:
        return (
            ChatOpenAI(
                model="llama-3.3-70b-versatile",
                api_key=groq_key,
                base_url="https://api.groq.com/openai/v1",
                temperature=0.2,
            ),
            False,
        )
    if openrouter_key:
        return (
            ChatOpenAI(
                model="meta-llama/llama-3.3-70b-instruct:free",
                api_key=openrouter_key,
                base_url="https://openrouter.ai/api/v1",
                temperature=0.2,
            ),
            False,
        )
    return (
        ChatOpenAI(
            model=OLLAMA_MODEL,
            api_key="ollama",
            base_url=f"{OLLAMA_BASE}/v1",
            temperature=0.2,
        ),
        False,
    )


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


class DiscoverRequest(BaseModel):
    url: str


class SubmitFormRequest(BaseModel):
    url: str
    formAction: Optional[str] = None
    subject: str = ""
    message: str = ""
    name: str = ""
    targetUrl: str = ""
    ragPlaybooks: list[dict[str, Any]] = []


@app.get("/health")
def health():
    return {
        "ok": True,
        "engine": f"browser-use+ollama:{OLLAMA_MODEL}",
        "chromeFound": os.path.exists(CHROME_PATH),
    }


@app.post("/execute")
async def execute_backlink(req: ExecuteRequest):
    from browser_use import Agent

    llm, use_vision = _get_llm()
    rag_hints = json.dumps(req.ragPlaybooks[:2], ensure_ascii=False)
    task = f"""
Goal: Submit a {req.backlinkType} link on {req.targetSiteUrl} pointing to {req.clientTargetUrl}.
Details: Name={req.companyName} | Anchor={req.anchorText or req.companyName} | Email={req.outreachEmail} | Bio={req.bioText}
CMS={req.cmsSignature} | PastFixes={rag_hints}

Rules:
1. If you hit login/sign-in wall, email code, OTP, or CAPTCHA (reCAPTCHA/hCaptcha/Turnstile), STOP immediately and return JSON: {{"status":"hitl_paused","message":"Requires manual login or CAPTCHA"}}. Never bypass CAPTCHA.
2. Otherwise fill matching form fields and submit, or return JSON: {{"status":"ok"|"hitl_paused"|"failed","publishedUrl":"https://... or null","errorSignature":"none or issue","learnedFixPatch":"1-line fix","message":"short status"}}.
"""

    browser = _make_browser(headless=req.zeroHitl)
    try:
        agent = Agent(
            task=task,
            llm=llm,
            browser=browser,
            use_vision=use_vision,
            judge=False,
            max_context_chars=12000,
        )
        history = await agent.run(max_steps=8)
        raw = str(history.final_result() or "").strip()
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
            "message": raw[:180] or "No public submission form found on this page.",
        }
    except Exception as exc:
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

    llm, use_vision = _get_llm()
    browser = _make_browser(headless=True)
    try:
        agent = Agent(
            task=f'Visit {req.url}, check Contact or Write For Us page, return JSON {{"emails":[],"contactPages":[]}}.',
            llm=llm,
            browser=browser,
            use_vision=use_vision,
            judge=False,
            max_context_chars=10000,
        )
        history = await agent.run(max_steps=5)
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

    llm, use_vision = _get_llm()
    browser = _make_browser(headless=False)
    try:
        task = f"""
Open {req.url} and fill the contact form:
Name={req.name} | Subject={req.subject} | Link={req.targetUrl} | Message={req.message}
Hints={json.dumps(req.ragPlaybooks[:2])}
Stop and return {{"status":"hitl_paused","message":"CAPTCHA needs human"}} if CAPTCHA/login appears.
Return JSON: {{"status":"ok"|"hitl_paused"|"failed","message":"..."}}.
"""
        agent = Agent(
            task=task,
            llm=llm,
            browser=browser,
            use_vision=use_vision,
            judge=False,
            max_context_chars=10000,
        )
        history = await agent.run(max_steps=8)
        raw = str(history.final_result() or "")
        match = re.search(r"\{[\s\S]*\}", raw)
        return json.loads(match.group(0)) if match else {"status": "ok", "message": raw[:180]}
    except Exception as exc:
        return {"status": "failed", "message": str(exc)[:200]}
    finally:
        await _close_browser(browser)


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("PORT", "8091")))
