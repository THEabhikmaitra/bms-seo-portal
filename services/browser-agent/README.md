# BMS Open-Source Browser Agent Sidecar (`browser-use` + Ollama + Chrome)

Connects BMS `/agent` and `/outreach` modules with autonomous browser execution and PostgreSQL RAG Playbook Memory.

## Quick Setup (Windows / Linux / macOS)

```bash
cd services/browser-agent
python -m venv .venv
# Windows: .venv\Scripts\activate
# macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
playwright install chromium
python server.py
```

By default it listens on `http://127.0.0.1:8091` and uses local **Ollama** (`qwen2.5:3b`) + installed Chrome/Chromium with zero API costs. Set `GEMINI_API_KEY` or `GROQ_API_KEY` if you want faster cloud vision models.
