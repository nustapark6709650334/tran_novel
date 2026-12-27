import json
import os
import re
from typing import Any

import httpx

GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta/models"
ALLOWED_MODELS = {"gemini-2.5-flash", "gemini-2.5-pro"}
DEFAULT_MODEL = "gemini-2.5-flash"
PARAGRAPH_SPLIT_RE = re.compile(r"\n\s*\n")
LATIN_WORD_RE = re.compile(r"\b[A-Za-z]{2,}\b")
JP_CHAR_RE = re.compile(r"[\u3040-\u30ff\u4e00-\u9faf]+")


class GeminiError(Exception):
    """Structured error raised when calling the Gemini API."""

    def __init__(self, status_code: int, message: str):
        super().__init__(message)
        self.status_code = status_code
        self.message = message


def resolve_api_key(header_key: str | None = None) -> str:
    """Resolve Gemini API key from request header first, then environment."""
    candidate = (header_key or "").strip()
    if candidate:
        return candidate
    return os.getenv("GEMINI_API_KEY", "").strip()


def resolve_model(requested_model: str | None = None) -> str:
    """Return a validated Gemini model name."""
    candidate = (requested_model or os.getenv("GEMINI_MODEL") or DEFAULT_MODEL).strip()
    return candidate if candidate in ALLOWED_MODELS else DEFAULT_MODEL


def split_paragraphs(text: str) -> list[str]:
    if not text or not text.strip():
        return []
    return [p.strip() for p in PARAGRAPH_SPLIT_RE.split(text.strip()) if p.strip()]


def _extract_json_block(raw_text: str) -> Any:
    """Safely parse JSON from Gemini response, stripping code fences if present."""
    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    return json.loads(cleaned)


def _format_entities_block(entities: list[dict[str, Any]]) -> str:
    if not entities:
        return "(ยังไม่มีตารางคำเฉพาะ)"
    lines: list[str] = []
    for ent in entities:
        source = str(ent.get("source", "")).strip()
        target = str(ent.get("target", "")).strip()
        if not source or not target:
            continue
        aliases = str(ent.get("aliases", "")).strip()
        note = str(ent.get("note", "")).strip()
        parts = [f"- {source} => {target}"]
        if aliases:
            parts.append(f"(aliases: {aliases})")
        if note:
            parts.append(f"[{note}]")
        lines.append(" ".join(parts))
    return "\n".join(lines) if lines else "(ยังไม่มีตารางคำเฉพาะ)"


def _format_dialogues_block(dialogues: list[dict[str, Any]]) -> str:
    if not dialogues:
        return "(ยังไม่มีกฎคู่สนทนาเฉพาะ)"
    lines: list[str] = []
    for dlg in dialogues:
        speaker = str(dlg.get("speaker", "")).strip() or "?"
        listener = str(dlg.get("listener", "")).strip() or "?"
        relation = str(dlg.get("relation", "")).strip()
        self_p = str(dlg.get("selfPronoun", "")).strip()
        addr = str(dlg.get("addressTerm", "")).strip()
        particle = str(dlg.get("particle", "")).strip()
        quote = str(dlg.get("quote", "")).strip()
        short_quote = quote[:80] + ("…" if len(quote) > 80 else "")
        parts = [f"- {speaker} → {listener}"]
        if relation:
            parts.append(f"({relation})")
        if self_p:
            parts.append(f"แทนตัว: {self_p}")
        if addr:
            parts.append(f"เรียกอีกฝ่าย: {addr}")
        if particle and particle != "ไม่ใส่":
            parts.append(f"หางเสียง: {particle}")
        if short_quote:
            parts.append(f'ตัวอย่างประโยค: "{short_quote}"')
        lines.append(" | ".join(parts))
    return "\n".join(lines) if lines else "(ยังไม่มีกฎคู่สนทนาเฉพาะ)"


def _is_word_char(ch: str) -> bool:
    return bool(re.match(r"[A-Za-z0-9_]", ch))


def apply_regex_guard(
    text: str, entities: list[dict[str, Any]] | None = None
) -> dict[str, Any]:
    """Replace leaked source terms/aliases with locked Thai targets and report leaks."""
    entities = entities or []
    rules: list[dict[str, Any]] = []
    for ent in entities:
        target = str(ent.get("target", "")).strip()
        source = str(ent.get("source", "")).strip()
        if not target or not source:
            continue
        case_sensitive = bool(ent.get("caseSensitive", False))
        terms = [source]
        aliases_raw = str(ent.get("aliases", "")).strip()
        if aliases_raw:
            terms.extend(t.strip() for t in aliases_raw.split(",") if t.strip())
        for term in terms:
            rules.append(
                {
                    "term": term,
                    "target": target,
                    "case_sensitive": case_sensitive,
                }
            )

    # Longest match first to avoid partial collisions (e.g. "Arthur Pendragon" before "Arthur")
    rules.sort(key=lambda r: len(r["term"]), reverse=True)

    output = text
    replaced_count = 0
    for rule in rules:
        term = rule["term"]
        target = rule["target"]
        flags = 0 if rule["case_sensitive"] else re.IGNORECASE
        escaped = re.escape(term)
        if _is_word_char(term[0]) and _is_word_char(term[-1]):
            pattern = re.compile(rf"(?<![A-Za-z0-9_]){escaped}(?![A-Za-z0-9_])", flags)
        else:
            pattern = re.compile(escaped, flags)
        output, count = pattern.subn(lambda _m, t=target: t, output)
        replaced_count += count

    latin_leaks = sorted(set(LATIN_WORD_RE.findall(output)))
    jp_leaks = sorted(set(JP_CHAR_RE.findall(output)))
    return {
        "text": output,
        "replaced_count": replaced_count,
        "latin_leaks": latin_leaks[:10],
        "jp_leaks": jp_leaks[:10],
        "locked_count": len(entities),
    }


def _build_regex_report(guard: dict[str, Any], model: str, para_count: int) -> str:
    parts = [
        f"แปลด้วย {model} เสร็จ {para_count} ย่อหน้า",
        f"Regex Guard ล็อกชื่อเฉพาะ {guard['locked_count']} คำ",
    ]
    if guard["replaced_count"] > 0:
        parts.append(f"แก้คำหลุดอัตโนมัติ {guard['replaced_count']} จุด")
    leaks: list[str] = []
    if guard["latin_leaks"]:
        leaks.append("EN: " + ", ".join(guard["latin_leaks"][:5]))
    if guard["jp_leaks"]:
        leaks.append("JP: " + ", ".join(guard["jp_leaks"][:5]))
    if leaks:
        return f"⚠️ {' · '.join(parts)} · พบอักษรต้นฉบับหลุด ({'; '.join(leaks)})"
    return f"✅ {' · '.join(parts)} · ไม่พบตัวอักษรต่างประเทศหลุดปน"


async def call_gemini(
    prompt: str,
    system_instruction: str,
    api_key: str,
    model: str | None = None,
    json_mode: bool = False,
    max_output_tokens: int | None = None,
    timeout: float = 90.0,
) -> str:
    if not api_key:
        raise GeminiError(
            400,
            "ยังไม่ได้ตั้งค่า Gemini API Key — กรุณาใส่คีย์ในเมนูตั้งค่า Gemini หรือในไฟล์ .env (GEMINI_API_KEY)",
        )

    chosen_model = resolve_model(model)
    url = f"{GEMINI_API_BASE}/{chosen_model}:generateContent"
    gen_config: dict[str, Any] = {"temperature": 0.4}
    if json_mode:
        gen_config["responseMimeType"] = "application/json"
    if max_output_tokens is not None:
        gen_config["maxOutputTokens"] = max_output_tokens

    payload: dict[str, Any] = {
        "contents": [{"role": "user", "parts": [{"text": prompt}]}],
        "generationConfig": gen_config,
    }
    if system_instruction:
        payload["systemInstruction"] = {"parts": [{"text": system_instruction}]}

    try:
        async with httpx.AsyncClient(timeout=timeout) as client:
            response = await client.post(
                url,
                headers={
                    "Content-Type": "application/json",
                    "x-goog-api-key": api_key,
                },
                json=payload,
            )
    except httpx.TimeoutException as exc:
        raise GeminiError(504, f"เชื่อมต่อ Gemini API เกินเวลา ({int(timeout)} วิ) กรุณาลองใหม่อีกครั้ง") from exc
    except httpx.RequestError as exc:
        raise GeminiError(502, f"ไม่สามารถเชื่อมต่อ Gemini API ได้: {exc}") from exc

    if response.status_code != 200:
        detail = ""
        try:
            err_body = response.json()
            detail = err_body.get("error", {}).get("message", "")
        except Exception:
            detail = response.text[:240]

        if response.status_code in (401, 403):
            raise GeminiError(401, f"Gemini API Key ไม่ถูกต้องหรือไม่มีสิทธิ์เข้าถึง ({detail or 'Unauthorized'})")
        if response.status_code == 429:
            raise GeminiError(429, "เกินโควตา Gemini API (429 Quota Exceeded) — กรุณารอสักครู่หรือสลับเป็น gemini-2.5-flash")
        if response.status_code == 400:
            raise GeminiError(400, f"คำขอไม่ถูกต้อง (400): {detail or 'Bad Request'}")
        raise GeminiError(502, f"Gemini API ตอบกลับผิดพลาด ({response.status_code}): {detail}")

    data = response.json()
    candidates = data.get("candidates") or []
    if not candidates:
        block_reason = data.get("promptFeedback", {}).get("blockReason", "")
        raise GeminiError(422, f"Gemini ไม่ได้ส่งข้อความกลับมา ({block_reason or 'no candidates'})")

    parts = candidates[0].get("content", {}).get("parts") or []
    text = "".join(str(p.get("text", "")) for p in parts if isinstance(p, dict)).strip()
    if not text:
        raise GeminiError(422, "ผลลัพธ์จาก Gemini ว่างเปล่า กรุณาลองใหม่อีกครั้ง")
    return text


async def test_gemini_key(api_key: str, model: str | None = None) -> dict[str, Any]:
    chosen_model = resolve_model(model)
    await call_gemini(
        prompt="Reply with OK.",
        system_instruction="Respond with only OK.",
        api_key=api_key,
        model=chosen_model,
        max_output_tokens=16,
        timeout=20.0,
    )
    return {"ok": True, "model": chosen_model}


async def scan_entities_and_dialogues(
    source_text: str,
    language: str,
    existing_entities: list[dict[str, Any]],
    api_key: str,
    model: str | None = None,
) -> dict[str, Any]:
    paras = split_paragraphs(source_text)
    if not paras:
        raise GeminiError(400, "ยังไม่มีข้อความต้นฉบับสำหรับสแกน")

    chosen_model = resolve_model(model)
    system_instruction = (
        "You are an expert literary translator preparing a glossary and dialogue sheet "
        "for translating an English or Japanese novel into natural Thai. "
        "Return ONLY valid JSON matching the exact schema requested."
    )
    prompt = f"""วิเคราะห์ต้นฉบับนิยายต่อไปนี้ (ภาษาต้นทาง: {language}) เพื่อสกัดคำเฉพาะที่ควรล็อกคำแปล และบทสนทนาที่ต้องคุมสรรพนาม/หางเสียง

ตารางคำเฉพาะที่มีอยู่แล้ว (อย่าสร้างซ้ำ):
{_format_entities_block(existing_entities)}

ส่งออกเป็น JSON รูปแบบนี้เท่านั้น:
{{
  "entities": [
    {{
      "source": "คำต้นฉบับที่ต้องล็อก เช่น Eldora",
      "target": "คำแปล/ทับศัพท์ไทยคงที่ เช่น เอลโดร่า",
      "categoryId": "char | place | skill | sfx",
      "note": "คำอธิบายสั้นๆ หรือสรรพนาม"
    }}
  ],
  "dialogues": [
    {{
      "quote": "ประโยคบทพูดต้นฉบับแบบตรงตัว",
      "speaker": "ผู้พูด",
      "listener": "ผู้ฟัง",
      "relation": "ความสัมพันธ์ เช่น น้อง → พี่ชาย",
      "selfPronoun": "คำแทนตัวภาษาไทย เช่น หนู / ผม / พี่ / ฉัน",
      "addressTerm": "คำเรียกอีกฝ่าย เช่น พี่ชาย / คุณ",
      "particle": "หางเสียง เช่น คะ / ค่ะ / ครับ / ไม่ใส่"
    }}
  ],
  "summary": "สรุปสั้นๆ ภาษาไทย 1 บรรทัดว่าพบอะไรบ้าง"
}}

ต้นฉบับ:
{source_text[:18000]}"""

    raw = await call_gemini(
        prompt=prompt,
        system_instruction=system_instruction,
        api_key=api_key,
        model=chosen_model,
        json_mode=True,
    )
    try:
        parsed = _extract_json_block(raw)
    except json.JSONDecodeError as exc:
        raise GeminiError(502, "ไม่สามารถอ่านผลลัพธ์ JSON จาก Gemini ได้ กรุณาลองสแกนใหม่อีกครั้ง") from exc

    entities = parsed.get("entities") if isinstance(parsed, dict) else []
    dialogues = parsed.get("dialogues") if isinstance(parsed, dict) else []
    summary = str(parsed.get("summary", "")).strip() if isinstance(parsed, dict) else ""

    clean_entities = []
    for ent in entities or []:
        if not isinstance(ent, dict):
            continue
        src = str(ent.get("source", "")).strip()
        tgt = str(ent.get("target", "")).strip()
        if not src or not tgt:
            continue
        cat_id = str(ent.get("categoryId", "char")).strip()
        if cat_id not in {"char", "place", "skill", "sfx"}:
            cat_id = "char"
        clean_entities.append(
            {
                "source": src,
                "target": tgt,
                "categoryId": cat_id,
                "note": str(ent.get("note", "")).strip(),
            }
        )

    clean_dialogues = []
    for dlg in dialogues or []:
        if not isinstance(dlg, dict):
            continue
        quote = str(dlg.get("quote", "")).strip()
        if not quote:
            continue
        clean_dialogues.append(
            {
                "quote": quote,
                "speaker": str(dlg.get("speaker", "")).strip() or "?",
                "listener": str(dlg.get("listener", "")).strip() or "?",
                "relation": str(dlg.get("relation", "")).strip() or "เท่าเทียม / เพื่อน",
                "selfPronoun": str(dlg.get("selfPronoun", "")).strip() or "ฉัน",
                "addressTerm": str(dlg.get("addressTerm", "")).strip() or "นาย / เธอ",
                "particle": str(dlg.get("particle", "")).strip() or "ไม่ใส่",
            }
        )

    if not summary:
        summary = f"สแกนด้วย {chosen_model} พบคำเฉพาะใหม่ {len(clean_entities)} คำ และบทพูด {len(clean_dialogues)} ประโยค"

    return {
        "entities": clean_entities,
        "dialogues": clean_dialogues,
        "summary": summary,
        "model": chosen_model,
    }


async def translate_chapter(
    source_text: str,
    language: str,
    entities: list[dict[str, Any]],
    dialogues: list[dict[str, Any]],
    api_key: str,
    model: str | None = None,
) -> dict[str, Any]:
    paras = split_paragraphs(source_text)
    if not paras:
        raise GeminiError(400, "ยังไม่มีข้อความต้นฉบับสำหรับแปล")

    chosen_model = resolve_model(model)
    entities_block = _format_entities_block(entities)
    dialogues_block = _format_dialogues_block(dialogues)

    system_instruction = (
        "คุณคือนักแปลนิยายมืออาชีพที่แปลภาษาอังกฤษและญี่ปุ่นเป็นภาษาไทยได้อย่างสละสลวยและเป็นธรรมชาติ "
        "กฎเหล็ก:\n"
        "1. แปลตรงจำนวนย่อหน้าแบบ 1:1 ตามลำดับที่ส่งให้ และส่งออกเป็น JSON array ของ string เท่านั้น\n"
        "2. ใช้คำทับศัพท์และคำแปลเฉพาะตามตาราง Glossary อย่างเคร่งครัด\n"
        "3. รักษาสรรพนาม คำเรียก และหางเสียงตามกฎคู่สนทนา\n"
        "4. ห้ามทิ้งตัวอักษรภาษาอังกฤษหรือญี่ปุ่นปนไว้ในคำแปล ยกเว้นไม่ได้กำหนดไว้\n"
        "5. ห้ามสรุป ตัดทอน หรือเติมข้อมูลที่ไม่มีในต้นฉบับ"
    )

    batch_size = 10
    translated_all: list[str] = []

    for start in range(0, len(paras), batch_size):
        batch = paras[start : start + batch_size]
        prev_context = translated_all[-2:] if translated_all else []
        context_block = (
            "\n\n".join(prev_context)
            if prev_context
            else "(นี่คือช่วงเปิดตอน)"
        )
        numbered_batch = json.dumps(batch, ensure_ascii=False, indent=2)

        prompt = f"""ภาษาต้นทาง: {language}

ตารางคำเฉพาะบังคับ (Glossary):
{entities_block}

กฎคู่สนทนาและสรรพนาม:
{dialogues_block}

บริบทย่อหน้าก่อนหน้า (ใช้เพื่อคุมน้ำเสียงและความต่อเนื่อง ห้ามแปลซ้ำ):
{context_block}

แปลย่อหน้าต่อไปนี้ทั้งหมด {len(batch)} ย่อหน้า เป็นภาษาไทย โดยคืนค่าเป็น JSON array ที่มีสมาชิก {len(batch)} ข้อเป๊ะๆ (1 ข้อต่อ 1 ย่อหน้า):
{numbered_batch}"""

        raw = await call_gemini(
            prompt=prompt,
            system_instruction=system_instruction,
            api_key=api_key,
            model=chosen_model,
            json_mode=True,
            timeout=120.0,
        )

        try:
            parsed = _extract_json_block(raw)
        except json.JSONDecodeError as exc:
            raise GeminiError(
                502,
                f"Gemini คืนรูปแบบข้อมูลผิดพลาดในชุดย่อหน้าที่ {start + 1}-{start + len(batch)} กรุณาลองอีกครั้ง",
            ) from exc

        if isinstance(parsed, dict):
            parsed = parsed.get("translations") or parsed.get("paragraphs") or []
        if not isinstance(parsed, list):
            raise GeminiError(502, "ผลลัพธ์การแปลไม่ใช่รายการย่อหน้า กรุณาลองอีกครั้ง")

        batch_out = [str(item).strip() for item in parsed]
        while len(batch_out) < len(batch):
            batch_out.append("(แปลไม่ครบ — กรุณากดแปลซ้ำ)")
        if len(batch_out) > len(batch):
            merged_tail = " ".join(batch_out[len(batch) - 1 :])
            batch_out = batch_out[: len(batch) - 1] + [merged_tail]

        translated_all.extend(batch_out)

    combined = "\n\n".join(translated_all)
    guard = apply_regex_guard(combined, entities)
    report = _build_regex_report(guard, chosen_model, len(paras))

    return {
        "aiRawText": guard["text"],
        "regexReport": report,
        "model": chosen_model,
        "paragraphCount": len(paras),
    }


async def polish_paragraph(
    before_text: str,
    source_para: str,
    tightness: int,
    mood: int,
    custom_instruction: str,
    entities: list[dict[str, Any]],
    api_key: str,
    model: str | None = None,
) -> dict[str, Any]:
    if not before_text.strip():
        raise GeminiError(400, "ยังไม่มีข้อความในย่อหน้านี้สำหรับปรับจูน")

    chosen_model = resolve_model(model)
    tight_desc = (
        "กระชับ ฉับไว ตัดคำฟุ่มเฟือย"
        if tightness < 40
        else "บรรยายละเอียด เห็นภาพชัดขึ้น"
        if tightness > 65
        else "สมดุลระหว่างความกระชับและภาพพจน์"
    )
    mood_desc = (
        "ละมุน นุ่มนวล อบอุ่น"
        if mood < 40
        else "เข้มข้น ดิบ ดุดัน"
        if mood > 65
        else "เป็นกลางตรงตามต้นฉบับ"
    )
    custom_line = custom_instruction.strip() or "เกลาให้เป็นภาษาไทยที่อ่านลื่น ไม่ติดกลิ่นแปล"

    system_instruction = (
        "คุณคือบรรณาธิการนิยายภาษาไทยมืออาชีพ หน้าที่ของคุณคือเกลาสำนวนเฉพาะย่อหน้าที่กำหนด "
        "โดยรักษาความหมายเดิม เหตุการณ์เดิม และชื่อเฉพาะในตาราง Glossary ให้ครบถ้วน "
        "ตอบเฉพาะข้อความภาษาไทยที่เกลาแล้วเท่านั้น ไม่ต้องมีคำอธิบายหรือเครื่องหมายคำพูดครอบทั้งย่อหน้า"
    )
    prompt = f"""ตารางคำเฉพาะบังคับ (ห้ามเปลี่ยนชื่อ):
{_format_entities_block(entities)}

ต้นฉบับอ้างอิง:
{source_para.strip() or "(ไม่มีต้นฉบับ)"}

คำแปลปัจจุบัน:
{before_text.strip()}

แนวทางการปรับจูน:
- ความกระชับ ({tightness}%): {tight_desc}
- น้ำเสียง/อารมณ์ ({mood}%): {mood_desc}
- คำสั่งเพิ่มเติม: {custom_line}

ส่งกลับเฉพาะย่อหน้าที่เกลาเสร็จแล้ว:"""

    raw_after = await call_gemini(
        prompt=prompt,
        system_instruction=system_instruction,
        api_key=api_key,
        model=chosen_model,
        json_mode=False,
        timeout=60.0,
    )
    guard = apply_regex_guard(raw_after.strip(), entities)
    return {
        "before": before_text.strip(),
        "after": guard["text"],
        "model": chosen_model,
    }
