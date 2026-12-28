from contextlib import asynccontextmanager
import json
import os
from pathlib import Path
from typing import Any

from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .gemini_service import (
    GeminiError,
    close_http_client,
    polish_paragraph,
    polish_paragraphs_batch,
    resolve_api_key,
    resolve_model,
    retranslate_paragraphs_batch,
    retranslate_single_paragraph,
    scan_chapter_stream,
    scan_entities_and_dialogues,
    split_paragraphs,
    test_gemini_key,
    translate_chapter,
    translate_chapter_stream,
)

load_dotenv()

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"
FRONTEND_INDEX = FRONTEND_DIR / "index.html"

@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    await close_http_client()


app = FastAPI(title="AI Novel Translator", version="1.0.0", lifespan=lifespan)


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
    tagCategories: list[dict[str, Any]] = Field(default_factory=list)
    traitCatalog: list[dict[str, Any]] = Field(default_factory=list)
    model: str | None = None


class ScanStreamRequest(ScanRequest):
    paraIndices: list[int] | None = None
    startOffset: int = Field(default=0, ge=0)
    batchSize: int = Field(default=12, ge=3, le=25)
    batchDelayMs: int = Field(default=0, ge=0, le=5000)


class TranslateRunRequest(BaseModel):
    sourceText: str = ""
    language: str = "AUTO"
    entities: list[dict[str, Any]] = Field(default_factory=list)
    dialogues: list[dict[str, Any]] = Field(default_factory=list)
    traitCatalog: list[dict[str, Any]] = Field(default_factory=list)
    styleRule: str = ""
    model: str | None = None


class TranslateStreamRequest(TranslateRunRequest):
    startIndex: int = Field(default=0, ge=0)
    existingTranslated: list[str] = Field(default_factory=list)
    batchSize: int = Field(default=10, ge=3, le=20)
    batchDelayMs: int = Field(default=0, ge=0, le=5000)


class RetranslateParaRequest(BaseModel):
    sourcePara: str = ""
    paraIndex: int = Field(default=0, ge=0)
    language: str = "AUTO"
    entities: list[dict[str, Any]] = Field(default_factory=list)
    dialogues: list[dict[str, Any]] = Field(default_factory=list)
    traitCatalog: list[dict[str, Any]] = Field(default_factory=list)
    prevContext: list[str] = Field(default_factory=list)
    nextSourceHint: str = ""
    instruction: str = ""
    styleRule: str = ""
    model: str | None = None


class PolishRequest(BaseModel):
    beforeText: str = ""
    sourcePara: str = ""
    tightness: int = Field(default=55, ge=0, le=100)
    mood: int = Field(default=45, ge=0, le=100)
    customInstruction: str = ""
    styleRule: str = ""
    entities: list[dict[str, Any]] = Field(default_factory=list)
    model: str | None = None


class PolishBatchItem(BaseModel):
    paraIndex: int = Field(default=0, ge=0)
    beforeText: str = ""
    sourcePara: str = ""


class PolishBatchRequest(BaseModel):
    items: list[PolishBatchItem] = Field(default_factory=list)
    tightness: int = Field(default=55, ge=0, le=100)
    mood: int = Field(default=45, ge=0, le=100)
    customInstruction: str = ""
    styleRule: str = ""
    entities: list[dict[str, Any]] = Field(default_factory=list)
    model: str | None = None


class RetranslateBatchItem(BaseModel):
    paraIndex: int = Field(default=0, ge=0)
    sourcePara: str = ""


class RetranslateBatchRequest(BaseModel):
    items: list[RetranslateBatchItem] = Field(default_factory=list)
    language: str = "AUTO"
    entities: list[dict[str, Any]] = Field(default_factory=list)
    dialogues: list[dict[str, Any]] = Field(default_factory=list)
    traitCatalog: list[dict[str, Any]] = Field(default_factory=list)
    prevContext: list[str] = Field(default_factory=list)
    nextSourceHint: str = ""
    instruction: str = ""
    styleRule: str = ""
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
            tag_categories=payload.tagCategories,
            trait_catalog=payload.traitCatalog,
        )
    except GeminiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@app.post("/api/translate/scan-stream")
async def api_scan_stream(
    request: Request,
    payload: ScanStreamRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> StreamingResponse:
    api_key = resolve_api_key(x_gemini_api_key)
    if not api_key:
        raise HTTPException(status_code=400, detail="ยังไม่ได้ใส่ Gemini API Key กรุณาตั้งค่าที่มุมขวาบน")
    if not split_paragraphs(payload.sourceText):
        raise HTTPException(status_code=400, detail="ยังไม่มีข้อความต้นฉบับสำหรับสแกน")

    async def event_gen():
        try:
            async for ev in scan_chapter_stream(
                source_text=payload.sourceText,
                language=payload.language,
                existing_entities=payload.existingEntities,
                api_key=api_key,
                model=payload.model,
                para_indices=payload.paraIndices,
                start_offset=payload.startOffset,
                batch_size=payload.batchSize,
                batch_delay_ms=payload.batchDelayMs,
                tag_categories=payload.tagCategories,
                trait_catalog=payload.traitCatalog,
                is_disconnected=request.is_disconnected,
            ):
                yield f"data: {json.dumps(ev, ensure_ascii=False)}\n\n"
        except GeminiError as exc:
            err_payload = {
                "type": "error",
                "message": exc.message,
                "statusCode": exc.status_code,
                "failedOffset": payload.startOffset,
            }
            yield f"data: {json.dumps(err_payload, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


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
            trait_catalog=payload.traitCatalog,
            style_rule=payload.styleRule,
        )
    except GeminiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@app.post("/api/translate/run-stream")
async def api_translate_run_stream(
    request: Request,
    payload: TranslateStreamRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> StreamingResponse:
    api_key = resolve_api_key(x_gemini_api_key)
    if not api_key:
        raise HTTPException(status_code=400, detail="ยังไม่ได้ใส่ Gemini API Key กรุณาตั้งค่าที่มุมขวาบน")
    if not split_paragraphs(payload.sourceText):
        raise HTTPException(status_code=400, detail="ยังไม่มีข้อความต้นฉบับสำหรับแปล")

    async def event_gen():
        try:
            async for ev in translate_chapter_stream(
                source_text=payload.sourceText,
                language=payload.language,
                entities=payload.entities,
                dialogues=payload.dialogues,
                api_key=api_key,
                model=payload.model,
                trait_catalog=payload.traitCatalog,
                batch_size=payload.batchSize,
                batch_delay_ms=payload.batchDelayMs,
                style_rule=payload.styleRule,
                start_index=payload.startIndex,
                existing_translated=payload.existingTranslated,
                is_disconnected=request.is_disconnected,
            ):
                yield f"data: {json.dumps(ev, ensure_ascii=False)}\n\n"
        except GeminiError as exc:
            err_payload = {
                "type": "error",
                "message": exc.message,
                "statusCode": exc.status_code,
                "failedStartIndex": payload.startIndex,
            }
            yield f"data: {json.dumps(err_payload, ensure_ascii=False)}\n\n"

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.post("/api/translate/retranslate-paragraph")
async def api_retranslate_paragraph(
    payload: RetranslateParaRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    api_key = resolve_api_key(x_gemini_api_key)
    try:
        return await retranslate_single_paragraph(
            source_para=payload.sourcePara,
            para_index=payload.paraIndex,
            language=payload.language,
            entities=payload.entities,
            dialogues=payload.dialogues,
            api_key=api_key,
            model=payload.model,
            trait_catalog=payload.traitCatalog,
            prev_context=payload.prevContext,
            next_source_hint=payload.nextSourceHint,
            instruction=payload.instruction,
            style_rule=payload.styleRule,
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
            style_rule=payload.styleRule,
            entities=payload.entities,
            api_key=api_key,
            model=payload.model,
        )
    except GeminiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@app.post("/api/translate/polish-batch")
async def api_polish_batch(
    payload: PolishBatchRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    api_key = resolve_api_key(x_gemini_api_key)
    try:
        return await polish_paragraphs_batch(
            items=[it.model_dump() for it in payload.items],
            tightness=payload.tightness,
            mood=payload.mood,
            custom_instruction=payload.customInstruction,
            style_rule=payload.styleRule,
            entities=payload.entities,
            api_key=api_key,
            model=payload.model,
        )
    except GeminiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@app.post("/api/translate/retranslate-batch")
async def api_retranslate_batch(
    payload: RetranslateBatchRequest,
    x_gemini_api_key: str | None = Header(default=None),
) -> dict[str, Any]:
    api_key = resolve_api_key(x_gemini_api_key)
    try:
        return await retranslate_paragraphs_batch(
            items=[it.model_dump() for it in payload.items],
            language=payload.language,
            entities=payload.entities,
            dialogues=payload.dialogues,
            api_key=api_key,
            model=payload.model,
            trait_catalog=payload.traitCatalog,
            prev_context=payload.prevContext,
            next_source_hint=payload.nextSourceHint,
            instruction=payload.instruction,
            style_rule=payload.styleRule,
        )
    except GeminiError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@app.get("/")
def serve_index() -> FileResponse:
    return FileResponse(FRONTEND_INDEX)
