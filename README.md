# AI Novel Translator

A local-first web application for translating English and Japanese novels into natural Thai with **Google Gemini API**, built with **Vanilla ES Modules** on the frontend and **FastAPI** on the backend.

> **แอปแปลนิยายด้วย AI** — แยกเฉพาะโหมดแปลนิยายออกมาเป็นโปรเจกต์โอเพนซอร์สเต็มรูปแบบ รองรับการล็อกชื่อเฉพาะ (Glossary & Regex Guard), กำกับคู่สนทนา/สรรพนาม, ปรับจูนสำนวนรายย่อหน้า และส่งออกสำหรับอ่านบนมือถือ

---

## Features

- **5-Stage Translation Pipeline** (Connected Dot Timeline):
  1. **Source & Entities** — Paste source text and manage custom glossary tags (`Tag Studio`).
  2. **Dialogue & Context** — Track speaker/listener pairs, relationships, Thai pronouns, and sentence-ending particles (`Dialogue Studio`).
  3. **Translate** — Paragraph-aligned translation via **Gemini 2.5 Flash / Pro** with automatic continuity context and **Regex Guard**.
  4. **Polish & Compare** — Split/single comparison layers, inline editing, Undo/Redo, and AI paragraph polishing with before/after diff.
  5. **Summary & Export** — Chapter statistics, Smart Thai Web-Novel Formatter, and export to `.HTML`, `.MD`, or Glossary `.JSON`.
- **Full-Width Tag & Dialogue Studios**: Custom tag categories with emoji presets, aliases, case-sensitivity, group-wide scope, multi-toggle filtering, and inline quick popovers.
- **Nearest-Match Search (`Cmd+K` / `Ctrl+K`)**: Smart floating search supporting `tag:...` syntax without disorienting scroll jumps.
- **60-Day Trash Bin & Conflict Resolution**: Soft-delete books, chapters, tags, categories, and dialogue pairs with merge/replace/keep-both recovery.
- **4 Theme Presets (Light & Dark)**: `Editorial Paper`, `Antigravity Pro`, `Notion Focus`, and `Diff Workbench`.
- **Dual Mode**: Works instantly in **Demo Mode** (browser `localStorage`, no API key required) or connects to the FastAPI backend for real **Gemini API** translation.

---

## Architecture

```text
tran_novel/
├── backend/
│   ├── main.py             # FastAPI server, static hosting, REST API endpoints
│   └── gemini_service.py   # Gemini API client, chunking, context builder, Regex Guard
├── frontend/
│   ├── index.html          # App shell, Gemini settings dialog, trash & theme modals
│   ├── styles/             # Theme system (light/dark + 4 presets)
│   └── js/
│       ├── app.js          # Shell controller, sidebar, modals, routing
│       ├── store.js        # Reactive state store + API integration + Demo fallback
│       ├── utils.js        # Regex matcher, escaping, export formatter helpers
│       ├── demo_long.js    # Sample long chapter for testing
│       └── views/
│           ├── bookshelf.js
│           └── translate.js
├── .env.example
└── requirements.txt
```

---

## Quick Start

### 1. Clone & install dependencies

```bash
git clone https://github.com/nustapark6709650334/tran_novel.git
cd tran_novel
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### 2. Configure Gemini API Key (optional)

You can set your key in `.env` **or** paste it directly inside the app's **Gemini Settings** modal (stored only in your browser's `localStorage` and sent via the `X-Gemini-Api-Key` header).

```bash
cp .env.example .env
# Edit .env and add your key from https://aistudio.google.com/apikey
```

### 3. Run the server

```bash
uvicorn backend.main:app --reload --port 8000
```

Open [http://localhost:8000](http://localhost:8000) in your browser.

---

## API Endpoints

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Check server status, default model, and whether `.env` has a Gemini key |
| `POST` | `/api/translate/test-key` | Validate a Gemini API key and selected model |
| `POST` | `/api/translate/scan` | Extract glossary entities and dialogue pairs from source text |
| `POST` | `/api/translate/run` | Translate a chapter with glossary, dialogue rules, and Regex Guard |
| `POST` | `/api/translate/polish` | Polish a single paragraph with tone/tightness controls |

All `POST /api/translate/*` endpoints accept an optional `X-Gemini-Api-Key` header (falls back to `GEMINI_API_KEY` from `.env`).

---

## Privacy & Security

- Your API key is never committed to Git (`.env` is gitignored).
- Keys entered in the UI stay in your local browser `localStorage` and are only sent to your own local FastAPI backend to forward to Google's Gemini API.
- Novel content and edits stay in your browser (`localStorage`) unless exported.

## License

MIT
