"""
BMS Open-Source Browser Agent Sidecar (MIT / browser-use + Playwright + Ollama)
Runs locally at http://127.0.0.1:8091 and connects to BMS /agent and /outreach.
Never bypasses CAPTCHAs or anti-bot walls — escalates cleanly to HITL pause.
"""

import json
import os
import re
from typing import Any, Optional

from fastapi import FastAPI
from pydantic import BaseModel

app = FastAPI(title="BMS Browser-Use RAG Sidecar", version="1.0.0")

OLLAMA_BASE = os.environ.get("OLLAMA_BASE_URL", "http://127.0.0.1:11434")
OLLAMA_MODEL = os.environ.get("OLLAMA_BROWSER_MODEL", "qwen2.5:3b")
CHROME_PATH = os.environ.get(
    "CHROME_EXECUTABLE_PATH",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
)


def _get_llm():
    gemini_key = os.environ.get("GEMINI_API_KEY", "").strip()
    groq_key = os.environ.get("GROQ_API_KEY", "").strip()
    if gemini_key:
        from langchain_google_genai import ChatGoogleGenerativeAI
        return ChatGoogleGenerativeAI(model="gemini-2.5-flash", api_key=gemini_key)
    if groq_key:
        from langchain_groq import ChatGroq
        return ChatGroq(model="llama-3.3-70b-versatile", api_key=groq_key)
    from langchain_ollama import ChatOllama
    return ChatOllama(model=OLLAMA_MODEL, base_url=OLLAMA_BASE, temperature=0.2)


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
    try:
        from browser_use import Agent, Browser, BrowserConfig
    except ImportError:
        return {
            "status": "failed",
            "errorSignature": "missing_browser_use_pkg",
            "message": "Install dependencies in services/browser-agent: pip install -r requirements.txt",
        }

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

    browser = Browser(
        config=BrowserConfig(
            headless=req.zeroHitl,
            chrome_instance_path=CHROME_PATH if os.path.exists(CHROME_PATH) else None,
        )
    )
    try:
        agent = Agent(task=task, llm=_get_llm(), browser=browser, max_actions_per_step=5)
        history = await agent.run(max_steps=16)
        raw = str(history.final_result() or "")
        match = re.search(r"\{[\s\S]*\}", raw)
        if match:
            parsed = json.loads(match.group(0))
            return parsed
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
        await browser.close()


@app.post("/discover")
async def discover_contact(req: DiscoverRequest):
    try:
        from browser_use import Agent, Browser, BrowserConfig
    except ImportError:
        return {"emails": [], "contactPages": [], "cmsSignature": "generic"}

    browser = Browser(
        config=BrowserConfig(
            headless=True,
            chrome_instance_path=CHROME_PATH if os.path.exists(CHROME_PATH) else None,
        )
    )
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
        await browser.close()


@app.post("/submit_form")
async def submit_outreach_form(req: SubmitFormRequest):
    try:
        from browser_use import Agent, Browser, BrowserConfig
    except ImportError:
        return {"status": "failed", "message": "browser-use not installed in sidecar."}

    browser = Browser(
        config=BrowserConfig(
            headless=False,
            chrome_instance_path=CHROME_PATH if os.path.exists(CHROME_PATH) else None,
        )
    )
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
        await browser.close()


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=int(os.environ.get("PORT", "8091")))
