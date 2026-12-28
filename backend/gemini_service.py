import asyncio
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

_http_client: httpx.AsyncClient | None = None


def _get_http_client() -> httpx.AsyncClient:
    """Return a shared keep-alive httpx.AsyncClient for Gemini API calls."""
    global _http_client
    if _http_client is None or _http_client.is_closed:
        _http_client = httpx.AsyncClient(
            timeout=90.0,
            limits=httpx.Limits(max_keepalive_connections=10, max_connections=20),
        )
    return _http_client


async def close_http_client() -> None:
    """Close the shared httpx.AsyncClient cleanly on app shutdown."""
    global _http_client
    if _http_client is not None and not _http_client.is_closed:
        await _http_client.aclose()
    _http_client = None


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
    """Safely parse JSON from Gemini response, handling fences or surrounding prose."""
    cleaned = raw_text.strip()
    try:
        return json.loads(cleaned)
    except json.JSONDecodeError as first_exc:
        fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)\s*```", cleaned)
        if fence_match:
            try:
                return json.loads(fence_match.group(1).strip())
            except json.JSONDecodeError:
                pass
        first_obj = cleaned.find("{")
        first_arr = cleaned.find("[")
        candidates: list[tuple[int, str, str]] = []
        if first_obj != -1:
            candidates.append((first_obj, "{", "}"))
        if first_arr != -1:
            candidates.append((first_arr, "[", "]"))
        candidates.sort(key=lambda item: item[0])
        for start_idx, _open_ch, close_ch in candidates:
            end_idx = cleaned.rfind(close_ch)
            if end_idx > start_idx:
                try:
                    return json.loads(cleaned[start_idx : end_idx + 1])
                except json.JSONDecodeError:
                    pass
        raise first_exc


def _build_char_lookup(entities: list[dict[str, Any]] | None) -> dict[str, dict[str, Any]]:
    lookup: dict[str, dict[str, Any]] = {}
    for ent in entities or []:
        if str(ent.get("categoryId", "")).strip() != "char":
            continue
        keys = [str(ent.get("source", "")).strip(), str(ent.get("target", "")).strip()]
        aliases_raw = str(ent.get("aliases", "")).strip()
        if aliases_raw:
            keys.extend(a.strip() for a in aliases_raw.split(",") if a.strip())
        for key in keys:
            if key:
                lookup[key.lower()] = ent
    return lookup


def _text_contains_term(text_lower: str, term: str) -> bool:
    t = term.strip().lower()
    if not t:
        return False
    if _is_word_char(t[0]) and _is_word_char(t[-1]):
        return bool(re.search(rf"(?<![a-z0-9_]){re.escape(t)}(?![a-z0-9_])", text_lower))
    return t in text_lower


def _filter_dialogues_for_batch(
    batch_text: str,
    dialogues: list[dict[str, Any]],
    entities: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    if not dialogues:
        return []
    low = batch_text.lower()
    char_terms: dict[str, list[str]] = {}
    for ent in entities or []:
        if str(ent.get("categoryId", "")).strip() != "char":
            continue
        src = str(ent.get("source", "")).strip()
        tgt = str(ent.get("target", "")).strip()
        aliases_raw = str(ent.get("aliases", "")).strip()
        terms = [t for t in [src, tgt] + ([a.strip() for a in aliases_raw.split(",") if a.strip()] if aliases_raw else []) if t]
        for t in terms:
            char_terms[t.lower()] = terms

    def _name_in_text(name: str) -> bool:
        clean = (name or "").strip()
        if not clean:
            return False
        candidates = char_terms.get(clean.lower()) or [clean]
        return any(_text_contains_term(low, c) for c in candidates)

    matched: list[dict[str, Any]] = []
    for dlg in dialogues:
        quote = str(dlg.get("quote", "")).strip().lower()
        speaker = str(dlg.get("speaker", "")).strip()
        listener = str(dlg.get("listener", "")).strip()
        snippet = quote[:40] if quote else ""
        if snippet and snippet in low:
            matched.append(dlg)
            continue
        if speaker and _name_in_text(speaker):
            if not listener or listener == "?" or _name_in_text(listener):
                matched.append(dlg)
    return matched


def _filter_entities_for_batch(
    batch_text: str,
    entities: list[dict[str, Any]],
    matched_dialogues: list[dict[str, Any]] | None = None,
) -> list[dict[str, Any]]:
    if not entities:
        return []
    low = batch_text.lower()
    active_names: set[str] = set()
    for dlg in matched_dialogues or []:
        sp = str(dlg.get("speaker", "")).strip().lower()
        li = str(dlg.get("listener", "")).strip().lower()
        if sp:
            active_names.add(sp)
        if li:
            active_names.add(li)

    matched: list[dict[str, Any]] = []
    for ent in entities:
        source = str(ent.get("source", "")).strip()
        target = str(ent.get("target", "")).strip()
        aliases_raw = str(ent.get("aliases", "")).strip()
        terms = [t for t in [source] + ([a.strip() for a in aliases_raw.split(",") if a.strip()] if aliases_raw else []) if t]
        check_terms = terms + ([target] if target else [])
        name_keys = {t.lower() for t in check_terms}
        if (name_keys & active_names) or any(_text_contains_term(low, t) for t in check_terms):
            matched.append(ent)
    return matched


def parse_trait_tokens(raw: Any) -> list[tuple[str, str]]:
    """Parse signed trait formula strings (e.g. '+สุขุม +อบอุ่น -พูดหยาบ ~ขี้อาย') or legacy unsigned strings."""
    if not raw:
        return []
    tokens: list[tuple[str, str]] = []
    if isinstance(raw, list):
        for item in raw:
            if isinstance(item, dict):
                label = str(item.get("label", "")).strip().lstrip("+-~").strip()
                if label:
                    raw_sign = item.get("sign")
                    sign = "~" if raw_sign == "~" else ("-" if raw_sign == "-" else "+")
                    tokens.append((sign, label))
            else:
                tokens.extend(parse_trait_tokens(str(item)))
    else:
        text = str(raw).strip()
        if not text:
            return []
        has_signed = bool(re.search(r"(?:^|[\s,])([+-~])\s*[^+\-~\s,]", text))
        if has_signed:
            parts = [p.strip() for p in re.split(r",|\s+(?=[+-~][^+\-~\s,])", text) if p.strip()]
            for idx, part in enumerate(parts):
                if part.startswith("+"):
                    label = part[1:].strip()
                    if label:
                        tokens.append(("+", label))
                elif part.startswith("-"):
                    label = part[1:].strip()
                    if label:
                        tokens.append(("-", label))
                elif part.startswith("~"):
                    label = part[1:].strip()
                    if label:
                        tokens.append(("~", label))
                elif idx == 0 and re.search(r"\s", part):
                    for word in [w.strip() for w in part.split() if w.strip()]:
                        tokens.append(("+", word))
                else:
                    tokens.append(("+", part))
        else:
            parts = [p.strip() for p in re.split(r"[,/]+|\s+", text) if p.strip()]
            for label in parts:
                tokens.append(("+", label))

    dedup: dict[str, tuple[str, str]] = {}
    for sign, label in tokens:
        key = label.lower()
        if key in dedup:
            del dedup[key]
        dedup[key] = (sign, label)
    return list(dedup.values())


def _split_pos_neg(raw: Any) -> tuple[list[str], list[str]]:
    pos: dict[str, str] = {}
    neg: dict[str, str] = {}
    for sign, label in parse_trait_tokens(raw):
        key = label.lower()
        if sign == "~":
            pos.pop(key, None)
            neg.pop(key, None)
        elif sign == "-":
            pos.pop(key, None)
            neg[key] = label
        else:
            neg.pop(key, None)
            pos[key] = label
    return list(pos.values()), list(neg.values())


def _format_used_traits_block(
    batch_entities: list[dict[str, Any]],
    batch_dialogues: list[dict[str, Any]],
    trait_catalog: list[dict[str, Any]] | None = None,
) -> str:
    """Include descriptions ONLY for atomic traits actually referenced in the current batch."""
    if not trait_catalog:
        return ""
    catalog_map: dict[str, tuple[str, str]] = {}
    for item in trait_catalog:
        label = str(item.get("label", "")).strip()
        desc = str(item.get("desc", "")).strip()
        if label and desc:
            catalog_map[label.lower()] = (label, desc)
    if not catalog_map:
        return ""

    used_keys: list[str] = []
    seen: set[str] = set()

    def collect(raw_val: Any) -> None:
        for sign, label in parse_trait_tokens(raw_val):
            if sign == "~":
                continue
            key = label.lower()
            if key in catalog_map and key not in seen:
                seen.add(key)
                used_keys.append(key)

    for ent in batch_entities:
        if str(ent.get("categoryId", "")).strip() == "char":
            collect(ent.get("resolvedStyle") or ent.get("defaultStyle") or "")
            collect(ent.get("preferences") or "")
    for dlg in batch_dialogues:
        collect(dlg.get("speechStyle") or "")

    if not used_keys:
        return ""
    return "\n".join(f"- {catalog_map[k][0]}: {catalog_map[k][1]}" for k in used_keys)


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
        cat_id = str(ent.get("categoryId", "")).strip()
        gender = str(ent.get("gender", "")).strip()
        raw_style = str(ent.get("resolvedStyle") or ent.get("defaultStyle") or "").strip()
        raw_prefs = str(ent.get("preferences") or "").strip()
        raw_skills = str(ent.get("resolvedSkills") or "").strip()
        def_self = str(ent.get("defaultSelfPronoun") or "").strip()
        def_part = str(ent.get("defaultParticle") or "").strip()
        note = str(ent.get("note", "")).strip()

        parts = [f"- {source} => {target}"]
        if aliases:
            parts.append(f"(aliases: {aliases})")
        meta: list[str] = []
        if cat_id == "char" and gender and gender != "ไม่ระบุ":
            meta.append(f"เพศ: {gender}")
        if cat_id == "char" and def_self:
            meta.append(f"คำแทนตัวประจำตัว: {def_self}")
        if cat_id == "char" and def_part:
            meta.append(f"หางเสียงประจำตัว: {def_part}")
        if cat_id == "char" and raw_style:
            core_pos, core_neg = _split_pos_neg(raw_style)
            if core_pos:
                meta.append(f"แก่นตัวตน: {', '.join(core_pos)}")
            if core_neg:
                meta.append(f"ข้อห้ามประจำตัว: ห้าม{', '.join(core_neg)}")
        if cat_id == "char" and raw_prefs:
            pref_pos, pref_neg = _split_pos_neg(raw_prefs)
            pref_parts: list[str] = []
            if pref_pos:
                pref_parts.append(f"ชอบ[{', '.join(pref_pos)}]")
            if pref_neg:
                pref_parts.append(f"ไม่ชอบ[{', '.join(pref_neg)}]")
            if pref_parts:
                meta.append(f"รสนิยมต่อคนอื่น: {' / '.join(pref_parts)}")
        if cat_id == "char" and raw_skills:
            sk_pos, sk_neg = _split_pos_neg(raw_skills)
            sk_parts: list[str] = []
            if sk_pos:
                sk_parts.append(f"มี[{', '.join(sk_pos)}]")
            if sk_neg:
                sk_parts.append(f"ขาด/บาดเจ็บ[{', '.join(sk_neg)}]")
            if sk_parts:
                meta.append(f"ทักษะ/สถานะปัจจุบัน: {' / '.join(sk_parts)}")
        if note:
            meta.append(f"บริบท: {note}")
        if meta:
            parts.append(f"[{' | '.join(meta)}]")
        lines.append(" ".join(parts))
    return "\n".join(lines) if lines else "(ยังไม่มีตารางคำเฉพาะ)"


def _format_dialogues_block(
    dialogues: list[dict[str, Any]],
    entities: list[dict[str, Any]] | None = None,
) -> str:
    if not dialogues:
        return "(ยังไม่มีกฎคู่สนทนาเฉพาะ)"
    char_lookup = _build_char_lookup(entities)
    lines: list[str] = []
    for dlg in dialogues:
        speaker = str(dlg.get("speaker", "")).strip() or "?"
        listener = str(dlg.get("listener", "")).strip() or "?"
        char_ent = char_lookup.get(speaker.lower())
        gender = str(dlg.get("gender", "")).strip()
        if (not gender or gender == "ไม่ระบุ") and char_ent:
            gender = str(char_ent.get("gender", "")).strip()
        relation = str(dlg.get("relation", "")).strip()
        raw_hat = str(dlg.get("speechStyle", "")).strip()
        raw_core = str(char_ent.get("resolvedStyle") or char_ent.get("defaultStyle") or "").strip() if char_ent else ""
        self_p = str(dlg.get("selfPronoun", "")).strip()
        addr = str(dlg.get("addressTerm", "")).strip()
        particle = str(dlg.get("particle", "")).strip()
        quote = str(dlg.get("quote", "")).strip()
        short_quote = quote[:80] + ("…" if len(quote) > 80 else "")

        core_pos, core_neg = _split_pos_neg(raw_core)
        hat_pos, hat_neg = _split_pos_neg(raw_hat)
        hat_neg_lower = {x.lower() for x in hat_neg}
        core_pos_lower = {x.lower() for x in core_pos}

        effective_core_pos = [x for x in core_pos if x.lower() not in hat_neg_lower]
        suppressed_core = [x for x in core_pos if x.lower() in hat_neg_lower]
        hat_forbid = [x for x in hat_neg if x.lower() not in core_pos_lower]

        parts = [f"- {speaker} → {listener}"]
        if gender and gender != "ไม่ระบุ":
            parts.append(f"เพศผู้พูด: {gender}")
        if relation:
            parts.append(f"({relation})")

        if effective_core_pos:
            parts.append(f"แก่นตัวตน(คงไว้ห้ามหลุด): {', '.join(effective_core_pos)}")
        if core_neg:
            parts.append(f"ข้อห้ามประจำตัว: ห้าม{', '.join(core_neg)}")

        if hat_pos or suppressed_core or hat_forbid:
            if hat_pos:
                parts.append(f"หมวกเมื่อคุยกับ {listener}(สวมทับแก่น): {', '.join(hat_pos)}")
            if suppressed_core:
                parts.append(f"ลดชั่วคราวเฉพาะคู่นี้: {', '.join(suppressed_core)}")
            if hat_forbid:
                parts.append(f"ห้ามใช้โทน: {', '.join(hat_forbid)}")
        elif effective_core_pos or core_neg:
            parts.append("ใช้แก่นตัวตนตรงๆ (ไม่ใส่หมวกเฉพาะคู่)")

        # 3-Tier Pronoun Resolution: (1) Dialogue explicit lock -> (2) Character Tag default -> (3) Auto by personality
        char_def_self = str(char_ent.get("defaultSelfPronoun", "")).strip() if char_ent else ""
        char_def_part = str(char_ent.get("defaultParticle", "")).strip() if char_ent else ""

        if self_p:
            parts.append(f"แทนตัวเอง: {self_p}")
        elif char_def_self:
            parts.append(f"แทนตัวเอง(จาก Tag ตัวละคร): {char_def_self}")
        else:
            parts.append("แทนตัวเอง: (อัตโนมัติตามเพศ แก่นนิสัย และความสัมพันธ์)")

        if addr:
            parts.append(f"เรียกอีกฝ่าย: {addr}")
        else:
            parts.append("เรียกอีกฝ่าย: (อัตโนมัติตามนิสัยและระดับความสัมพันธ์)")

        if particle == "ไม่ใส่":
            parts.append("หางเสียง: ไม่ใส่ (ห้ามเติม ค่ะ/ครับ)")
        elif particle:
            parts.append(f"หางเสียง: {particle}")
        elif char_def_part == "ไม่ใส่":
            parts.append("หางเสียง(จาก Tag ตัวละคร): ไม่ใส่ (ห้ามเติม ค่ะ/ครับ)")
        elif char_def_part:
            parts.append(f"หางเสียง(จาก Tag ตัวละคร): {char_def_part}")
        else:
            parts.append("หางเสียง: (อัตโนมัติตามนิสัยและบริบท)")
        if short_quote:
            parts.append(f'ตัวอย่างประโยค: "{short_quote}"')
        lines.append(" | ".join(parts))
    return "\n".join(lines) if lines else "(ยังไม่มีกฎคู่สนทนาเฉพาะ)"


def _is_word_char(ch: str) -> bool:
    return bool(re.match(r"[A-Za-z0-9_]", ch))


def _build_guard_matcher(entities: list[dict[str, Any]] | None) -> dict[str, Any]:
    """Precompile a single-pass regex matcher to avoid cascading replacements and repeated compiles."""
    raw_rules: list[tuple[str, str, bool]] = []
    valid_entity_count = 0
    for ent in entities or []:
        target = str(ent.get("target", "")).strip()
        source = str(ent.get("source", "")).strip()
        if not target or not source:
            continue
        valid_entity_count += 1
        case_sensitive = bool(ent.get("caseSensitive", False))
        terms = [source]
        aliases_raw = str(ent.get("aliases", "")).strip()
        if aliases_raw:
            terms.extend(t.strip() for t in aliases_raw.split(",") if t.strip())
        for term in terms:
            raw_rules.append((term, target, case_sensitive))

    # Longest match first so longer phrases win before shorter substrings
    raw_rules.sort(key=lambda r: len(r[0]), reverse=True)

    exact_map: dict[str, str] = {}
    lower_map: dict[str, str] = {}
    seen_patterns: set[tuple[str, bool, bool]] = set()
    patterns: list[str] = []

    for term, target, case_sensitive in raw_rules:
        low = term.lower()
        if case_sensitive:
            if term not in exact_map:
                exact_map[term] = target
        else:
            if low not in lower_map:
                lower_map[low] = target

        start_word = _is_word_char(term[0])
        end_word = _is_word_char(term[-1])
        pat_key = (low, start_word, end_word)
        if pat_key in seen_patterns:
            continue
        seen_patterns.add(pat_key)
        escaped = re.escape(term)
        prefix = r"(?<![A-Za-z0-9_])" if start_word else ""
        suffix = r"(?![A-Za-z0-9_])" if end_word else ""
        patterns.append(f"{prefix}{escaped}{suffix}")

    compiled_re = re.compile("|".join(patterns), re.IGNORECASE) if patterns else None
    return {
        "regex": compiled_re,
        "exact_map": exact_map,
        "lower_map": lower_map,
        "locked_count": valid_entity_count,
    }


def apply_regex_guard(
    text: str,
    entities: list[dict[str, Any]] | None = None,
    matcher: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Replace leaked source terms/aliases with locked Thai targets in a single pass and report leaks."""
    m = matcher if matcher is not None else _build_guard_matcher(entities)
    compiled_re = m["regex"]
    exact_map = m["exact_map"]
    lower_map = m["lower_map"]

    replaced_count = 0
    if compiled_re is not None and text:
        def _repl(match: re.Match[str]) -> str:
            nonlocal replaced_count
            tok = match.group(0)
            replacement = exact_map.get(tok)
            if replacement is None:
                replacement = lower_map.get(tok.lower())
            if replacement is not None:
                replaced_count += 1
                return replacement
            return tok

        output = compiled_re.sub(_repl, text)
    else:
        output = text

    latin_leaks = sorted(set(LATIN_WORD_RE.findall(output)))
    jp_leaks = sorted(set(JP_CHAR_RE.findall(output)))
    return {
        "text": output,
        "replaced_count": replaced_count,
        "latin_leaks": latin_leaks[:10],
        "jp_leaks": jp_leaks[:10],
        "locked_count": m["locked_count"],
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
        client = _get_http_client()
        response = await client.post(
            url,
            headers={
                "Content-Type": "application/json",
                "x-goog-api-key": api_key,
            },
            json=payload,
            timeout=timeout,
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


_DEFAULT_SCAN_CAT_IDS = ("char", "place", "skill", "sfx")


def _format_scan_categories(
    tag_categories: list[dict[str, Any]] | None = None,
) -> tuple[set[str], str, str]:
    valid_ids: list[str] = []
    rule_lines: list[str] = []
    for cat in tag_categories or []:
        if not isinstance(cat, dict):
            continue
        cid = str(cat.get("id", "")).strip()
        if not cid or cid in valid_ids:
            continue
        valid_ids.append(cid)
        label = str(cat.get("label", cid)).strip()
        rule = str(cat.get("rule", "")).strip()
        rule_lines.append(f"- {cid} ({label}): {rule}" if rule else f"- {cid} ({label})")
    if not valid_ids:
        return set(_DEFAULT_SCAN_CAT_IDS), " | ".join(_DEFAULT_SCAN_CAT_IDS), ""
    choices = " | ".join(valid_ids)
    rules_block = "\nหมวด Tag ที่ใช้งานและกฎประจำหมวด:\n" + "\n".join(rule_lines) + "\n"
    return set(valid_ids), choices, rules_block


def _sanitize_scan_output(
    parsed: Any,
    valid_cat_ids: set[str] | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]], str]:
    allowed_cats = valid_cat_ids or set(_DEFAULT_SCAN_CAT_IDS)
    fallback_cat = "char" if "char" in allowed_cats else next(iter(allowed_cats), "char")
    entities = parsed.get("entities") if isinstance(parsed, dict) else []
    dialogues = parsed.get("dialogues") if isinstance(parsed, dict) else []
    summary = str(parsed.get("summary", "")).strip() if isinstance(parsed, dict) else ""

    clean_entities: list[dict[str, Any]] = []
    for ent in entities or []:
        if not isinstance(ent, dict):
            continue
        src = str(ent.get("source", "")).strip()
        tgt = str(ent.get("target", "")).strip()
        if not src or not tgt:
            continue
        cat_id = str(ent.get("categoryId", fallback_cat)).strip()
        if cat_id not in allowed_cats:
            cat_id = fallback_cat
        clean_entities.append(
            {
                "source": src,
                "target": tgt,
                "categoryId": cat_id,
                "gender": str(ent.get("gender", "")).strip() or "ไม่ระบุ" if cat_id == "char" else "",
                "defaultSelfPronoun": str(ent.get("defaultSelfPronoun", "")).strip() if cat_id == "char" else "",
                "defaultParticle": str(ent.get("defaultParticle", "")).strip() if cat_id == "char" else "",
                "defaultStyle": str(ent.get("defaultStyle", "")).strip() if cat_id == "char" else "",
                "preferences": str(ent.get("preferences", "")).strip() if cat_id == "char" else "",
                "note": str(ent.get("note", "")).strip(),
            }
        )

    clean_dialogues: list[dict[str, Any]] = []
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
                "gender": str(dlg.get("gender", "")).strip() or "ไม่ระบุ",
                "relation": str(dlg.get("relation", "")).strip() or "เท่าเทียม / เพื่อน",
                "speechStyle": str(dlg.get("speechStyle", "")).strip(),
                "selfPronoun": str(dlg.get("selfPronoun", "")).strip(),
                "addressTerm": str(dlg.get("addressTerm", "")).strip(),
                "particle": str(dlg.get("particle", "")).strip(),
            }
        )

    return clean_entities, clean_dialogues, summary


def _is_incomplete_char(ent: dict[str, Any]) -> bool:
    if str(ent.get("categoryId", "")).strip() != "char":
        return False
    gender = str(ent.get("gender", "")).strip()
    style = str(ent.get("defaultStyle", "")).strip()
    return (not gender or gender == "ไม่ระบุ") or (not style)


def _format_scan_known_entities(known_entities: list[dict[str, Any]]) -> tuple[str, str]:
    complete_lines: list[str] = []
    incomplete_lines: list[str] = []
    for ent in known_entities or []:
        if not isinstance(ent, dict):
            continue
        source = str(ent.get("source", "")).strip()
        target = str(ent.get("target", "")).strip()
        if not source or not target:
            continue
        if _is_incomplete_char(ent):
            missing: list[str] = []
            gender = str(ent.get("gender", "")).strip()
            if not gender or gender == "ไม่ระบุ":
                missing.append("เพศ")
            if not str(ent.get("defaultStyle", "")).strip():
                missing.append("แก่นนิสัย")
            incomplete_lines.append(f"- {source} => {target} (ยังขาด: {', '.join(missing)})")
        else:
            complete_lines.append(f"- {source} => {target}")
    complete_block = "\n".join(complete_lines) if complete_lines else "(ยังไม่มี)"
    incomplete_block = "\n".join(incomplete_lines) if incomplete_lines else ""
    return complete_block, incomplete_block


def _merge_missing_char_fields(existing: dict[str, Any], incoming: dict[str, Any]) -> bool:
    changed = False
    cur_g = str(existing.get("gender", "")).strip()
    inc_g = str(incoming.get("gender", "")).strip()
    if (not cur_g or cur_g == "ไม่ระบุ") and inc_g and inc_g != "ไม่ระบุ":
        existing["gender"] = inc_g
        changed = True
    for field in ("defaultStyle", "defaultSelfPronoun", "defaultParticle", "preferences", "note"):
        if not str(existing.get(field, "")).strip() and str(incoming.get(field, "")).strip():
            existing[field] = str(incoming.get(field, "")).strip()
            changed = True
    return changed


def _format_scan_trait_catalog(
    trait_catalog: list[dict[str, Any]] | None = None,
) -> str:
    lines: list[str] = []
    for item in trait_catalog or []:
        if not isinstance(item, dict):
            continue
        label = str(item.get("label", "")).strip()
        if not label:
            continue
        desc = str(item.get("desc", "")).strip()
        lines.append(f"- {label}: {desc}" if desc else f"- {label}")
    if not lines:
        return ""
    return (
        "\nคลังแม่สีนิสัยมาตรฐาน (เลือกผสมคำเดี่ยว +/- จากคลังนี้ก่อนสร้างคำใหม่):\n"
        + "\n".join(lines)
        + "\n"
    )


async def _scan_paragraphs_batch(
    batch_items: list[tuple[int, str]],
    language: str,
    known_entities: list[dict[str, Any]],
    api_key: str,
    chosen_model: str,
    tag_categories: list[dict[str, Any]] | None = None,
    neighbor_context: str = "",
    trait_catalog: list[dict[str, Any]] | None = None,
    base_complete_block: str | None = None,
    session_complete_lines: list[str] | None = None,
    incomplete_block_override: str | None = None,
) -> dict[str, Any]:
    valid_cat_ids, cat_choices, cat_rules_block = _format_scan_categories(tag_categories)
    trait_catalog_block = _format_scan_trait_catalog(trait_catalog)
    if base_complete_block is None:
        complete_block, computed_incomplete = _format_scan_known_entities(known_entities)
        incomplete_block = computed_incomplete if incomplete_block_override is None else incomplete_block_override
    else:
        complete_block = base_complete_block
        if incomplete_block_override is None:
            _, incomplete_block = _format_scan_known_entities(known_entities)
        else:
            incomplete_block = incomplete_block_override
    session_complete_section = (
        "\nคำเฉพาะที่เพิ่งสแกนพบเพิ่มเติมในตอนนี้ (ห้ามส่งซ้ำ):\n"
        + "\n".join(session_complete_lines)
        + "\n"
        if session_complete_lines
        else ""
    )
    incomplete_section = (
        f"\nตัวละครที่มีชื่อแล้วแต่ข้อมูลยังไม่ครบ (ห้ามเดาเอง! แต่ถ้าย่อหน้าชุดนี้มีบทพูด/การกระทำที่เผยเพศหรือแก่นนิสัยชัดเจน ให้ส่งชื่อ source เดิมกลับมาใน entities เพื่อเติมเฉพาะช่องที่ยังขาดได้):\n{incomplete_block}\n"
        if incomplete_block
        else ""
    )
    neighbor_section = (
        f"\nบริบทย่อหน้าข้างเคียง (ใช้อ่านประกอบเพื่อระบุผู้พูด/เพศ/นิสัยให้แม่นขึ้นเท่านั้น ห้ามสกัดคำเฉพาะหรือบทพูดจากส่วนบริบทนี้):\n{neighbor_context}\n"
        if neighbor_context
        else ""
    )
    system_instruction = (
        "You are an expert literary translator preparing a glossary and dialogue sheet "
        "for translating an English or Japanese novel into natural Thai. "
        "Never guess a character's gender or personality when the text does not clearly show it. "
        "Return ONLY valid JSON matching the exact schema requested."
    )
    numbered_text = "\n\n".join(f"[ย่อหน้า ¶{idx + 1}]\n{text}" for idx, text in batch_items)
    prompt = f"""วิเคราะห์ย่อหน้าต้นฉบับนิยายต่อไปนี้ (ภาษาต้นทาง: {language}) เพื่อสกัดคำเฉพาะที่ควรล็อกคำแปล และบทสนทนาที่ต้องคุมสรรพนาม/หางเสียง
{cat_rules_block}{trait_catalog_block}
กฎเหล็กเรื่องการสกัดนิสัยตัวละคร (No-Guess Rule):
- หากตัวละครเพิ่งถูกเอ่ยชื่อและยังไม่มีบทพูดหรือการกระทำที่บ่งบอกนิสัย/เพศชัดเจน ให้ใส่ "gender": "ไม่ระบุ" และ "defaultStyle": "" ไว้ก่อน **ห้ามเดาเอง**

ส่งออกเป็น JSON รูปแบบนี้เท่านั้น:
{{
  "entities": [
    {{
      "source": "คำต้นฉบับใหม่ (หรือชื่อตัวละครที่ข้อมูลยังไม่ครบและเพิ่งเผยข้อมูลในชุดนี้)",
      "target": "คำแปล/ทับศัพท์ไทยคงที่ เช่น เอลโดร่า",
      "categoryId": "{cat_choices}",
      "gender": "หญิง | ชาย | ไม่ระบุ (เฉพาะหมวด char · ไม่ชัดให้ใส่ ไม่ระบุ)",
      "defaultSelfPronoun": "คำแทนตัวเองประจำตัวตามนิสัย (เฉพาะหมวด char · เว้นว่างได้ถ้าไม่ชัด)",
      "defaultParticle": "หางเสียงประจำตัว (เฉพาะหมวด char · เว้นว่างได้ถ้าไม่ชัด)",
      "defaultStyle": "แก่นนิสัย 2-4 คำเดี่ยวแบบมีเครื่องหมาย +/- (เฉพาะหมวด char เช่น +สุขุม +อบอุ่น -พูดหยาบ · ไม่ชัดให้เว้นว่าง)",
      "preferences": "รสนิยมต่อคนอื่นแบบมีเครื่องหมาย +/- (เฉพาะหมวด char · เว้นว่างได้ถ้าไม่ชัด)",
      "note": "บริบท/โทนการแปล เช่น เมืองหลวง ขุนนางเยอะ ใช้ภาษาหรูหรา"
    }}
  ],
  "dialogues": [
    {{
      "quote": "ประโยคบทพูดต้นฉบับแบบตรงตัวจากย่อหน้าที่ส่งให้ (ดึงได้แม้เป็นตัวละครที่มีอยู่แล้ว)",
      "speaker": "ผู้พูด",
      "listener": "ผู้ฟัง",
      "gender": "หญิง | ชาย | ไม่ระบุ",
      "relation": "ความสัมพันธ์/บริบทสังคม เช่น น้อง → พี่ชาย",
      "speechStyle": "หมวก/ท่าทีเมื่อคุยกับคู่สนทนานี้แบบคำเดี่ยว +/- (เช่น +ขี้อ้อน -ทางการ)",
      "selfPronoun": "คำแทนตัวเองเฉพาะคู่นี้ (เว้นว่างได้ถ้าอยากให้เลือกตามนิสัย)",
      "addressTerm": "คำเรียกอีกฝ่ายเฉพาะคู่นี้ (เว้นว่างได้ถ้าอยากให้เลือกตามนิสัย)",
      "particle": "หางเสียงเฉพาะคู่นี้ (เว้นว่างได้ถ้าอยากให้เลือกตามนิสัย)"
    }}
  ],
  "summary": "สรุปสั้นๆ ภาษาไทย 1 บรรทัดว่าพบอะไรบ้าง"
}}

คำเฉพาะที่มีข้อมูลครบอยู่แล้วในคลังเรื่อง (ห้ามส่งคำเดิมซ้ำใน entities แต่ใช้เป็น speaker/listener ใน dialogues ได้):
{complete_block}
{session_complete_section}{incomplete_section}{neighbor_section}
ย่อหน้าที่จะวิเคราะห์:
{numbered_text}"""

    raw = await call_gemini(
        prompt=prompt,
        system_instruction=system_instruction,
        api_key=api_key,
        model=chosen_model,
        json_mode=True,
        timeout=90.0,
    )
    try:
        parsed = _extract_json_block(raw)
    except json.JSONDecodeError as exc:
        raise GeminiError(502, "ไม่สามารถอ่านผลลัพธ์ JSON จาก Gemini ได้ กรุณาลองสแกนใหม่อีกครั้ง") from exc

    clean_entities, clean_dialogues, summary = _sanitize_scan_output(parsed, valid_cat_ids)
    return {
        "entities": clean_entities,
        "dialogues": clean_dialogues,
        "summary": summary,
    }


async def scan_chapter_stream(
    source_text: str,
    language: str,
    existing_entities: list[dict[str, Any]],
    api_key: str,
    model: str | None = None,
    para_indices: list[int] | None = None,
    start_offset: int = 0,
    batch_size: int = 12,
    batch_delay_ms: int = 0,
    tag_categories: list[dict[str, Any]] | None = None,
    trait_catalog: list[dict[str, Any]] | None = None,
    is_disconnected: Any | None = None,
):
    paras = split_paragraphs(source_text)
    if not paras:
        raise GeminiError(400, "ยังไม่มีข้อความต้นฉบับสำหรับสแกน")

    if para_indices is not None and len(para_indices) > 0:
        valid_set = {
            int(i) for i in para_indices if isinstance(i, int) and 0 <= int(i) < len(paras)
        }
        target_indices = sorted(valid_set)
        if not target_indices:
            raise GeminiError(400, "ไม่พบย่อหน้าที่เลือกสำหรับสแกน")
        safe_batch = max(1, min(int(batch_size or 10), 25))
    else:
        target_indices = list(range(len(paras)))
        safe_batch = max(1, int(batch_size or 12))

    chosen_model = resolve_model(model)
    total_target = len(target_indices)
    safe_offset = max(0, min(int(start_offset or 0), total_target))
    total_batches = (total_target + safe_batch - 1) // safe_batch

    working_entities: list[dict[str, Any]] = [
        dict(e) for e in (existing_entities or []) if isinstance(e, dict)
    ]
    known_map: dict[str, dict[str, Any]] = {}
    for e in working_entities:
        src_key = str(e.get("source", "")).strip().lower()
        if src_key and src_key not in known_map:
            known_map[src_key] = e

    # Snapshot chapter-baseline complete entities once so the prompt prefix stays
    # byte-for-byte identical across all batches 1..N (Gemini implicit prefix caching).
    base_complete_block, _ = _format_scan_known_entities(working_entities)
    baseline_complete_keys: set[str] = {
        str(e.get("source", "")).strip().lower()
        for e in working_entities
        if str(e.get("source", "")).strip()
        and str(e.get("target", "")).strip()
        and not _is_incomplete_char(e)
    }

    total_added_ents = 0
    total_enriched_ents = 0
    total_added_dlgs = 0

    yield {
        "type": "start",
        "totalTarget": total_target,
        "totalBatches": total_batches,
        "startOffset": safe_offset,
        "model": chosen_model,
    }

    for offset in range(safe_offset, total_target, safe_batch):
        if offset > safe_offset and batch_delay_ms > 0:
            await asyncio.sleep(min(int(batch_delay_ms), 5000) / 1000.0)
        if is_disconnected and await is_disconnected():
            return
        chunk_indices = target_indices[offset : offset + safe_batch]
        batch_num = (offset // safe_batch) + 1

        neighbor_context = ""
        if len(chunk_indices) <= 3:
            chunk_set = set(chunk_indices)
            ctx_parts: list[str] = []
            prev_i = chunk_indices[0] - 1
            next_i = chunk_indices[-1] + 1
            if prev_i >= 0 and prev_i not in chunk_set:
                ctx_parts.append(f"[บริบทก่อนหน้า ¶{prev_i + 1}]\n{paras[prev_i][:450]}")
            if next_i < len(paras) and next_i not in chunk_set:
                ctx_parts.append(f"[บริบทถัดไป ¶{next_i + 1}]\n{paras[next_i][:450]}")
            neighbor_context = "\n\n".join(ctx_parts)

        session_complete_lines: list[str] = []
        for e in working_entities:
            src = str(e.get("source", "")).strip()
            tgt = str(e.get("target", "")).strip()
            if not src or not tgt or _is_incomplete_char(e):
                continue
            if src.lower() not in baseline_complete_keys:
                session_complete_lines.append(f"- {src} => {tgt}")
        _, cur_incomplete_block = _format_scan_known_entities(working_entities)

        yield {
            "type": "batch_start",
            "batch": batch_num,
            "totalBatches": total_batches,
            "fromPara": chunk_indices[0],
            "toPara": chunk_indices[-1],
            "paraIndices": chunk_indices,
            "completedCount": offset,
            "totalTarget": total_target,
        }

        try:
            batch_res = await _scan_paragraphs_batch(
                batch_items=[(i, paras[i]) for i in chunk_indices],
                language=language,
                known_entities=working_entities,
                api_key=api_key,
                chosen_model=chosen_model,
                tag_categories=tag_categories,
                neighbor_context=neighbor_context,
                trait_catalog=trait_catalog,
                base_complete_block=base_complete_block,
                session_complete_lines=session_complete_lines,
                incomplete_block_override=cur_incomplete_block,
            )
        except GeminiError as exc:
            yield {
                "type": "error",
                "message": exc.message,
                "statusCode": exc.status_code,
                "failedBatch": batch_num,
                "failedOffset": offset,
                "fromPara": chunk_indices[0],
                "completedCount": offset,
                "totalTarget": total_target,
            }
            return

        new_ents: list[dict[str, Any]] = []
        enriched_ents: list[dict[str, Any]] = []
        for ent in batch_res["entities"]:
            key = ent["source"].strip().lower()
            if not key:
                continue
            if key not in known_map:
                known_map[key] = dict(ent)
                working_entities.append(known_map[key])
                new_ents.append(ent)
            elif _is_incomplete_char(known_map[key]):
                if _merge_missing_char_fields(known_map[key], ent):
                    enriched_ents.append(ent)

        total_added_ents += len(new_ents)
        total_enriched_ents += len(enriched_ents)
        total_added_dlgs += len(batch_res["dialogues"])

        yield {
            "type": "batch_done",
            "batch": batch_num,
            "totalBatches": total_batches,
            "fromPara": chunk_indices[0],
            "toPara": chunk_indices[-1],
            "paraIndices": chunk_indices,
            "entities": new_ents,
            "enrichedEntities": enriched_ents,
            "dialogues": batch_res["dialogues"],
            "summary": batch_res["summary"],
            "completedCount": offset + len(chunk_indices),
            "totalTarget": total_target,
        }

    yield {
        "type": "complete",
        "totalTarget": total_target,
        "addedEntities": total_added_ents,
        "enrichedCount": total_enriched_ents,
        "addedDialogues": total_added_dlgs,
        "model": chosen_model,
    }


async def scan_entities_and_dialogues(
    source_text: str,
    language: str,
    existing_entities: list[dict[str, Any]],
    api_key: str,
    model: str | None = None,
    tag_categories: list[dict[str, Any]] | None = None,
    trait_catalog: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    paras = split_paragraphs(source_text)
    if not paras:
        raise GeminiError(400, "ยังไม่มีข้อความต้นฉบับสำหรับสแกน")

    chosen_model = resolve_model(model)
    truncated = len(source_text) > 65000
    valid_cat_ids, cat_choices, cat_rules_block = _format_scan_categories(tag_categories)
    trait_catalog_block = _format_scan_trait_catalog(trait_catalog)
    complete_block, incomplete_block = _format_scan_known_entities(existing_entities)
    incomplete_section = (
        f"\nตัวละครที่มีชื่อแล้วแต่ข้อมูลยังไม่ครบ (ห้ามเดาเอง แต่ถ้าต้นฉบับนี้เผยเพศหรือแก่นนิสัยชัดเจน ให้ส่งชื่อ source เดิมกลับมาใน entities เพื่อเติมเฉพาะช่องที่ยังขาดได้):\n{incomplete_block}\n"
        if incomplete_block
        else ""
    )
    system_instruction = (
        "You are an expert literary translator preparing a glossary and dialogue sheet "
        "for translating an English or Japanese novel into natural Thai. "
        "Never guess a character's gender or personality when the text does not clearly show it. "
        "Return ONLY valid JSON matching the exact schema requested."
    )
    prompt = f"""วิเคราะห์ต้นฉบับนิยายต่อไปนี้ (ภาษาต้นทาง: {language}) เพื่อสกัดคำเฉพาะที่ควรล็อกคำแปล และบทสนทนาที่ต้องคุมสรรพนาม/หางเสียง
{cat_rules_block}{trait_catalog_block}
กฎเหล็กเรื่องการสกัดนิสัยตัวละคร (No-Guess Rule):
- หากตัวละครเพิ่งถูกเอ่ยชื่อและยังไม่มีบทพูดหรือการกระทำที่บ่งบอกนิสัย/เพศชัดเจน ให้ใส่ "gender": "ไม่ระบุ" และ "defaultStyle": "" ไว้ก่อน **ห้ามเดาเอง**

ส่งออกเป็น JSON รูปแบบนี้เท่านั้น:
{{
  "entities": [
    {{
      "source": "คำต้นฉบับที่ต้องล็อก เช่น Eldora",
      "target": "คำแปล/ทับศัพท์ไทยคงที่ เช่น เอลโดร่า",
      "categoryId": "{cat_choices}",
      "gender": "หญิง | ชาย | ไม่ระบุ (เฉพาะหมวด char)",
      "defaultSelfPronoun": "คำแทนตัวเองประจำตัวตามนิสัย (เฉพาะหมวด char เช่น ข้า / ดิฉัน / หนู · เว้นว่างได้ถ้าไม่ชัด)",
      "defaultParticle": "หางเสียงประจำตัว (เฉพาะหมวด char เช่น คะ / ค่ะ / ครับ / ไม่ใส่ · เว้นว่างได้ถ้าไม่ชัด)",
      "defaultStyle": "แก่นนิสัย 2-4 คำเดี่ยวแบบมีเครื่องหมาย +/- (เฉพาะหมวด char เช่น +สุขุม +อบอุ่น -พูดหยาบ)",
      "preferences": "รสนิยมต่อคนอื่นแบบมีเครื่องหมาย +/- (เฉพาะหมวด char เช่น +สุภาพ -กดดัน · เว้นว่างได้ถ้าต้นฉบับไม่ชัด)",
      "note": "บริบท/โทนการแปล เช่น เมืองหลวง ขุนนางเยอะ ใช้ภาษาหรูหรา"
    }}
  ],
  "dialogues": [
    {{
      "quote": "ประโยคบทพูดต้นฉบับแบบตรงตัว",
      "speaker": "ผู้พูด",
      "listener": "ผู้ฟัง",
      "gender": "หญิง | ชาย | ไม่ระบุ",
      "relation": "ความสัมพันธ์/บริบทสังคม เช่น น้องสาว → พี่ชาย",
      "speechStyle": "หมวก/ท่าทีเมื่อคุยกับคู่สนทนานี้แบบคำเดี่ยว +/- (เช่น +ขี้อ้อน -ทางการ)",
      "selfPronoun": "คำแทนตัวเองเฉพาะคู่นี้ (เว้นว่างได้ถ้าอยากให้เลือกตามนิสัย)",
      "addressTerm": "คำเรียกอีกฝ่ายเฉพาะคู่นี้ (เว้นว่างได้ถ้าอยากให้เลือกตามนิสัย)",
      "particle": "หางเสียงเฉพาะคู่นี้ (เว้นว่างได้ถ้าอยากให้เลือกตามนิสัย)"
    }}
  ],
  "summary": "สรุปสั้นๆ ภาษาไทย 1 บรรทัดว่าพบอะไรบ้าง"
}}

คำเฉพาะที่มีข้อมูลครบแล้ว (ห้ามสร้างซ้ำ):
{complete_block}
{incomplete_section}
ต้นฉบับ:
{source_text[:65000]}"""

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

    clean_entities, clean_dialogues, summary = _sanitize_scan_output(parsed, valid_cat_ids)

    if not summary:
        summary = f"สแกนด้วย {chosen_model} พบคำเฉพาะใหม่ {len(clean_entities)} คำ และบทพูด {len(clean_dialogues)} ประโยค"
    if truncated:
        summary = f"{summary} (หมายเหตุ: สแกนช่วง 65,000 ตัวอักษรแรกของตอนยาว)"

    return {
        "entities": clean_entities,
        "dialogues": clean_dialogues,
        "summary": summary,
        "model": chosen_model,
        "truncated": truncated,
    }


_TRANSLATION_SYSTEM_INSTRUCTION = (
    "คุณคือนักแปลนิยายมืออาชีพที่แปลภาษาอังกฤษและญี่ปุ่นเป็นภาษาไทยได้อย่างสละสลวยและเป็นธรรมชาติ "
    "กฎเหล็ก:\n"
    "1. แปลตรงจำนวนย่อหน้าแบบ 1:1 ตามลำดับที่ส่งให้ และส่งออกเป็น JSON array ของ string เท่านั้น\n"
    "2. ใช้คำทับศัพท์และคำแปลเฉพาะตามตาราง Glossary อย่างเคร่งครัด พร้อมปรับโทนบรรยายตามบริบทสถานที่/ตัวละครที่แนบมา\n"
    "3. รักษาเพศ สรรพนาม หางเสียง และยึดหลัก 'แก่นตัวตน + หมวกคู่สนทนา' — คงแก่นตัวตนของตัวละครไว้เสมอ ห้ามเปลี่ยนเป็นคนละคน (ห้ามสิงร่าง) ใช้หมวกคู่สนทนาปรับเฉพาะระดับความสุภาพ ระยะห่าง และท่าทีเฉพาะเวลาคุยกับคู่สนทนานั้น และเคารพข้อห้าม (-) อย่างเคร่งครัด หากคู่สนทนาไม่ได้ล็อกสรรพนาม/คำเรียกไว้ ให้เลือกคำแทนตัวเอง คำเรียกอีกฝ่าย และหางเสียงภาษาไทยให้สอดคล้องกับเพศ แก่นนิสัย และความสัมพันธ์ของผู้พูดอย่างเป็นธรรมชาติ\n"
    "4. ห้ามทิ้งตัวอักษรภาษาอังกฤษหรือญี่ปุ่นปนไว้ในคำแปล ยกเว้นไม่ได้กำหนดไว้\n"
    "5. ห้ามสรุป ตัดทอน หรือเติมข้อมูลที่ไม่มีในต้นฉบับ"
)


async def _translate_batch(
    batch: list[str],
    start: int,
    language: str,
    entities: list[dict[str, Any]],
    dialogues: list[dict[str, Any]],
    prev_context: list[str],
    api_key: str,
    chosen_model: str,
    trait_catalog: list[dict[str, Any]] | None = None,
    style_rule: str = "",
) -> list[str]:
    batch_text = "\n\n".join(batch)
    batch_dialogues = _filter_dialogues_for_batch(batch_text, dialogues, entities)
    batch_entities = _filter_entities_for_batch(batch_text, entities, batch_dialogues)
    entities_block = _format_entities_block(batch_entities)
    dialogues_block = _format_dialogues_block(batch_dialogues, entities)
    used_traits_block = _format_used_traits_block(batch_entities, batch_dialogues, trait_catalog)
    traits_section = (
        f"\nพจนานุกรมแม่สีนิสัยที่ใช้ในชุดย่อหน้านี้:\n{used_traits_block}\n"
        if used_traits_block
        else ""
    )
    style_section = (
        f"\nกฎสำนวนประจำตัวนักแปล (ยึดถือตลอดการแปล):\n{style_rule.strip()}\n"
        if (style_rule or "").strip()
        else ""
    )
    context_block = (
        "\n\n".join(prev_context)
        if prev_context
        else "(นี่คือช่วงเปิดตอน)"
    )
    numbered_batch = json.dumps(batch, ensure_ascii=False, indent=2)

    prompt = f"""ภาษาต้นทาง: {language}
{style_section}
ตารางคำเฉพาะบังคับ (Glossary):
{entities_block}

กฎคู่สนทนาและสรรพนาม:
{dialogues_block}
{traits_section}
บริบทย่อหน้าก่อนหน้า (ใช้เพื่อคุมน้ำเสียงและความต่อเนื่อง ห้ามแปลซ้ำ):
{context_block}

แปลย่อหน้าต่อไปนี้ทั้งหมด {len(batch)} ย่อหน้า เป็นภาษาไทย โดยคืนค่าเป็น JSON array ที่มีสมาชิก {len(batch)} ข้อเป๊ะๆ (1 ข้อต่อ 1 ย่อหน้า):
{numbered_batch}"""

    raw = await call_gemini(
        prompt=prompt,
        system_instruction=_TRANSLATION_SYSTEM_INSTRUCTION,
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
    return batch_out


async def translate_chapter(
    source_text: str,
    language: str,
    entities: list[dict[str, Any]],
    dialogues: list[dict[str, Any]],
    api_key: str,
    model: str | None = None,
    trait_catalog: list[dict[str, Any]] | None = None,
    style_rule: str = "",
) -> dict[str, Any]:
    paras = split_paragraphs(source_text)
    if not paras:
        raise GeminiError(400, "ยังไม่มีข้อความต้นฉบับสำหรับแปล")

    chosen_model = resolve_model(model)
    batch_size = 10
    translated_all: list[str] = []

    for start in range(0, len(paras), batch_size):
        batch = paras[start : start + batch_size]
        prev_context = translated_all[-2:] if translated_all else []
        batch_out = await _translate_batch(
            batch=batch,
            start=start,
            language=language,
            entities=entities,
            dialogues=dialogues,
            prev_context=prev_context,
            api_key=api_key,
            chosen_model=chosen_model,
            trait_catalog=trait_catalog,
            style_rule=style_rule,
        )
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


async def translate_chapter_stream(
    source_text: str,
    language: str,
    entities: list[dict[str, Any]],
    dialogues: list[dict[str, Any]],
    api_key: str,
    model: str | None = None,
    trait_catalog: list[dict[str, Any]] | None = None,
    batch_size: int = 10,
    batch_delay_ms: int = 0,
    style_rule: str = "",
    start_index: int = 0,
    existing_translated: list[str] | None = None,
    is_disconnected: Any | None = None,
):
    paras = split_paragraphs(source_text)
    if not paras:
        raise GeminiError(400, "ยังไม่มีข้อความต้นฉบับสำหรับแปล")

    chosen_model = resolve_model(model)
    safe_batch_size = max(1, int(batch_size or 10))
    total_paras = len(paras)
    start_idx = max(0, min(int(start_index or 0), total_paras))
    guard_matcher = _build_guard_matcher(entities)

    translated_all: list[str] = [str(x).strip() for x in (existing_translated or [])[:start_idx]]
    while len(translated_all) < start_idx:
        translated_all.append("(ยังไม่แปล)")

    total_batches = (total_paras + safe_batch_size - 1) // safe_batch_size

    yield {
        "type": "start",
        "totalParas": total_paras,
        "totalBatches": total_batches,
        "startIndex": start_idx,
        "model": chosen_model,
    }

    for start in range(start_idx, total_paras, safe_batch_size):
        if start > start_idx and batch_delay_ms > 0:
            await asyncio.sleep(min(int(batch_delay_ms), 5000) / 1000.0)
        if is_disconnected and await is_disconnected():
            return
        end = min(start + safe_batch_size, total_paras)
        batch_num = (start // safe_batch_size) + 1
        batch = paras[start:end]

        yield {
            "type": "batch_start",
            "batch": batch_num,
            "totalBatches": total_batches,
            "fromPara": start,
            "toPara": end - 1,
            "completedParas": len(translated_all),
            "totalParas": total_paras,
        }

        prev_context = translated_all[-2:] if translated_all else []
        try:
            batch_out = await _translate_batch(
                batch=batch,
                start=start,
                language=language,
                entities=entities,
                dialogues=dialogues,
                prev_context=prev_context,
                api_key=api_key,
                chosen_model=chosen_model,
                trait_catalog=trait_catalog,
                style_rule=style_rule,
            )
        except GeminiError as exc:
            yield {
                "type": "error",
                "message": exc.message,
                "statusCode": exc.status_code,
                "failedBatch": batch_num,
                "failedStartIndex": start,
                "completedParas": len(translated_all),
                "totalParas": total_paras,
            }
            return

        guarded_batch = [apply_regex_guard(p, matcher=guard_matcher)["text"] for p in batch_out]
        translated_all.extend(guarded_batch)

        yield {
            "type": "batch_done",
            "batch": batch_num,
            "totalBatches": total_batches,
            "fromPara": start,
            "toPara": end - 1,
            "paragraphs": guarded_batch,
            "completedParas": len(translated_all),
            "totalParas": total_paras,
        }

    combined = "\n\n".join(translated_all)
    guard = apply_regex_guard(combined, matcher=guard_matcher)
    report = _build_regex_report(guard, chosen_model, total_paras)

    yield {
        "type": "complete",
        "aiRawText": guard["text"],
        "regexReport": report,
        "model": chosen_model,
        "paragraphCount": total_paras,
    }


async def retranslate_single_paragraph(
    source_para: str,
    para_index: int,
    language: str,
    entities: list[dict[str, Any]],
    dialogues: list[dict[str, Any]],
    api_key: str,
    model: str | None = None,
    trait_catalog: list[dict[str, Any]] | None = None,
    prev_context: list[str] | None = None,
    next_source_hint: str = "",
    instruction: str = "",
    style_rule: str = "",
) -> dict[str, Any]:
    clean_source = (source_para or "").strip()
    if not clean_source:
        raise GeminiError(400, "ไม่พบข้อความต้นฉบับสำหรับย่อหน้านี้")

    chosen_model = resolve_model(model)
    matched_dialogues = _filter_dialogues_for_batch(clean_source, dialogues, entities)
    matched_entities = _filter_entities_for_batch(clean_source, entities, matched_dialogues)
    entities_block = _format_entities_block(matched_entities)
    dialogues_block = _format_dialogues_block(matched_dialogues, entities)
    used_traits_block = _format_used_traits_block(matched_entities, matched_dialogues, trait_catalog)
    traits_section = (
        f"\nพจนานุกรมแม่สีนิสัยที่ใช้ในย่อหน้านี้:\n{used_traits_block}\n"
        if used_traits_block
        else ""
    )
    style_section = (
        f"\nกฎสำนวนประจำตัวนักแปล (ยึดถือตลอดการแปล):\n{style_rule.strip()}\n"
        if (style_rule or "").strip()
        else ""
    )
    prev_list = [str(p).strip() for p in (prev_context or []) if str(p).strip()][-2:]
    context_block = "\n\n".join(prev_list) if prev_list else "(นี่คือย่อหน้าเปิดตอน)"
    next_hint = (next_source_hint or "").strip()[:160]
    next_section = f"\nตัวอย่างต้นฉบับย่อหน้าถัดไป (ใช้ดูความต่อเนื่องเท่านั้น ห้ามแปล):\n{next_hint}\n" if next_hint else ""
    extra_line = f"\nคำสั่งเพิ่มเติมจากผู้ใช้:\n{instruction.strip()}\n" if (instruction or "").strip() else ""

    system_instruction = (
        "คุณคือนักแปลนิยายมืออาชีพที่แปลภาษาอังกฤษและญี่ปุ่นเป็นภาษาไทยได้อย่างสละสลวยและเป็นธรรมชาติ "
        "แปลเฉพาะย่อหน้าที่กำหนดให้ตรงความหมาย รักษาชื่อเฉพาะตาม Glossary ยึดหลัก 'แก่นตัวตน + หมวกคู่สนทนา' "
        "และเคารพข้อห้าม (-) อย่างเคร่งครัด "
        "ตอบเฉพาะคำแปลภาษาไทยของย่อหน้านี้เพียงย่อหน้าเดียวเท่านั้น ห้ามมีคำอธิบายหรือเครื่องหมายคำพูดครอบทั้งย่อหน้า"
    )
    prompt = f"""ภาษาต้นทาง: {language}

ตารางคำเฉพาะบังคับ (Glossary):
{entities_block}

กฎคู่สนทนาและสรรพนาม:
{dialogues_block}
{traits_section}{style_section}
บริบทย่อหน้าก่อนหน้า (ใช้คุมน้ำเสียงและความต่อเนื่อง ห้ามแปลซ้ำ):
{context_block}
{next_section}{extra_line}
แปลย่อหน้า ¶{int(para_index) + 1} ต่อไปนี้เป็นภาษาไทยให้สละสลวย:
{clean_source}"""

    raw = await call_gemini(
        prompt=prompt,
        system_instruction=system_instruction,
        api_key=api_key,
        model=chosen_model,
        json_mode=False,
        timeout=60.0,
    )
    guard = apply_regex_guard(raw.strip(), entities)
    return {
        "paraIndex": int(para_index),
        "text": guard["text"],
        "model": chosen_model,
        "replacedCount": guard["replaced_count"],
        "latinLeaks": guard["latin_leaks"],
        "jpLeaks": guard["jp_leaks"],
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
    style_rule: str = "",
) -> dict[str, Any]:
    if not before_text.strip():
        raise GeminiError(400, "ยังไม่มีข้อความในย่อหน้านี้สำหรับปรับจูน")

    chosen_model = resolve_model(model)
    matched_entities = _filter_entities_for_batch(f"{source_para}\n{before_text}", entities, [])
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
    style_section = (
        f"\nกฎสำนวนประจำตัวนักแปล:\n{style_rule.strip()}\n"
        if (style_rule or "").strip()
        else ""
    )

    system_instruction = (
        "คุณคือบรรณาธิการนิยายภาษาไทยมืออาชีพ หน้าที่ของคุณคือเกลาสำนวนเฉพาะย่อหน้าที่กำหนด "
        "โดยรักษาความหมายเดิม เหตุการณ์เดิม และชื่อเฉพาะในตาราง Glossary ให้ครบถ้วน "
        "ตอบเฉพาะข้อความภาษาไทยที่เกลาแล้วเท่านั้น ไม่ต้องมีคำอธิบายหรือเครื่องหมายคำพูดครอบทั้งย่อหน้า"
    )
    prompt = f"""ตารางคำเฉพาะบังคับ (ห้ามเปลี่ยนชื่อ):
{_format_entities_block(matched_entities)}
{style_section}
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


async def polish_paragraphs_batch(
    items: list[dict[str, Any]],
    tightness: int,
    mood: int,
    custom_instruction: str,
    entities: list[dict[str, Any]],
    api_key: str,
    model: str | None = None,
    style_rule: str = "",
) -> dict[str, Any]:
    clean_items = [
        {
            "paraIndex": int(it.get("paraIndex", i)),
            "beforeText": str(it.get("beforeText", "")).strip(),
            "sourcePara": str(it.get("sourcePara", "")).strip(),
        }
        for i, it in enumerate(items or [])
        if isinstance(it, dict) and str(it.get("beforeText", "")).strip()
    ]
    if not clean_items:
        raise GeminiError(400, "ยังไม่มีข้อความในย่อหน้าที่เลือกสำหรับปรับจูน")
    if len(clean_items) > 20:
        raise GeminiError(400, "ส่งเกลาได้สูงสุดครั้งละ 20 ย่อหน้า")

    chosen_model = resolve_model(model)
    combined_text = "\n\n".join(
        f"{it['sourcePara']}\n{it['beforeText']}" for it in clean_items
    )
    matched_entities = _filter_entities_for_batch(combined_text, entities, [])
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
    payload_list = [
        {
            "para": it["paraIndex"] + 1,
            "source": it["sourcePara"],
            "current": it["beforeText"],
        }
        for it in clean_items
    ]
    system_instruction = (
        "คุณคือบรรณาธิการนิยายภาษาไทยมืออาชีพ หน้าที่ของคุณคือเกลาสำนวนชุดย่อหน้าที่กำหนดแบบ 1:1 "
        "โดยรักษาความหมาย เหตุการณ์ ลำดับย่อหน้า และชื่อเฉพาะในตาราง Glossary ให้ครบถ้วน "
        "และทำให้จังหวะภาษาระหว่างย่อหน้าต่อเนื่องลื่นไหล "
        "ตอบกลับเป็น JSON array ของ string เท่านั้น ห้ามมีคำอธิบายเพิ่มเติม"
    )
    style_section = (
        f"\nกฎสำนวนประจำตัวนักแปล:\n{style_rule.strip()}\n"
        if (style_rule or "").strip()
        else ""
    )
    prompt = f"""ตารางคำเฉพาะบังคับ (ห้ามเปลี่ยนชื่อ):
{_format_entities_block(matched_entities)}
{style_section}
แนวทางการปรับจูน:
- ความกระชับ ({tightness}%): {tight_desc}
- น้ำเสียง/อารมณ์ ({mood}%): {mood_desc}
- คำสั่งเพิ่มเติม: {custom_line}

เกลาข้อความทั้งหมด {len(clean_items)} ย่อหน้าต่อไปนี้ โดยคืนค่าเป็น JSON array ที่มีสมาชิก {len(clean_items)} ข้อเป๊ะๆ (1 ข้อต่อ 1 ย่อหน้า ตามลำดับ):
{json.dumps(payload_list, ensure_ascii=False, indent=2)}"""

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
        raise GeminiError(502, "Gemini คืนรูปแบบข้อมูลผิดพลาดในการเกลาหลายย่อหน้า กรุณาลองอีกครั้ง") from exc

    if isinstance(parsed, dict):
        parsed = parsed.get("results") or parsed.get("paragraphs") or parsed.get("translations") or []
    if not isinstance(parsed, list):
        raise GeminiError(502, "ผลลัพธ์การเกลาหลายย่อหน้าไม่ใช่รายการข้อความ กรุณาลองอีกครั้ง")

    outputs = [str(x).strip() for x in parsed]
    while len(outputs) < len(clean_items):
        outputs.append(clean_items[len(outputs)]["beforeText"])
    if len(outputs) > len(clean_items):
        tail = " ".join(outputs[len(clean_items) - 1 :])
        outputs = outputs[: len(clean_items) - 1] + [tail]

    guard_matcher = _build_guard_matcher(entities)
    results = []
    for it, after_raw in zip(clean_items, outputs):
        guard = apply_regex_guard(after_raw or it["beforeText"], matcher=guard_matcher)
        results.append(
            {
                "paraIndex": it["paraIndex"],
                "before": it["beforeText"],
                "after": guard["text"],
            }
        )
    return {"results": results, "model": chosen_model}


async def retranslate_paragraphs_batch(
    items: list[dict[str, Any]],
    language: str,
    entities: list[dict[str, Any]],
    dialogues: list[dict[str, Any]],
    api_key: str,
    model: str | None = None,
    trait_catalog: list[dict[str, Any]] | None = None,
    prev_context: list[str] | None = None,
    next_source_hint: str = "",
    instruction: str = "",
    style_rule: str = "",
) -> dict[str, Any]:
    clean_items = [
        {
            "paraIndex": int(it.get("paraIndex", i)),
            "sourcePara": str(it.get("sourcePara", "")).strip(),
        }
        for i, it in enumerate(items or [])
        if isinstance(it, dict) and str(it.get("sourcePara", "")).strip()
    ]
    if not clean_items:
        raise GeminiError(400, "ไม่พบข้อความต้นฉบับสำหรับย่อหน้าที่เลือก")
    if len(clean_items) > 20:
        raise GeminiError(400, "ส่งแปลใหม่ได้สูงสุดครั้งละ 20 ย่อหน้า")

    chosen_model = resolve_model(model)
    combined_source = "\n\n".join(it["sourcePara"] for it in clean_items)
    matched_dialogues = _filter_dialogues_for_batch(combined_source, dialogues, entities)
    matched_entities = _filter_entities_for_batch(combined_source, entities, matched_dialogues)
    entities_block = _format_entities_block(matched_entities)
    dialogues_block = _format_dialogues_block(matched_dialogues, entities)
    used_traits_block = _format_used_traits_block(matched_entities, matched_dialogues, trait_catalog)
    traits_section = (
        f"\nพจนานุกรมแม่สีนิสัยที่ใช้ในชุดย่อหน้านี้:\n{used_traits_block}\n"
        if used_traits_block
        else ""
    )
    style_section = (
        f"\nกฎสำนวนประจำตัวนักแปล (ยึดถือตลอดการแปล):\n{style_rule.strip()}\n"
        if (style_rule or "").strip()
        else ""
    )
    prev_list = [str(p).strip() for p in (prev_context or []) if str(p).strip()][-2:]
    context_block = "\n\n".join(prev_list) if prev_list else "(ไม่มีบริบทก่อนหน้า)"
    next_hint = (next_source_hint or "").strip()[:160]
    next_section = f"\nตัวอย่างต้นฉบับย่อหน้าถัดไป (ใช้ดูความต่อเนื่องเท่านั้น ห้ามแปล):\n{next_hint}\n" if next_hint else ""
    extra_line = f"\nคำสั่งเพิ่มเติมจากผู้ใช้:\n{instruction.strip()}\n" if (instruction or "").strip() else ""
    batch_list = [it["sourcePara"] for it in clean_items]

    prompt = f"""ภาษาต้นทาง: {language}

ตารางคำเฉพาะบังคับ (Glossary):
{entities_block}

กฎคู่สนทนาและสรรพนาม:
{dialogues_block}
{traits_section}{style_section}
บริบทย่อหน้าก่อนหน้า (ใช้เพื่อคุมน้ำเสียงและความต่อเนื่อง ห้ามแปลซ้ำ):
{context_block}
{next_section}{extra_line}
แปลย่อหน้าต่อไปนี้ทั้งหมด {len(batch_list)} ย่อหน้า เป็นภาษาไทย โดยคืนค่าเป็น JSON array ที่มีสมาชิก {len(batch_list)} ข้อเป๊ะๆ (1 ข้อต่อ 1 ย่อหน้า ตามลำดับ):
{json.dumps(batch_list, ensure_ascii=False, indent=2)}"""

    raw = await call_gemini(
        prompt=prompt,
        system_instruction=_TRANSLATION_SYSTEM_INSTRUCTION,
        api_key=api_key,
        model=chosen_model,
        json_mode=True,
        timeout=120.0,
    )
    try:
        parsed = _extract_json_block(raw)
    except json.JSONDecodeError as exc:
        raise GeminiError(502, "Gemini คืนรูปแบบข้อมูลผิดพลาดในการแปลใหม่หลายย่อหน้า กรุณาลองอีกครั้ง") from exc

    if isinstance(parsed, dict):
        parsed = parsed.get("translations") or parsed.get("paragraphs") or parsed.get("results") or []
    if not isinstance(parsed, list):
        raise GeminiError(502, "ผลลัพธ์การแปลใหม่ไม่ใช่รายการย่อหน้า กรุณาลองอีกครั้ง")

    outputs = [str(x).strip() for x in parsed]
    while len(outputs) < len(clean_items):
        outputs.append("(แปลไม่ครบ — กรุณากดแปลซ้ำ)")
    if len(outputs) > len(clean_items):
        tail = " ".join(outputs[len(clean_items) - 1 :])
        outputs = outputs[: len(clean_items) - 1] + [tail]

    guard_matcher = _build_guard_matcher(entities)
    results = []
    for it, text_raw in zip(clean_items, outputs):
        guard = apply_regex_guard(text_raw, matcher=guard_matcher)
        results.append(
            {
                "paraIndex": it["paraIndex"],
                "text": guard["text"],
            }
        )
    return {"results": results, "model": chosen_model}
