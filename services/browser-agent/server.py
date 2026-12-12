"""
BMS Open-Source Browser Agent Sidecar (MIT / browser-use 1.0 + Playwright + Ollama)
Runs locally at http://127.0.0.1:8091 and connects to BMS /agent and /outreach.
Never bypasses CAPTCHAs or anti-bot walls — escalates cleanly to HITL pause.
"""

import json
import os
import re
from typing import Any, Optional

from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="BMS Browser-Use RAG Sidecar", version="1.1.0")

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
        return ChatGoogle(model="gemini-2.5-flash", api_key=gemini_key)
    if groq_key:
        return ChatOpenAI(
            model="llama-3.3-70b-versatile",
            api_key=groq_key,
            base_url="https://api.groq.com/openai/v1",
            temperature=0.2,
        )
    if openrouter_key:
        return ChatOpenAI(
            model="meta-llama/llama-3.3-70b-instruct:free",
            api_key=openrouter_key,
            base_url="https://openrouter.ai/api/v1",
            temperature=0.2,
        )
    return ChatOpenAI(
        model=OLLAMA_MODEL,
        api_key="ollama",
        base_url=f"{OLLAMA_BASE}/v1",
        temperature=0.2,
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

    rag_hints = json.dumps(req.ragPlaybooks[:3], ensure_ascii=False)
    task = f"""
Goal: Create a legitimate {req.backlinkType} submission on {req.targetSiteUrl} linking to {req.clientTargetUrl}.
Profile / Business details:
- Name/Company: {req.companyName}
- Anchor / Title: {req.anchorText or req.companyName}
- Website URL: {req.clientTargetUrl}
- Email (if form requires): {req.outreachEmail}
- Description: {req.bioText}
Detected CMS: {req.cmsSignature}
Learned RAG Playbooks & Past Fixes (reuse these steps first!):
{rag_hints}

CRITICAL RULES:
1. If you see a CAPTCHA (reCAPTCHA, hCaptcha, Cloudflare Turnstile), SMS/phone OTP, or login block you cannot pass with public signup, STOP IMMEDIATELY and return JSON: {{"status":"hitl_paused","message":"CAPTCHA/OTP challenge encountered"}}. Never attempt to bypass CAPTCHAs.
2. On any selector error or form error, diagnose why and fix your approach once; note what worked in learnedFixPatch.
3. Return strict JSON when done: {{"status":"ok"|"hitl_paused"|"failed","publishedUrl":"https://... or null","errorSignature":"none or error token","learnedFixPatch":"concise reusable fix note","message":"short status"}}.
"""

    browser = _make_browser(headless=req.zeroHitl)
    try:
        agent = Agent(task=task, llm=_get_llm(), browser=browser)
        history = await agent.run(max_steps=16)
        raw = str(history.final_result() or "")
        match = re.search(r"\{[\s\S]*\}", raw)
        if match:
            return json.loads(match.group(0))
        url_match = re.search(r"https?://[^\s\"'<>]+", raw)
        return {
            "status": "ok" if url_match else "failed",
            "publishedUrl": url_match.group(0) if url_match else None,
            "errorSignature": "none" if url_match else "no_final_url",
            "learnedFixPatch": raw[:300],
            "message": raw[:200] or "Completed run",
        }
    except Exception as exc:
        return {
            "status": "failed",
            "errorSignature": str(exc)[:100],
            "message": str(exc)[:220],
        }
    finally:
        await _close_browser(browser)


@app.post("/discover")
async def discover_contact(req: DiscoverRequest):
    from browser_use import Agent

    browser = _make_browser(headless=True)
    try:
        agent = Agent(
            task=f'Visit {req.url}, navigate to Contact or Write For Us page, extract public editorial emails and contact page URLs as JSON: {{"emails":[],"contactPages":[]}}.',
            llm=_get_llm(),
            browser=browser,
        )
        history = await agent.run(max_steps=8)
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

    browser = _make_browser(headless=False)
    try:
        task = f"""
Visit {req.url} and fill the editorial/contact form cleanly:
- Name: {req.name}
- Subject: {req.subject}
- Reference URL: {req.targetUrl}
- Message: {req.message}
RAG Hints: {json.dumps(req.ragPlaybooks[:2])}
CRITICAL: If there is any CAPTCHA or human verification gate, STOP immediately and output {{"status":"hitl_paused","message":"CAPTCHA requires human completion"}}.
Return JSON: {{"status":"ok"|"hitl_paused"|"failed","message":"..."}}.
"""
        agent = Agent(task=task, llm=_get_llm(), browser=browser)
        history = await agent.run(max_steps=12)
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
