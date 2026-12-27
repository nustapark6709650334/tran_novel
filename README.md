# AI Novel Translator

A local-first web application for translating English and Japanese novels into natural Thai with **Google Gemini API**, built with **Vanilla ES Modules** on the frontend and **FastAPI** on the backend.

> **แอปแปลนิยายด้วย AI** — แยกเฉพาะโหมดแปลนิยายออกมาเป็นโปรเจกต์โอเพนซอร์สเต็มรูปแบบ รองรับการล็อกชื่อเฉพาะ (Glossary & Regex Guard), กำกับคู่สนทนา/สรรพนาม, ปรับจูนสำนวนรายย่อหน้า และส่งออกสำหรับอ่านบนมือถือ

---

## Features

- **4-Stage Translation Pipeline** (Connected Dot Timeline):
  1. **Source** — Paste source text or import `.txt` / `.md` files.
  2. **Tags & Dialogues** — Streaming batch AI scan (with **Cancel / Resume** + single/multi-paragraph `🔍` scan), glossary locking (`Regex Guard`), core character traits, and dialogue speaker/listener pairs.
  3. **Translate & Polish** — Paragraph-aligned SSE streaming translation via **Gemini 2.5 Flash / Pro** with **Cancel / Resume**, split/single layer switching, quick-swap FAB, multi-paragraph `Shift+click` selection, **AI Polish Bar** (checkbox diff preview + 1-step atomic Undo/Redo), and per-paragraph re-translation.
  4. **Read & Export** — Full-page Thai novel reader, `←` / `→` chapter navigation (with skip-unfinished notice), Smart Thai Web-Novel Formatter, and export to `.HTML`, `.MD`, or Glossary `.JSON`.
- **Full-Width Tag, Commit Log & Dialogue Studios**:
  - Custom tag categories with emoji presets, aliases, case-sensitivity, group-wide scope toggle, and inline quick popovers.
  - **Git-Style Tag Commit History (`📜 ประวัติ Commit`)**: Delta-only history per book with `📍 ch_X · ¶N` reference jump and 1-click **Revert**.
  - **Core Personality + Dialogue Hat (`+` / `−` / `~`)**: Preset defaults, relationship add-ons, and **Timeline Hub** across chapters.
- **Nearest-Match Search (`Cmd+K` / `Ctrl+K`)**: Smart floating search supporting `tag:`, `cat:`, `speaker:`, `listener:`, and `para:` syntax without disorienting scroll jumps.
- **IndexedDB Storage + Full Backup (`.JSON`)**: Offline-first persistence with automatic migration, merge/replace restore, and a **60-Day Trash Bin** with conflict resolution.
- **4 Theme Presets (Light & Dark)**: `Editorial Paper`, `Antigravity Pro`, `Notion Focus`, and `Diff Workbench`.
- **Dual Mode**: Works instantly in **Demo Mode** (no API key required) or connects to the FastAPI backend for real **Gemini API** translation.

---

## Architecture

```text
tran_novel/
├── backend/
│   ├── main.py             # FastAPI server, static hosting, REST & SSE streaming API
│   └── gemini_service.py   # Gemini API client, streaming scan/translate, context builder, Regex Guard
├── frontend/
│   ├── index.html          # App shell, Gemini settings dialog, trash, backup & theme modals
│   ├── styles/             # Theme system (light/dark + 4 presets)
│   └── js/
│       ├── app.js          # Shell controller, sidebar, modals, backup/restore
│       ├── store.js        # Reactive state store, Git-style tag commits, streaming jobs
│       ├── storage_db.js   # IndexedDB persistence layer with localStorage fallback
│       ├── utils.js        # Regex matcher, signed trait delta parser, export formatter
│       ├── demo_long.js    # Sample long chapter (~8,000 words) for testing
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
# Or use another port if 8000 is busy, e.g. --port 8888
```

Open [http://localhost:8000](http://localhost:8000) (or your chosen port) in your browser.

---

## API Endpoints

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/api/health` | Check server status, default model, and whether `.env` has a Gemini key |
| `POST` | `/api/translate/test-key` | Validate a Gemini API key and selected model |
| `POST` | `/api/translate/scan` | Extract glossary entities and dialogue pairs from source text |
| `POST` | `/api/translate/scan-stream` | Chunked SSE streaming scan with Cancel/Resume and subset paragraph support |
| `POST` | `/api/translate/run` | Translate a chapter with glossary, dialogue rules, and Regex Guard |
| `POST` | `/api/translate/run-stream` | Chunked SSE streaming translation with Cancel/Resume |
| `POST` | `/api/translate/retranslate-paragraph` | Re-translate a single paragraph using current tags and dialogue rules |
| `POST` | `/api/translate/retranslate-batch` | Re-translate multiple selected paragraphs in one call |
| `POST` | `/api/translate/polish` | Polish a single paragraph with tone/tightness controls |
| `POST` | `/api/translate/polish-batch` | Polish multiple selected paragraphs in one call |

All `POST /api/translate/*` endpoints accept an optional `X-Gemini-Api-Key` header (falls back to `GEMINI_API_KEY` from `.env`).

---

## Privacy & Security

- Your API key is never committed to Git (`.env` is gitignored).
- Keys entered in the UI stay in your local browser `localStorage` and are only sent to your own local FastAPI backend to forward to Google's Gemini API.
- Novel content and edits stay in your browser (`IndexedDB` with `localStorage` fallback) unless exported.

## License

MIT
