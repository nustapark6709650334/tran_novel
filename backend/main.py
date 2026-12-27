import os
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .gemini_service import (
    GeminiError,
    polish_paragraph,
    resolve_api_key,
    resolve_model,
    scan_entities_and_dialogues,
    test_gemini_key,
    translate_chapter,
)

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"
FRONTEND_INDEX = FRONTEND_DIR / "index.html"

app = FastAPI(title="AI Novel Translator", version="1.0.0")


@app.middleware("http")
async def add_dev_no_cache_headers(request: Request, call_next):
    response = await call_next(request)
    path = request.url.path
    if path == "/" or path.startswith("/js/") or path.startswith("/styles/"):
        response.headers["Cache-Control"] = "no-cache"
    return response


app.mount("/styles", StaticFiles(directory=FRONTEND_DIR / "styles"), name="styles")
app.mount("/js", StaticFiles(directory=FRONTEND_DIR / "js"), name="js")


class TestKeyRequest(BaseModel):
    model: str | None = None


class ScanRequest(BaseModel):
    sourceText: str = ""
    language: str = "AUTO"
    existingEntities: list[dict[str, Any]] = Field(default_factory=list)
    model: str | None = None


class TranslateRunRequest(BaseModel):
    sourceText: str = ""
    language: str = "AUTO"
    entities: list[dict[str, Any]] = Field(default_factory=list)
    dialogues: list[dict[str, Any]] = Field(default_factory=list)
    model: str | None = None


class PolishRequest(BaseModel):
    beforeText: str = ""
    sourcePara: str = ""
    tightness: int = Field(default=55, ge=0, le=100)
    mood: int = Field(default=45, ge=0, le=100)
    customInstruction: str = ""
    entities: list[dict[str, Any]] = Field(default_factory=list)
    model: str | None = None


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "app": "AI Novel Translator",
        "version": "1.0.0",
        "gemini_configured": bool(os.getenv("GEMINI_API_KEY", "").strip()),
        "default_model": resolve_model(),
    }


@app.post("/api/translate/test-key")
async def api_test_key(
    payload: TestKeyRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    api_key = resolve_api_key(x_gemini_api_key)
    try:
        return await test_gemini_key(api_key=api_key, model=payload.model)
    except GeminiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@app.post("/api/translate/scan")
async def api_scan(
    payload: ScanRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    api_key = resolve_api_key(x_gemini_api_key)
    try:
        return await scan_entities_and_dialogues(
            source_text=payload.sourceText,
            language=payload.language,
            existing_entities=payload.existingEntities,
            api_key=api_key,
            model=payload.model,
        )
    except GeminiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@app.post("/api/translate/run")
async def api_translate_run(
    payload: TranslateRunRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    api_key = resolve_api_key(x_gemini_api_key)
    try:
        return await translate_chapter(
            source_text=payload.sourceText,
            language=payload.language,
            entities=payload.entities,
            dialogues=payload.dialogues,
            api_key=api_key,
            model=payload.model,
        )
    except GeminiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@app.post("/api/translate/polish")
async def api_polish(
    payload: PolishRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    api_key = resolve_api_key(x_gemini_api_key)
    try:
        return await polish_paragraph(
            before_text=payload.beforeText,
            source_para=payload.sourcePara,
            tightness=payload.tightness,
            mood=payload.mood,
            custom_instruction=payload.customInstruction,
            entities=payload.entities,
            api_key=api_key,
            model=payload.model,
        )
    except GeminiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@app.get("/")
def serve_index() -> FileResponse:
    return FileResponse(FRONTEND_INDEX)
