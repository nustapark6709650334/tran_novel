import {
  getState,
  setState,
  getActiveGroup,
  getActiveItem,
  getTranslateItemData,
  setTranslateStep,
  setTranslatePipelineMode,
  updateTranslateUI,
  setSingleLayer,
  swapRecentSingleLayer,
  updateChapterSource,
  addTagCategory,
  updateTagCategory,
  deleteTagCategory,
  upsertEntityTag,
  importEntitiesToItem,
  deleteEntityTag,
  globalRenameEntity,
  addDialogueCard,
  updateDialogueCard,
  deleteDialogueCard,
  runAutoScan,
  splitParagraphs,
  runTranslate,
  runPolishParagraph,
  isGeminiReady,
  applyFinalParagraph,
  undoFinalText,
  redoFinalText,
  addModeGroup,
  addModeItem,
  restoreFromTrash,
  checkTrashRestoreConflict,
} from "../store.js?v=1";
import {
  esc,
  escapeRegExp,
  buildEntityMatcher,
  downloadTextFile,
  formatNovelForExport,
} from "../utils.js?v=1";

const LAYER_OPTIONS = [
  { id: "source", label: "📄 ต้นฉบับ" },
  { id: "tagged", label: "🏷️ หลังติด Tag & คู่สนทนา" },
  { id: "ai_raw", label: "🤖 ฉบับแปล AI" },
  { id: "final", label: "✍️ ฉบับเกลาแล้ว" },
];

const RELATION_PRESETS = [
  { label: "น้อง → พี่ชาย", self: "หนู", addr: "bro → พี่ชาย", particle: "คะ / ค่ะ" },
  { label: "พี่ → น้อง", self: "พี่", addr: "เรา / ชื่อ", particle: "ไม่ใส่" },
  { label: "เพื่อน → เพื่อน", self: "ฉัน / เรา", addr: "นาย / แก", particle: "ไม่ใส่" },
  { label: "รุ่นน้อง → รุ่นพี่", self: "หนู / ผม", addr: "-senpai → พี่", particle: "คะ / ครับ" },
  { label: "คู่รัก", self: "เค้า / ผม / พี่", addr: "เธอ / ที่รัก", particle: "ไม่ใส่" },
  { label: "ศัตรู / กดดัน", self: "ข้า / ฉัน", addr: "แก / เจ้า", particle: "ไม่ใส่" },
];

const ICON_PRESETS = ["👤", "🏙️", "⚔️", "💥", "🧙", "🐉", "👑", "🔮", "📜", "🏰", "🌿", "🔥", "💎", "🛡️", "🎭", "📖", "🌙", "🏷️"];

const SLIM_STEPS = [
  { num: 1, label: "วางต้นฉบับ" },
  { num: 2, label: "Tag & คู่สนทนา" },
  { num: 3, label: "แปลจริง" },
  { num: 4, label: "ตรวจทาน & เทียบ" },
  { num: 5, label: "จัดหน้า & ส่งออก" },
];

let editingEntityId = "";
let editingCatId = "";
let selectedDlgId = "";
const hiddenTagTypes = new Set(); // stores hidden categoryIds and/or "dialogue"
let stageSearchQuery = "";
let stageSearchBarVisible = false;
let stageSearchOpen = false;
let stageSearchMatchIdx = 0;
let stageSearchPendingNearest = false;
let stageSearchHasJumped = false;
let showPolishBar = false;
let modelMenuOpen = false;
let tagStudioSearch = "";
let tagStudioCatFilter = "all";
let exportPreset = "web_novel"; // "web_novel" | "book" | "original"
let exportSplitDialogue = true;
let exportSplitAfterDialogue = false;
let exportSkipShortQuotes = true;
let toastMsg = "";
let lastDeletedTrashId = "";

function renderToastBanner(state) {
  if (!toastMsg) return "";
  const canUndo =
    Boolean(lastDeletedTrashId) &&
    (state?.trash || []).some((entry) => entry.trashId === lastDeletedTrashId);
  return `<div class="inline-toast ok"><span>${esc(toastMsg)}</span>${
    canUndo
      ? `<button type="button" class="btn mini-btn inline-undo-btn" data-undo-trash-id="${esc(lastDeletedTrashId)}">↩️ เลิกทำ</button>`
      : ""
  }</div>`;
}
let polishPending = null; // { paraIdx, before, after, promptLabel }
let polishTight = 50;
let polishMood = 50;
let polishCustom = "";
let initializedForContainer = null;
let latestContext = null;
let lastRenderedItemId = null;
let popoverEl = null;
let popoverState = null; // { mode: "select" | "edit_entity", tab?, text?, entityId?, x, y }

function rerender() {
  if (initializedForContainer) {
    renderTranslateView(initializedForContainer, getState());
  }
}

function getLayerParagraphs(itemData, layer) {
  if (layer === "source" || layer === "tagged") return splitParagraphs(itemData.sourceText);
  if (layer === "ai_raw") return splitParagraphs(itemData.aiRawText);
  return splitParagraphs(itemData.finalText || itemData.aiRawText);
}

function parseStageSearch(raw) {
  const q = String(raw || "").trim();
  if (!q) return null;
  const m = q.match(/^(tag|cat|speaker|listener|para)\s*:\s*(.*)$/i);
  if (m) {
    return { type: m[1].toLowerCase(), value: m[2].trim().replace(/^["']|["']$/g, "") };
  }
  return { type: "text", value: q.replace(/^["']|["']$/g, "") };
}

function highlightPlainText(text, searchObj) {
  if (!text) return "";
  if (!searchObj || !searchObj.value) return esc(text);
  if (searchObj.type !== "text" && searchObj.type !== "tag") return esc(text);
  const needle = searchObj.value.trim();
  if (!needle) return esc(text);
  const re = new RegExp(`(${escapeRegExp(needle)})`, "gi");
  return text
    .split(re)
    .map((part, idx) => (idx % 2 === 1 ? `<mark class="search-hit">${esc(part)}</mark>` : esc(part)))
    .join("");
}

function entityMatchesSearch(ent, cat, searchObj) {
  if (!searchObj || !searchObj.value) return false;
  const v = searchObj.value.toLowerCase();
  if (searchObj.type === "tag") {
    return (
      (ent.source || "").toLowerCase().includes(v) ||
      (ent.target || "").toLowerCase().includes(v) ||
      (ent.aliases || "").toLowerCase().includes(v)
    );
  }
  if (searchObj.type === "cat") {
    return (cat?.label || "").toLowerCase().includes(v) || (cat?.id || "").toLowerCase().includes(v);
  }
  if (searchObj.type === "text") {
    return (ent.source || "").toLowerCase().includes(v) || (ent.target || "").toLowerCase().includes(v);
  }
  return false;
}

function dialogueMatchesSearch(dlg, searchObj) {
  if (!searchObj || !searchObj.value) return false;
  const v = searchObj.value.toLowerCase();
  if (searchObj.type === "speaker") return (dlg.speaker || "").toLowerCase().includes(v);
  if (searchObj.type === "listener") return (dlg.listener || "").toLowerCase().includes(v);
  if (searchObj.type === "text") {
    return (
      (dlg.quote || "").toLowerCase().includes(v) ||
      (dlg.speaker || "").toLowerCase().includes(v) ||
      (dlg.listener || "").toLowerCase().includes(v)
    );
  }
  return false;
}

function buildSearchSuggestions(state, itemData) {
  const raw = stageSearchQuery.trim();
  const cats = state.translateState.tagCategories || [];
  const entities = itemData.entities || [];
  const dialogues = itemData.dialogues || [];
  const prefixMatch = raw.match(/^(tag|cat|speaker|listener|para)\s*:\s*(.*)$/i);

  if (!prefixMatch) {
    const guide = [
      { insert: "tag:", label: "tag:...", desc: "ค้นหาตาม Tag คำเฉพาะ (เช่น tag:Eldora)" },
      { insert: "cat:", label: "cat:...", desc: "ค้นหาตามหมวด Tag (เช่น cat:ตัวละคร)" },
      { insert: "speaker:", label: "speaker:...", desc: "ค้นหาตามผู้พูดในคู่สนทนา" },
      { insert: "listener:", label: "listener:...", desc: "ค้นหาตามผู้ฟังในคู่สนทนา" },
      { insert: "para:", label: "para:N", desc: "กระโดดไปย่อหน้าที่ N (เช่น para:40)" },
      { insert: '"', label: '"..."', desc: "ค้นหาข้อความตรงตัวในเนื้อหา" },
    ];
    if (!raw) return guide;
    const low = raw.toLowerCase();
    const matchedGuide = guide.filter((g) => g.insert.startsWith(low) || g.desc.toLowerCase().includes(low));
    const quickTags = entities
      .filter((e) => e.source.toLowerCase().includes(low) || e.target.toLowerCase().includes(low))
      .slice(0, 5)
      .map((e) => ({ insert: `tag:${e.source}`, label: `tag:${e.source}`, desc: `→ ${e.target}` }));
    return [...quickTags, ...matchedGuide].slice(0, 8);
  }

  const kind = prefixMatch[1].toLowerCase();
  const val = prefixMatch[2].trim().toLowerCase();

  if (kind === "tag") {
    return entities
      .filter((e) => !val || e.source.toLowerCase().includes(val) || e.target.toLowerCase().includes(val))
      .slice(0, 8)
      .map((e) => ({ insert: `tag:${e.source}`, label: `tag:${e.source}`, desc: `→ ${e.target}` }));
  }
  if (kind === "cat") {
    return cats
      .filter((c) => !val || c.label.toLowerCase().includes(val) || c.id.toLowerCase().includes(val))
      .map((c) => ({ insert: `cat:${c.label}`, label: `cat:${c.label}`, desc: `${c.emoji} ${c.rule || "หมวด Tag"}` }));
  }
  if (kind === "speaker" || kind === "listener") {
    const names = Array.from(new Set(dialogues.map((d) => (kind === "speaker" ? d.speaker : d.listener)).filter(Boolean)));
    return names
      .filter((n) => !val || n.toLowerCase().includes(val))
      .map((n) => ({ insert: `${kind}:${n}`, label: `${kind}:${n}`, desc: kind === "speaker" ? "ผู้พูดในตอนนี้" : "ผู้ฟังในตอนนี้" }));
  }
  if (kind === "para") {
    const total = Math.max(splitParagraphs(itemData.sourceText).length, 1);
    return [
      { insert: "para:1", label: "para:1", desc: "ไปย่อหน้าแรก (¶1)" },
      ...(total > 10 ? [{ insert: `para:${Math.ceil(total / 2)}`, label: `para:${Math.ceil(total / 2)}`, desc: `ไปกลางตอน (¶${Math.ceil(total / 2)})` }] : []),
      ...(total > 1 ? [{ insert: `para:${total}`, label: `para:${total}`, desc: `ไปย่อหน้าสุดท้าย (¶${total})` }] : []),
    ];
  }
  return [];
}

function renderFloatingSearchBar(state, itemData) {
  if (!stageSearchBarVisible) return "";
  const suggestions = stageSearchOpen ? buildSearchSuggestions(state, itemData) : [];
  const hasQuery = stageSearchQuery.trim().length > 0;
  return `
    <div class="floating-search-bar stage-search-wrap" role="search" aria-label="ค้นหาข้อความและ Tag ในตอนนี้">
      <div class="stage-search-box floating">
        <span class="stage-search-icon" aria-hidden="true">🔍</span>
        <input
          id="stageSearchInput"
          type="text"
          class="stage-search-input"
          placeholder="ค้นหาข้อความ หรือ tag:... / cat:... / speaker:..."
          value="${esc(stageSearchQuery)}"
          autocomplete="off"
          aria-label="ค้นหาข้อความหรือ Tag ในตอนนี้"
        />
        ${
          hasQuery
            ? `
          <span id="stageSearchCount" class="stage-search-count">0</span>
          <button type="button" class="stage-search-nav" data-search-nav="prev" title="ผลลัพธ์ก่อนหน้า (Shift+Enter)" aria-label="ผลลัพธ์ก่อนหน้า">▲</button>
          <button type="button" class="stage-search-nav" data-search-nav="next" title="ผลลัพธ์ถัดไป (Enter)" aria-label="ผลลัพธ์ถัดไป">▼</button>
        `
            : ""
        }
        <button type="button" class="stage-search-nav" data-search-close="1" title="ปิดแถบค้นหา (Esc)" aria-label="ปิดแถบค้นหา">✕</button>
      </div>
      ${
        stageSearchOpen && suggestions.length > 0
          ? `
        <div class="stage-search-menu" role="listbox" aria-label="คำแนะนำคำสั่งค้นหา">
          ${suggestions
            .map(
              (s) => `
            <button type="button" class="stage-search-opt" data-search-pick="${esc(s.insert)}" role="option">
              <code>${esc(s.label)}</code>
              <span>${esc(s.desc)}</span>
            </button>
          `
            )
            .join("")}
        </div>
      `
          : ""
      }
    </div>
  `;
}

function findNearestMatchIndex(targets) {
  if (!targets || targets.length === 0) return 0;
  const anchorY = window.innerHeight * 0.35;
  let bestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < targets.length; i++) {
    const rect = targets[i].getBoundingClientRect();
    const midY = rect.top + rect.height * 0.5;
    const dist = Math.abs(midY - anchorY);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = i;
    }
  }
  return bestIdx;
}

function isElementInViewport(el) {
  if (!el) return false;
  const rect = el.getBoundingClientRect();
  return rect.top >= 72 && rect.bottom <= window.innerHeight - 16;
}

function syncSearchHighlightsAndJump(container, shouldScroll = false) {
  if (!container) return;
  container.querySelectorAll(".search-hit-active").forEach((el) => el.classList.remove("search-hit-active"));
  const searchObj = parseStageSearch(stageSearchQuery);
  const countEl = container.querySelector("#stageSearchCount");
  if (!searchObj || !searchObj.value || searchObj.type === "para") {
    container.querySelectorAll(".para-row.search-hit-row").forEach((el) => el.classList.remove("search-hit-row"));
  }
  if (!searchObj || !searchObj.value) {
    if (countEl) countEl.textContent = "0";
    stageSearchPendingNearest = false;
    return;
  }

  let targets = [];
  if (searchObj.type === "para") {
    const idx = Math.max(0, Number(searchObj.value) - 1);
    const row = container.querySelector(`[data-para="${idx}"]`);
    if (row) {
      row.classList.add("search-hit-row");
      targets = [row];
    }
  } else {
    targets = Array.from(container.querySelectorAll(".search-hit, .search-hit-tag, .para-row.search-hit-row"));
  }

  if (targets.length === 0) {
    if (countEl) countEl.textContent = "0";
    stageSearchPendingNearest = false;
    return;
  }

  if (stageSearchPendingNearest) {
    stageSearchMatchIdx = findNearestMatchIndex(targets);
    stageSearchPendingNearest = false;
  } else {
    stageSearchMatchIdx = ((stageSearchMatchIdx % targets.length) + targets.length) % targets.length;
  }

  targets.forEach((el, i) => el.classList.toggle("search-hit-active", i === stageSearchMatchIdx));
  if (countEl) countEl.textContent = `${stageSearchMatchIdx + 1}/${targets.length}`;
  if (shouldScroll) {
    targets[stageSearchMatchIdx].scrollIntoView({ behavior: "smooth", block: "center" });
  }
}

function createTagRenderContext(itemData, categories, compact) {
  const safeCats = categories || [];
  const catMap = Object.fromEntries(safeCats.map((c) => [c.id, c]));
  const defaultCat = safeCats[0] || { emoji: "🏷️", color: "#3b5bfd", label: "" };
  const searchObj = parseStageSearch(stageSearchQuery);
  const filteredEntities = (itemData.entities || []).filter((e) => !hiddenTagTypes.has(e.categoryId));
  const entityMatcher = buildEntityMatcher(filteredEntities);

  const showDialogues = !hiddenTagTypes.has("dialogue");
  const validDialogues = showDialogues
    ? [...(itemData.dialogues || [])]
        .filter((d) => d.quote && d.quote.trim())
        .sort((a, b) => b.quote.trim().length - a.quote.trim().length)
    : [];

  let dialogueMap = null;
  let dialogueRegex = null;
  if (validDialogues.length > 0) {
    dialogueMap = new Map();
    const patterns = [];
    for (const d of validDialogues) {
      const q = d.quote.trim();
      const key = q.toLowerCase();
      if (dialogueMap.has(key)) continue;
      dialogueMap.set(key, d);
      patterns.push(escapeRegExp(q));
    }
    if (patterns.length > 0) {
      dialogueRegex = new RegExp(`(${patterns.join("|")})`, "gi");
    }
  }

  return { compact, searchObj, catMap, defaultCat, entityMatcher, dialogueMap, dialogueRegex };
}

function buildTaggedParagraphHtml(text, tagCtx) {
  if (!text || !text.trim()) {
    return `<span class="muted-placeholder">(ว่าง)</span>`;
  }
  const { entityMatcher, catMap, defaultCat, searchObj, compact } = tagCtx;
  if (!entityMatcher) return highlightPlainText(text, searchObj);

  const parts = text.split(entityMatcher.regex);

  return parts
    .map((part) => {
      if (!part) return "";
      const match = entityMatcher.lookup(part);
      if (!match) return highlightPlainText(part, searchObj);
      const cat = catMap[match.categoryId] || defaultCat;
      const hitCls = entityMatchesSearch(match, cat, searchObj) ? " search-hit-tag" : "";
      if (compact) {
        return `<button type="button" class="entity-underline${hitCls}" data-pick-entity="${esc(match.id)}" style="--tag-color:${esc(cat.color)}" title="${esc(cat.emoji)} ${esc(part)} → ${esc(match.target)}${match.note ? ` (${esc(match.note)})` : ""}">${esc(part)}</button>`;
      }
      return `<button type="button" class="entity-pill${hitCls}" data-pick-entity="${esc(match.id)}" style="--tag-color:${esc(cat.color)}" title="คลิกเพื่อแก้ไข Tag (${esc(match.note || cat.label)})">${esc(cat.emoji)} ${esc(part)} <strong>→ ${esc(match.target)}</strong></button>`;
    })
    .join("");
}

function buildCombinedTaggedParagraphHtml(text, tagCtx) {
  if (!text || !text.trim()) {
    return `<span class="muted-placeholder">(ว่าง)</span>`;
  }
  const { dialogueRegex, dialogueMap, searchObj, compact } = tagCtx;
  if (!dialogueRegex || !dialogueMap) {
    return buildTaggedParagraphHtml(text, tagCtx);
  }

  const parts = text.split(dialogueRegex);

  return parts
    .map((part) => {
      if (!part) return "";
      const dlg = dialogueMap.get(part.toLowerCase());
      if (!dlg) {
        return buildTaggedParagraphHtml(part, tagCtx);
      }
      const isSelected = selectedDlgId === dlg.id;
      const dlgHit = dialogueMatchesSearch(dlg, searchObj) ? " search-hit-tag" : "";
      const summary = `${dlg.speaker || "?"} → ${dlg.listener || "?"} | แทนตัว: ${dlg.selfPronoun || "-"} | เรียก: ${dlg.addressTerm || "-"}`;
      const pillText = compact
        ? `💬 ${esc(dlg.speaker || "?")}→${esc(dlg.listener || "?")}`
        : `💬 ${esc(dlg.speaker || "?")} → ${esc(dlg.listener || "?")} (${esc(dlg.selfPronoun || "-")} · ${esc(dlg.addressTerm || "-")})`;
      const innerHtml = buildTaggedParagraphHtml(part, tagCtx);
      return `<span class="dlg-inline-wrap ${isSelected ? "is-selected" : ""}${dlgHit}"><button type="button" class="dlg-pill ${compact ? "compact" : ""}" data-pick-dlg="${esc(dlg.id)}" title="คลิกเพื่อแก้ไขคู่สนทนา: ${esc(summary)}">${pillText}</button><span class="dlg-quote-mark">${innerHtml}</span></span>`;
    })
    .join("");
}

function autoSizeTextareas(root) {
  if (!root || CSS.supports?.("field-sizing", "content")) return;
  root.querySelectorAll("textarea.para-textarea").forEach((ta) => {
    ta.style.height = "auto";
    ta.style.height = `${ta.scrollHeight + 2}px`;
  });
}

function renderCellContent(layer, text, tagCtx, paraIdx, editableSide) {
  if (layer === "tagged") {
    return `<div class="para-text">${buildCombinedTaggedParagraphHtml(text, tagCtx)}</div>`;
  }
  if (layer === "final" && editableSide) {
    return `<textarea class="para-textarea" data-para-edit-final="${paraIdx}" rows="1" aria-label="แก้ไขย่อหน้า ${paraIdx + 1} (ฉบับเกลาแล้ว)">${esc(text)}</textarea>`;
  }
  if (layer === "source" && editableSide) {
    return `<textarea class="para-textarea" data-para-edit-source="${paraIdx}" rows="1" aria-label="แก้ไขย่อหน้า ${paraIdx + 1} (ต้นฉบับ)">${esc(text)}</textarea>`;
  }
  return text
    ? `<div class="para-text">${highlightPlainText(text, tagCtx.searchObj)}</div>`
    : `<div class="para-text muted-placeholder">(ยังไม่มีข้อมูล — กดปุ่ม 🚀 แปลจริง ด้านบน)</div>`;
}

function getGeminiShortLabel(state) {
  if (!isGeminiReady(state)) return "🧪 Demo Mode";
  return state.gemini.model === "gemini-2.5-pro" ? "✨ Gemini 2.5 Pro" : "⚡ Gemini 2.5 Flash";
}

function renderModelPickerPopover(state) {
  const isReady = isGeminiReady(state);
  const currentModel = state.gemini?.model || "gemini-2.5-flash";
  const isFlash = currentModel === "gemini-2.5-flash";
  const isPro = currentModel === "gemini-2.5-pro";
  const isAuto = state.translateState.pipelineMode === "auto";

  return `
    <div class="model-picker-wrap">
      <button type="button" class="model-picker-trigger" data-toggle-model-menu="1" aria-expanded="${modelMenuOpen}" aria-haspopup="menu" title="เลือกโมเดล Gemini และโหมดสแกน Tag">
        <span>${esc(getGeminiShortLabel(state))}</span>
        ${isAuto ? `<span class="model-mini-badge">⚡ Auto</span>` : ""}
        <span class="model-chevron" aria-hidden="true">▾</span>
      </button>

      ${
        modelMenuOpen
          ? `
        <div class="model-picker-menu" role="menu" aria-label="ตั้งค่าโมเดล Gemini">
          <div class="model-menu-heading">โมเดล Google Gemini</div>
          <button type="button" class="model-menu-item ${isFlash ? "active" : ""}" data-pick-model="gemini-2.5-flash" role="menuitemradio" aria-checked="${isFlash}">
            <span class="model-item-main"><strong>⚡ gemini-2.5-flash</strong><small>เร็ว ประหยัด เหมาะกับงานแปลหลัก</small></span>
            <span class="model-check">${isFlash ? "✓" : ""}</span>
          </button>
          <button type="button" class="model-menu-item ${isPro ? "active" : ""}" data-pick-model="gemini-2.5-pro" role="menuitemradio" aria-checked="${isPro}">
            <span class="model-item-main"><strong>✨ gemini-2.5-pro</strong><small>สำนวนละเอียด เหมาะกับเกลาภาษา</small></span>
            <span class="model-check">${isPro ? "✓" : ""}</span>
          </button>

          <div class="model-menu-sep"></div>
          <button type="button" class="model-menu-item" data-open-gemini-modal="1" role="menuitem">
            <span class="model-item-main"><strong>🔑 ตั้งค่า API Key</strong><small>${isReady ? "🟢 เชื่อมต่อพร้อมใช้งานแล้ว" : "คลิกเพื่อใส่ Gemini API Key"}</small></span>
            <span class="model-check">→</span>
          </button>

          <div class="model-menu-sep"></div>
          <div class="model-menu-heading">โหมดตรวจ Tag</div>
          <button type="button" class="model-menu-item ${!isAuto ? "active" : ""}" data-pipeline-mode="manual" role="menuitemradio" aria-checked="${!isAuto}">
            <span class="model-item-main"><strong>Manual</strong><small>ตรวจและติด Tag เองบนเนื้อหา</small></span>
            <span class="model-check">${!isAuto ? "✓" : ""}</span>
          </button>
          <button type="button" class="model-menu-item ${isAuto ? "active" : ""}" data-pipeline-mode="auto" role="menuitemradio" aria-checked="${isAuto}">
            <span class="model-item-main"><strong>⚡ AI Auto Scan</strong><small>ให้ Gemini ช่วยสแกน Tag &amp; คู่สนทนา</small></span>
            <span class="model-check">${isAuto ? "✓" : ""}</span>
          </button>
        </div>
      `
          : ""
      }
    </div>
  `;
}

function renderSlimStepper(activeStep) {
  return `
    <nav class="dot-stepper" role="tablist" aria-label="ขั้นตอนการแปลนิยาย">
      ${SLIM_STEPS.map((s, idx) => {
        const isCurrent = activeStep === s.num;
        const isDone = activeStep > s.num;
        const lineDone = activeStep > s.num;
        return `
          <div class="dot-step-item ${isCurrent ? "current" : ""} ${isDone ? "done" : ""}">
            <button type="button" class="dot-step-btn" data-step="${s.num}" role="tab" aria-selected="${isCurrent}">
              <span class="dot-node" aria-hidden="true">${isDone ? "✓" : ""}</span>
              <span class="dot-label">${s.label}</span>
            </button>
            ${idx < SLIM_STEPS.length - 1 ? `<span class="dot-line ${lineDone ? "done" : ""}" aria-hidden="true"></span>` : ""}
          </div>
        `;
      }).join("")}
    </nav>
  `;
}

function renderUnifiedActionBar(state, itemData) {
  const ts = state.translateState;
  const activeStep = Math.min(5, ts.activeStep || 1);
  const isSplit = ts.viewLayout !== "single";
  const entCount = (itemData.entities || []).length;
  const dlgCount = (itemData.dialogues || []).length;
  const isAuto = ts.pipelineMode === "auto";
  const busy = Boolean(state.aiBusy);
  const demoNotice = !isGeminiReady(state) && activeStep >= 2 && activeStep <= 3;
  const cats = ts.tagCategories || [];
  const showWorkspaceControls = activeStep >= 2 && activeStep <= 4;

  return `
    <div class="studio-toolbar" role="region" aria-label="แถบเครื่องมือหลักหน้าแปลนิยาย">
      <div class="studio-toolbar-left">
        ${renderModelPickerPopover(state)}

        ${
          showWorkspaceControls
            ? `
          <div class="provider-switch compare-switch layout-icon-switch" role="group" aria-label="สลับโหมด 2 หน้าต่าง / 1 หน้าต่าง">
            <button type="button" class="mode-switch-btn icon-only-switch ${isSplit ? "active" : ""}" data-layout="split" aria-pressed="${isSplit}" title="โหมด 2 หน้าต่าง (คลิกซ้ำเพื่อสลับเป็น 1 หน้าต่าง)" aria-label="โหมด 2 หน้าต่าง">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="2"></rect>
                <line x1="12" y1="4" x2="12" y2="20"></line>
              </svg>
            </button>
            <button type="button" class="mode-switch-btn icon-only-switch ${!isSplit ? "active" : ""}" data-layout="single" aria-pressed="${!isSplit}" title="โหมด 1 หน้าต่าง (คลิกซ้ำเพื่อสลับเป็น 2 หน้าต่าง)" aria-label="โหมด 1 หน้าต่าง">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="4" y="4" width="16" height="16" rx="2"></rect>
              </svg>
            </button>
          </div>
        `
            : ""
        }
      </div>

      <div class="studio-toolbar-right">
        ${
          activeStep === 1
            ? `
          <label class="mini-text-btn" title="นำเข้าไฟล์ .txt หรือ .md จากเครื่อง">
            📂 Import .txt
            <input id="importTxtInput" type="file" accept=".txt,.md" hidden />
          </label>
          <button type="button" class="mini-text-btn" data-demo-epub="1">📘 Import .epub</button>
          <button type="button" class="mini-text-btn danger-text" data-clear-source="1" title="ล้างข้อความต้นฉบับทั้งหมด">🗑️ ล้างข้อความ</button>
        `
            : ""
        }
        ${
          showWorkspaceControls
            ? `
          <button type="button" class="mini-text-btn ${ts.compactTags ? "active-toggle" : ""}" data-toggle-compact="1" title="สถานะปัจจุบัน: ${ts.compactTags ? "ขีดเส้นใต้" : "ป้ายคำแปล"} (คลิกเพื่อสลับ)">
            ${ts.compactTags ? "🔖 ขีดเส้นใต้" : "🏷️ ป้ายคำแปล"}
          </button>
          <button type="button" class="mini-text-btn" data-open-tag-studio="1" title="เปิดหน้าจัดการ Tag & พจนานุกรมเต็มจอ">
            🏷️ Tag (${entCount})
          </button>
          <button type="button" class="mini-text-btn" data-open-dlg-studio="1" title="เปิดหน้าจัดการคู่สนทนา & สรรพนามเต็มจอ">
            💬 คู่สนทนา (${dlgCount})
          </button>
        `
            : ""
        }
        ${
          activeStep === 2
            ? `<button type="button" class="mini-text-btn" data-run-auto="1" ${busy ? "disabled" : ""}>${busy ? "⏳ กำลังสแกน..." : isAuto ? "⚡ AI สแกน Tag" : "🔍 สแกน Tag ด้วย AI"}</button>`
            : ""
        }
        ${
          activeStep === 3
            ? `<button type="button" class="mini-text-btn action-primary" data-run-translate="1" ${busy ? "disabled" : ""}>${busy ? "⏳ กำลังแปล..." : "🚀 เริ่มแปลตอนนี้"}</button>`
            : ""
        }
        ${
          activeStep === 4
            ? `<button type="button" class="mini-text-btn ${showPolishBar ? "active-toggle" : ""}" data-toggle-polish="1">✨ ${showPolishBar ? "ซ่อน" : "เปิด"} AI Polish Bar</button>`
            : ""
        }
      </div>
    </div>
    ${demoNotice ? `<div class="inline-toast" style="background:var(--warn-soft);border-color:transparent;">🧪 กำลังทำงานใน <strong>Demo Mode</strong> — คลิกปุ่ม <strong>Gemini · Demo Mode</strong> มุมขวาบนเพื่อใส่ API Key แปลจริงด้วย Google Gemini</div>` : ""}
  `;
}

function renderSourceInputStep(itemData) {
  const text = itemData.sourceText || "";
  const paraCount = splitParagraphs(text).length;
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const charCount = text.trim().length;

  return `
    ${toastMsg ? `<div class="inline-toast ok">${esc(toastMsg)}</div>` : ""}

    <section class="card stack-col">
      <div class="card-head-row">
        <div>
          <h3>📋 วางหรือนำเข้าต้นฉบับนิยาย</h3>
          <p class="card-sub">กด <code>Cmd+V</code> / <code>Ctrl+V</code> วางเนื้อหาทั้งตอนที่นี่ได้เลย (เว้น 1 บรรทัดว่างเพื่อแบ่งย่อหน้า <code>¶1, ¶2, ...</code>) หรือกด <strong>📂 Import .txt</strong> ด้านบน</p>
        </div>
        <div class="btn-row">
          <span class="chip ok">${paraCount} ย่อหน้า</span>
          <span class="chip">${wordCount.toLocaleString()} คำ · ${charCount.toLocaleString()} ตัวอักษร</span>
        </div>
      </div>

      <textarea id="fullSourceEditor" class="source-textarea" rows="16" placeholder="วางเนื้อหานิยายต้นฉบับภาษาอังกฤษ / ญี่ปุ่นที่นี่...">${esc(text)}</textarea>
    </section>

    <div class="step-footer">
      <span class="footer-hint">บันทึกอัตโนมัติทันทีที่วางหรือแก้ไขข้อความ</span>
      <button type="button" class="btn primary" data-step="2">ถัดไป: ขั้น 2 (Tag &amp; คู่สนทนา) →</button>
    </div>
  `;
}

function getLayerIcon(layerId) {
  const map = { source: "📄", tagged: "🏷️", dialogue: "💬", ai_raw: "🤖", final: "✍️" };
  return map[layerId] || "📄";
}

function getLayerLabel(layerId) {
  return LAYER_OPTIONS.find((o) => o.id === layerId)?.label || layerId;
}

function getSwapPair(ts) {
  const cur = ts.singleLayer || "final";
  let prev = ts.prevSingleLayer;
  if (!prev || prev === cur) {
    prev = ts.activeStep === 1
      ? (cur === "source" ? "tagged" : "source")
      : (cur === "final" ? "tagged" : "final");
  }
  return { cur, prev };
}

function renderQuickSwapFab(state) {
  const ts = state.translateState;
  if (ts.viewLayout !== "single") return "";
  const { cur, prev } = getSwapPair(ts);
  const titleText = `สลับด่วน: ${getLayerLabel(cur)} ⇄ ${getLayerLabel(prev)}`;
  return `
    <button type="button" class="quick-swap-fab" data-quick-swap-layer="1" title="${esc(titleText)}" aria-label="${esc(titleText)}">
      <span class="quick-swap-pair" aria-hidden="true">${getLayerIcon(cur)}</span>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M7 16V4m0 0L3 8m4-4l4 4"></path>
        <path d="M17 8v12m0 0l4-4m-4 4l-4-4"></path>
      </svg>
      <span class="quick-swap-pair" aria-hidden="true">${getLayerIcon(prev)}</span>
    </button>
  `;
}

function getViewportAnchorParaIdx(fallbackIdx = 0) {
  const rows = Array.from(document.querySelectorAll("[data-para]"));
  if (rows.length === 0) return fallbackIdx;

  // If current activeParaIdx is still comfortably inside the viewport, keep it
  const activeEl = document.querySelector(`[data-para="${fallbackIdx}"]`);
  if (activeEl) {
    const r = activeEl.getBoundingClientRect();
    if (r.bottom > 80 && r.top < window.innerHeight - 60) {
      return fallbackIdx;
    }
  }

  // Otherwise pick the paragraph nearest to upper reading line (140px from top)
  let bestIdx = fallbackIdx;
  let bestDist = Infinity;
  for (const el of rows) {
    const r = el.getBoundingClientRect();
    if (r.bottom <= 60 || r.top >= window.innerHeight) continue;
    const dist = Math.abs(r.top - 140);
    if (dist < bestDist) {
      bestDist = dist;
      bestIdx = Number(el.dataset.para);
    }
  }
  return bestIdx;
}

function renderTagIconToggles(cats) {
  return `
    <div class="tag-icon-toggles" role="group" aria-label="เปิด/ปิดการแสดง Tag แต่ละประเภท">
      ${cats
        .map((c) => {
          const isOn = !hiddenTagTypes.has(c.id);
          return `<button type="button" class="tag-icon-btn ${isOn ? "is-on" : "is-off"}" style="--tag-color:${esc(c.color)}" data-toggle-tag-type="${esc(c.id)}" aria-pressed="${isOn}" title="${esc(c.emoji)} ${esc(c.label)}: ${isOn ? "กำลังแสดง (คลิกเพื่อซ่อน)" : "ซ่อนอยู่ (คลิกเพื่อแสดง)"}">${esc(c.emoji)}</button>`;
        })
        .join("")}
      <button type="button" class="tag-icon-btn ${!hiddenTagTypes.has("dialogue") ? "is-on" : "is-off"}" style="--tag-color:#1a7f37" data-toggle-tag-type="dialogue" aria-pressed="${!hiddenTagTypes.has("dialogue")}" title="💬 คู่สนทนา: ${!hiddenTagTypes.has("dialogue") ? "กำลังแสดง (คลิกเพื่อซ่อน)" : "ซ่อนอยู่ (คลิกเพื่อแสดง)"}">💬</button>
    </div>
  `;
}

function renderParagraphWorkspace(state, itemData, { editableSource = false, editableFinal = false, allowLayerSwitch = false } = {}) {
  const ts = state.translateState;
  const isSplit = ts.viewLayout !== "single";
  const cats = ts.tagCategories;
  const tagCtx = createTagRenderContext(itemData, cats, ts.compactTags);

  if (isSplit) {
    const leftParas = getLayerParagraphs(itemData, ts.leftLayer);
    const rightParas = getLayerParagraphs(itemData, ts.rightLayer);
    const maxLen = Math.max(leftParas.length, rightParas.length, 1);
    const activeIdx = Math.min(ts.activeParaIdx || 0, Math.max(maxLen - 1, 0));
    const leftLabel = getLayerLabel(ts.leftLayer);
    const rightLabel = getLayerLabel(ts.rightLayer);

    const rows = Array.from({ length: maxLen }, (_, idx) => {
      const lText = leftParas[idx] || "";
      const rText = rightParas[idx] || "";
      const isAct = idx === activeIdx;
      const isLast = idx === maxLen - 1;
      return `
        <div class="para-row split-windows center-rail-grid ${isAct ? "active" : ""} ${isLast ? "is-last" : ""}" data-para="${idx}">
          <div class="para-cell pane-left">
            ${renderCellContent(ts.leftLayer, lText, tagCtx, idx, editableSource || (editableFinal && ts.leftLayer === "final"))}
          </div>
          <div class="para-center-rail">
            <span class="para-num">¶${idx + 1}</span>
          </div>
          <div class="para-cell pane-right" data-layer="${esc(ts.rightLayer)}">
            ${renderCellContent(ts.rightLayer, rText, tagCtx, idx, editableSource || (editableFinal && ts.rightLayer === "final"))}
          </div>
        </div>
      `;
    }).join("");

    return `
      <div class="para-grid-wrap split-mode">
        <div class="para-grid-head split-windows center-rail-grid">
          <div class="para-head-cell pane-head-left" data-layer="${esc(ts.leftLayer)}">
            <span class="zone-pill left-pane-pill">ฝั่งซ้าย</span>
            ${
              allowLayerSwitch
                ? `
              <select class="select select-compact head-layer-select" data-layer-pick="leftLayer" aria-label="เลือกชั้นข้อมูลฝั่งซ้าย">
                ${LAYER_OPTIONS.map((o) => `<option value="${o.id}" ${ts.leftLayer === o.id ? "selected" : ""}>${o.label}</option>`).join("")}
              </select>
            `
                : `<span>${leftLabel}</span>`
            }
            ${ts.leftLayer === "tagged" ? renderTagIconToggles(cats) : ""}
          </div>
          <div class="para-center-head">
            ${
              allowLayerSwitch
                ? `<button type="button" class="mini-text-btn center-swap-btn" data-swap-layers="1" title="สลับชั้นข้อมูลฝั่งซ้าย–ขวา" aria-label="สลับฝั่งซ้ายขวา">⇄</button>`
                : `<span>#</span>`
            }
          </div>
          <div class="para-head-cell pane-head-right" data-layer="${esc(ts.rightLayer)}">
            <span class="zone-pill right-pane-pill">ฝั่งขวา</span>
            ${
              allowLayerSwitch
                ? `
              <select class="select select-compact head-layer-select" data-layer-pick="rightLayer" aria-label="เลือกชั้นข้อมูลฝั่งขวา">
                ${LAYER_OPTIONS.map((o) => `<option value="${o.id}" ${ts.rightLayer === o.id ? "selected" : ""}>${o.label}</option>`).join("")}
              </select>
            `
                : `<span>${rightLabel}</span>`
            }
            ${ts.rightLayer === "tagged" ? renderTagIconToggles(cats) : ""}
          </div>
        </div>
        <div class="para-grid-body">${rows}</div>
      </div>
    `;
  }

  // Single-pane anchored mode
  const singleParas = getLayerParagraphs(itemData, ts.singleLayer);
  const count = Math.max(singleParas.length, 1);
  const activeIdx = Math.min(ts.activeParaIdx || 0, Math.max(count - 1, 0));
  const { cur, prev } = getSwapPair(ts);
  const swapHint = `สลับย่อหน้านี้: ${getLayerLabel(cur)} ⇄ ${getLayerLabel(prev)}`;
  const rows = Array.from({ length: count }, (_, idx) => {
    const text = singleParas[idx] || "";
    const isAct = idx === activeIdx;
    return `
      <div class="para-row single ${isAct ? "active" : ""}" data-para="${idx}">
        <div class="para-num-col">
          <div class="para-num">¶${idx + 1}</div>
          ${allowLayerSwitch ? `<button type="button" class="para-swap-inline" data-para-swap="${idx}" title="${esc(swapHint)}" aria-label="${esc(swapHint)}">⇄</button>` : ""}
        </div>
        <div class="para-cell">
          ${renderCellContent(ts.singleLayer, text, tagCtx, idx, editableSource || (editableFinal && ts.singleLayer === "final"))}
        </div>
      </div>
    `;
  }).join("");

  return `
    <div class="para-grid-wrap">
      <div class="para-grid-head single">
        <div class="para-num-head">#</div>
        <div class="para-head-cell">
          ${
            allowLayerSwitch
              ? `
            <span class="zone-pill content-zone">📖 เนื้อหา</span>
            <div class="provider-switch head-layer-tabs" role="tablist" aria-label="สลับชั้นข้อมูลในตำแหน่งย่อหน้าเดิม">
              ${LAYER_OPTIONS.map((o) => `<button type="button" class="mode-switch-btn ${ts.singleLayer === o.id ? "active" : ""}" data-single-layer="${o.id}" role="tab" aria-selected="${ts.singleLayer === o.id}">${o.label}</button>`).join("")}
            </div>
            <span class="head-swap-hint">ล็อก ¶${Math.min(activeIdx + 1, count)}</span>
          `
              : `<span>${getLayerLabel(ts.singleLayer)}</span>`
          }
          ${ts.singleLayer === "tagged" ? renderTagIconToggles(cats) : ""}
        </div>
      </div>
      <div class="para-grid-body">${rows}</div>
    </div>
  `;
}

function renderPolishPanel(state, itemData) {
  const paras = splitParagraphs(itemData.finalText || itemData.aiRawText);
  const activeIdx = Math.min(state.translateState.activeParaIdx || 0, Math.max(paras.length - 1, 0));
  const canUndo = (itemData.history || []).length > 0;
  const canRedo = (itemData.redoStack || []).length > 0;

  return `
    <div class="card polish-bar">
      <div class="card-head-row">
        <div>
          <h3>✨ AI Polish Bar — จูนสไตล์ย่อหน้า <code>¶${activeIdx + 1}</code></h3>
          <p class="card-sub">คลิกเลือกย่อหน้าด้านล่าง แล้วปรับสไลเดอร์หรือพิมพ์คำสั่งเพื่อเกลาสำนวน (กด Undo/Redo ย้อนได้)</p>
        </div>
        <div class="btn-row">
          <button type="button" class="btn" data-undo-final="1" ${canUndo ? "" : "disabled"}>↩ Undo (${(itemData.history || []).length})</button>
          <button type="button" class="btn" data-redo-final="1" ${canRedo ? "" : "disabled"}>↪ Redo (${(itemData.redoStack || []).length})</button>
          <button type="button" class="mini-text-btn" data-toggle-polish="1" aria-label="ปิดแผงจูนสไตล์">✕</button>
        </div>
      </div>

      <div class="polish-sliders">
        <label class="slider-field">
          <span>กระชับ <strong>(${polishTight}%)</strong> ละเอียด</span>
          <input id="polishTightRange" type="range" min="0" max="100" value="${polishTight}" />
        </label>
        <label class="slider-field">
          <span>ละมุน <strong>(${polishMood}%)</strong> ดิบ/ดุดัน</span>
          <input id="polishMoodRange" type="range" min="0" max="100" value="${polishMood}" />
        </label>
      </div>

      <div class="btn-row">
        <button type="button" class="mini-text-btn" data-polish-preset="สละสลวยขึ้นอีกนิด">🌸 สละสลวยขึ้นอีกนิด</button>
        <button type="button" class="mini-text-btn" data-polish-preset="กระชับตัดคำซ้ำ">✂️ กระชับตัดคำซ้ำ</button>
        <button type="button" class="mini-text-btn" data-polish-preset="บทพูดกวน/มีชีวิตชีวาขึ้น">💬 บทพูดมีชีวิตชีวา</button>
        <button type="button" class="mini-text-btn" data-polish-preset="เข้มข้นกดดันขึ้น">🔥 เข้มข้นกดดัน</button>
      </div>

      <div class="form-row-polish">
        <input id="polishCustomInput" type="text" class="input" placeholder="สั่งปรับเพิ่มอิสระ เช่น ใช้สไตล์ A แต่เพิ่มจังหวะอารมณ์ตอนท้าย..." value="${esc(polishCustom)}" />
        <button type="button" class="btn primary" data-run-polish="1">✨ สั่ง AI ปรับย่อหน้า ¶${activeIdx + 1}</button>
      </div>

      ${
        polishPending
          ? `
        <div class="diff-preview">
          <div class="diff-col before">
            <strong>ก่อนแก้ (¶${polishPending.paraIdx + 1})</strong>
            <p>${esc(polishPending.before)}</p>
          </div>
          <div class="diff-col after">
            <strong>หลัง AI ปรับให้ (${esc(polishPending.promptLabel)})</strong>
            <p>${esc(polishPending.after)}</p>
          </div>
        </div>
        <div class="btn-row end">
          <button type="button" class="btn ghost" data-cancel-polish="1">ยกเลิก</button>
          <button type="button" class="btn primary" data-accept-polish="1">✓ ใช้ฉบับนี้กับย่อหน้า ¶${polishPending.paraIdx + 1}</button>
        </div>
      `
          : ""
      }
    </div>
  `;
}

function renderExportStep(state, itemId, itemData) {
  const sourceFinal = itemData.finalText || itemData.aiRawText || "";
  const origCount = splitParagraphs(sourceFinal).length;
  const entCount = (itemData.entities || []).length;
  const dlgCount = (itemData.dialogues || []).length;
  const charCount = sourceFinal.trim().length;
  const formatted = formatNovelForExport(sourceFinal, {
    preset: exportPreset,
    splitDialogue: exportSplitDialogue,
    splitAfterDialogue: exportSplitAfterDialogue,
    skipShortQuotes: exportSkipShortQuotes,
  });

  const searchObj = parseStageSearch(stageSearchQuery);
  const previewHtml =
    formatted.blocks.length === 0
      ? `<p class="muted-placeholder">(ยังไม่มีคำแปล — กดแปลที่ขั้นตอน 3 ก่อนครับ)</p>`
      : formatted.blocks
          .map((b) => {
            const isDlg = /^["“「『]/.test(b);
            return `<p class="novel-p ${isDlg ? "is-dialogue" : ""}">${highlightPlainText(b, searchObj)}</p>`;
          })
          .join("");

  return `
    ${toastMsg ? `<div class="inline-toast ok">${esc(toastMsg)}</div>` : ""}

    <div class="export-studio-grid">
      <div class="stack-col">
        <section class="card stack-col">
          <h3>✨ จัดหน้าอัตโนมัติสไตล์เว็บนิยาย (Smart Formatter)</h3>
          <p class="card-sub">จัดรูปแบบบทพูด–บทพรรณนาเฉพาะตอนส่งออก โดยไม่กระทบการล็อกย่อหน้าในขั้นตอนแปล</p>

          <div class="field-compact">
            <label for="exportPresetSelect">รูปแบบการจัดหน้า (Preset)</label>
            <select id="exportPresetSelect" class="select">
              <option value="web_novel" ${exportPreset === "web_novel" ? "selected" : ""}>📱 สไตล์เว็บนิยายไทย (ReadAWrite / Dek-D · เว้นบรรทัด)</option>
              <option value="book" ${exportPreset === "book" ? "selected" : ""}>📖 สไตล์หนังสือ / อ่านมือถือ (ย่อหน้าเข้า 2 ตัวอักษร)</option>
              <option value="original" ${exportPreset === "original" ? "selected" : ""}>📄 ตามย่อหน้าต้นฉบับเดิม (ไม่แตกบรรทัด)</option>
            </select>
          </div>

          ${
            exportPreset !== "original"
              ? `
            <label class="checkbox-row" style="margin-bottom:0;">
              <input id="expSplitDlg" type="checkbox" ${exportSplitDialogue ? "checked" : ""} />
              <span>แยกบทพูด (<code>"..."</code> / <code>「...」</code>) ขึ้นบรรทัดใหม่อัตโนมัติ</span>
            </label>
            <label class="checkbox-row" style="margin-bottom:0;">
              <input id="expSplitAfter" type="checkbox" ${exportSplitAfterDialogue ? "checked" : ""} />
              <span>แยกบทบรรยายต่อท้ายบทพูด (เช่น <em>"..." เธอถาม</em>) ขึ้นบรรทัดใหม่ด้วย</span>
            </label>
            <label class="checkbox-row" style="margin-bottom:0;">
              <input id="expSkipShort" type="checkbox" ${exportSkipShortQuotes ? "checked" : ""} />
              <span>กันพลาดคำสั้นในเครื่องหมายคำพูด (ข้ามคำสั้นกว่า 10 ตัวอักษร)</span>
            </label>
          `
              : ""
          }

          <div class="btn-row" style="padding-top:6px;">
            <button type="button" class="btn primary" data-copy-formatted="1">📋 คัดลอกพร้อมลงเว็บ</button>
            <button type="button" class="btn" data-export-html="1">📱 โหลด .HTML</button>
            <button type="button" class="btn" data-export-md="1">📄 โหลด .MD</button>
          </div>
        </section>

        <section class="card stack-col">
          <h3>📊 สรุปข้อมูลตอนนี้ &amp; ส่งออก Glossary</h3>
          <p class="card-sub">ตรวจสอบความครบถ้วนก่อนนำไปลงเว็บ หรือสำรองตารางคำเฉพาะไปใช้ในตอนถัดไป</p>
          <div class="btn-row" style="flex-wrap:wrap;gap:8px;">
            <span class="chip ok">📄 ${origCount} ย่อหน้า</span>
            <span class="chip ok">✍️ ${charCount.toLocaleString()} ตัวอักษร</span>
            <span class="chip accent">🏷️ ${entCount} คำเฉพาะ</span>
            <span class="chip accent">💬 ${dlgCount} คู่สนทนา</span>
          </div>
          ${itemData.regexReport ? `<div class="inline-toast ok" style="margin:0;">${esc(itemData.regexReport)}</div>` : ""}
          <button type="button" class="btn" data-export-glossary-json="1">📥 ดาวน์โหลด Glossary (.JSON)</button>
        </section>
      </div>

      <section class="novel-preview-wrap">
        <div class="novel-preview-head">
          <strong>👁️ ตัวอย่างหน้าอ่านเว็บนิยาย (Live Preview)</strong>
          <span class="chip ok">${origCount} ย่อหน้าเดิม → ${formatted.blocks.length} บล็อกอ่าน</span>
        </div>
        <div class="novel-preview-paper preset-${esc(exportPreset)}">
          ${previewHtml}
        </div>
      </section>
    </div>

    <div class="step-footer">
      <button type="button" class="btn" data-step="4">← ย้อนกลับ: ตรวจทาน &amp; เทียบ</button>
      <button type="button" class="btn" data-step="1">↺ กลับไปขั้น 1 (วางต้นฉบับ)</button>
    </div>
  `;
}

function renderTagStudioPage(state, itemId, itemData) {
  const cats = state.translateState.tagCategories;
  const catMap = Object.fromEntries(cats.map((c) => [c.id, c]));
  const allEntities = itemData.entities || [];
  const editing = allEntities.find((e) => e.id === editingEntityId) || null;
  const editingCat = cats.find((c) => c.id === editingCatId) || null;

  const q = tagStudioSearch.trim().toLowerCase();
  const filtered = allEntities.filter((e) => {
    if (tagStudioCatFilter !== "all" && e.categoryId !== tagStudioCatFilter) return false;
    if (!q) return true;
    return (
      (e.source || "").toLowerCase().includes(q) ||
      (e.target || "").toLowerCase().includes(q) ||
      (e.aliases || "").toLowerCase().includes(q) ||
      (e.note || "").toLowerCase().includes(q)
    );
  });

  const catManagerRows = cats
    .map((c) => {
      const usedCount = allEntities.filter((e) => e.categoryId === c.id).length;
      return `
        <div class="cat-manager-row" style="--tag-color:${esc(c.color)}">
          <div class="cat-manager-info">
            <strong>${esc(c.emoji)} ${esc(c.label)} <span class="cat-used-count">(${usedCount} คำ)</span></strong>
            <small>กฎ: ${esc(c.rule || "แปลตามบริบท")}</small>
          </div>
          <div class="entity-row-actions">
            <button type="button" class="mini-text-btn" data-edit-cat="${esc(c.id)}">แก้</button>
            <button type="button" class="mini-text-btn danger-text" data-del-cat="${esc(c.id)}" ${cats.length <= 1 ? "disabled title='ต้องเหลืออย่างน้อย 1 หมวด'" : "title='ลบหมวดนี้'"}>✕</button>
          </div>
        </div>
      `;
    })
    .join("");

  const tableRows =
    filtered.length === 0
      ? `<div class="chapter-empty" style="padding:20px;">ไม่พบคำเฉพาะที่ตรงกับเงื่อนไข</div>`
      : filtered
          .map((e) => {
            const cat = catMap[e.categoryId] || cats[0];
            const scopeLabel = e.scope === "group" ? "🌐 ทั้งกลุ่ม" : "📄 เฉพาะตอนนี้";
            return `
              <div class="studio-entity-row ${editingEntityId === e.id ? "is-editing" : ""}" style="--tag-color:${esc(cat.color)}">
                <div class="studio-col-term">
                  <strong>${esc(e.source)}</strong>
                  ${e.aliases ? `<small>ชื่อเรียกอื่น: ${esc(e.aliases)}</small>` : ""}
                </div>
                <div class="studio-col-target">
                  <span class="studio-arrow" aria-hidden="true">→</span>
                  <strong>${esc(e.target)}</strong>
                  ${e.note ? `<small>${esc(e.note)}</small>` : ""}
                </div>
                <div class="studio-col-meta">
                  <span class="studio-cat-chip" style="--tag-color:${esc(cat.color)}">${esc(cat.emoji)} ${esc(cat.label)}</span>
                  <span class="chip">${scopeLabel}</span>
                  ${e.caseSensitive ? `<span class="chip warn">Aa แยกพิมพ์ใหญ่-เล็ก</span>` : ""}
                </div>
                <div class="entity-row-actions">
                  <button type="button" class="mini-text-btn" data-edit-entity="${esc(e.id)}">แก้</button>
                  <button type="button" class="mini-text-btn" data-global-rename="${esc(e.id)}" title="อัปเดตคำแปลไทยนี้ให้ตรงกันทุกตอนในกลุ่ม">🔁 ทั้งกลุ่ม</button>
                  <button type="button" class="mini-text-btn danger-text" data-del-entity="${esc(e.id)}" title="ลบ Tag นี้">✕</button>
                </div>
              </div>
            `;
          })
          .join("");

  const tagTrashCount = (state.trash || []).filter((e) => e.kind === "entity" || e.kind === "tag_category").length;

  return `
    ${renderToastBanner(state)}

    <div class="tag-studio-bar">
      <div class="btn-row">
        <button type="button" class="btn primary" data-close-tag-studio="1">← กลับหน้าแปลนิยาย</button>
        <span class="footer-hint">ตั้งค่า Tag, Aliases, ขอบเขตทั้งเรื่อง และหมวดคำเฉพาะได้เต็มจอโดยไม่เบียดหน้าอ่าน</span>
      </div>
      <div class="btn-row">
        <button type="button" class="btn" data-open-trash="tag">🗑️ ถังขยะ (${tagTrashCount})</button>
        <label class="btn" title="นำเข้าพจนานุกรมจากไฟล์ .json">
          📥 Import .json
          <input id="importGlossaryInput" type="file" accept=".json" hidden />
        </label>
        <button type="button" class="btn" data-export-glossary="1">📤 Export .json</button>
      </div>
    </div>

    <div class="tag-studio-top">
      <section class="card stack-col">
        <h3>${editing ? `✏️ แก้ไข Tag: ${esc(editing.source)}` : "🏷️ + เพิ่ม Tag คำเฉพาะใหม่"}</h3>
        <form id="entityForm" class="stack-col">
          <div class="form-row-2">
            <div class="field-compact">
              <label for="entSource">คำต้นฉบับ *</label>
              <input id="entSource" type="text" class="input" placeholder="เช่น Eldora หรือ Arthur" value="${editing ? esc(editing.source) : ""}" required />
            </div>
            <div class="field-compact">
              <label for="entTarget">คำแปลไทยบังคับ *</label>
              <input id="entTarget" type="text" class="input" placeholder="เช่น เอลโดร่า หรือ อาร์เธอร์" value="${editing ? esc(editing.target) : ""}" required />
            </div>
          </div>

          <div class="form-row-2">
            <div class="field-compact">
              <label for="entCat">หมวด Tag</label>
              <select id="entCat" class="select">
                ${cats.map((c) => `<option value="${esc(c.id)}" ${editing?.categoryId === c.id ? "selected" : ""}>${esc(c.emoji)} ${esc(c.label)}</option>`).join("")}
              </select>
            </div>
            <div class="field-compact">
              <label for="entScope">ขอบเขตการใช้งาน</label>
              <select id="entScope" class="select">
                <option value="chapter" ${editing?.scope !== "group" ? "selected" : ""}>📄 เฉพาะตอนนี้</option>
                <option value="group" ${editing?.scope === "group" ? "selected" : ""}>🌐 ใช้ทั้งกลุ่ม (อัปเดตทุกตอน)</option>
              </select>
            </div>
          </div>

          <div class="form-row-2">
            <div class="field-compact">
              <label for="entAliases">ชื่อเรียกอื่น / Aliases (คั่นด้วย ,)</label>
              <input id="entAliases" type="text" class="input" placeholder="เช่น Artie, Lord Arthur" value="${editing ? esc(editing.aliases || "") : ""}" />
            </div>
            <div class="field-compact">
              <label for="entNote">หมายเหตุ / สรรพนาม</label>
              <input id="entNote" type="text" class="input" placeholder="เช่น พี่ชาย | แทนตัวว่า ผม/พี่" value="${editing ? esc(editing.note || "") : ""}" />
            </div>
          </div>

          <label class="checkbox-row" style="margin-bottom:0;">
            <input id="entCaseSensitive" type="checkbox" ${editing?.caseSensitive ? "checked" : ""} />
            <span>แยกตัวพิมพ์ใหญ่-เล็ก (<strong>Case-sensitive</strong>) — ป้องกันคำสั้นๆ ชนคำทั่วไป</span>
          </label>

          <div class="btn-row end">
            ${editing ? `<button type="button" class="btn ghost" data-cancel-edit-ent="1">ยกเลิก</button>` : ""}
            <button type="submit" class="btn primary">${editing ? "✓ บันทึกการแก้ไข" : "+ เพิ่ม Tag"}</button>
          </div>
        </form>
      </section>

      <section class="card stack-col">
        <h3>⚙️ หมวด Tag &amp; กฎการแปล (${cats.length})</h3>
        <div class="cat-manager-list">${catManagerRows}</div>
        <form id="customCatForm" class="cat-edit-form">
          <div class="field-label">${editingCat ? `กำลังแก้หมวด: ${esc(editingCat.emoji)} ${esc(editingCat.label)}` : "+ สร้างหมวด Tag ใหม่"}</div>
          <div class="form-row-3">
            <div class="field-compact">
              <label for="newCatEmoji">ไอคอน</label>
              <input id="newCatEmoji" type="text" class="input" value="${editingCat ? esc(editingCat.emoji) : "🧙"}" maxlength="4" />
            </div>
            <div class="field-compact">
              <label for="newCatLabel">ชื่อหมวด Tag</label>
              <input id="newCatLabel" type="text" class="input" placeholder="เช่น เผ่าพันธุ์ / ฉายา" value="${editingCat ? esc(editingCat.label) : ""}" required />
            </div>
            <div class="field-compact">
              <label for="newCatColor">สีป้าย</label>
              <input id="newCatColor" type="color" class="color-input" value="${editingCat ? esc(editingCat.color) : "#7c3aed"}" />
            </div>
          </div>
          <div class="emoji-picker-row" role="group" aria-label="เลือกไอคอนหมวด Tag">
            ${ICON_PRESETS.map((ic) => `<button type="button" class="emoji-pick-btn" data-pick-cat-emoji="${ic}" title="เลือกไอคอน ${ic}">${ic}</button>`).join("")}
          </div>
          <div class="field-compact">
            <label for="newCatRule">กฎการแปลประจำหมวด</label>
            <input id="newCatRule" type="text" class="input" placeholder="เช่น แปลเป็นไทยทั้งหมด ห้ามทับศัพท์" value="${editingCat ? esc(editingCat.rule || "") : ""}" />
          </div>
          <div class="btn-row end">
            ${editingCat ? `<button type="button" class="btn ghost" data-cancel-edit-cat="1">ยกเลิก</button>` : ""}
            <button type="submit" class="btn primary">${editingCat ? "บันทึกหมวด" : "+ เพิ่มหมวด"}</button>
          </div>
        </form>
      </section>
    </div>

    <section class="card stack-col" style="margin-top:16px;">
      <div class="card-head-row">
        <div>
          <h3>📚 พจนานุกรมคำเฉพาะของตอนนี้ (${filtered.length} / ${allEntities.length} คำ)</h3>
          <p class="card-sub">กด "แก้" เพื่อปรับ Aliases / ขอบเขต หรือกด "🔁 ทั้งกลุ่ม" เพื่อบังคับใช้คำแปลเดียวกันทั้งเรื่อง</p>
        </div>
        <input id="tagStudioSearchInput" type="search" class="input" style="max-width:280px;" placeholder="ค้นหาคำต้นฉบับ / คำไทย / Aliases..." value="${esc(tagStudioSearch)}" />
      </div>

      <div class="btn-row">
        <button type="button" class="trash-filter-btn ${tagStudioCatFilter === "all" ? "active" : ""}" data-filter-cat="all">ทั้งหมด (${allEntities.length})</button>
        ${cats
          .map((c) => {
            const cnt = allEntities.filter((e) => e.categoryId === c.id).length;
            return `<button type="button" class="trash-filter-btn ${tagStudioCatFilter === c.id ? "active" : ""}" data-filter-cat="${esc(c.id)}">${esc(c.emoji)} ${esc(c.label)} (${cnt})</button>`;
          })
          .join("")}
      </div>

      <div class="studio-entity-table">${tableRows}</div>
    </section>
  `;
}

function renderStepWorkspace(state, itemId, itemData) {
  const activeStep = Math.min(5, state.translateState.activeStep || 1);
  if (activeStep === 1) {
    return renderSourceInputStep(itemData);
  }
  if (activeStep === 5) {
    return renderExportStep(state, itemId, itemData);
  }

  const nextStepMeta = SLIM_STEPS.find((s) => s.num === activeStep + 1);
  const prevStepMeta = SLIM_STEPS.find((s) => s.num === activeStep - 1);

  return `
    ${renderToastBanner(state)}
    ${state.translateState.autoCheckLog ? `<div class="inline-toast ok">${esc(state.translateState.autoCheckLog)}</div>` : ""}

    ${
      activeStep === 3 && itemData.regexReport
        ? `<div class="inline-toast" style="background:var(--surface);">${esc(itemData.regexReport)}</div>`
        : ""
    }

    ${activeStep === 4 && showPolishBar ? renderPolishPanel(state, itemData) : ""}

    <div class="stack-col">
      ${renderParagraphWorkspace(state, itemData, { editableSource: true, editableFinal: true, allowLayerSwitch: activeStep === 4 })}
    </div>

    <div class="step-footer">
      <div>
        ${prevStepMeta ? `<button type="button" class="btn" data-step="${prevStepMeta.num}">← ขั้น ${prevStepMeta.num}: ${prevStepMeta.label}</button>` : ""}
      </div>
      <div class="btn-row">
        ${activeStep === 3 ? `<button type="button" class="btn" data-run-translate="1">🚀 รันแปลซ้ำ</button>` : ""}
        ${nextStepMeta ? `<button type="button" class="btn primary" data-step="${nextStepMeta.num}">ถัดไป: ขั้น ${nextStepMeta.num} (${nextStepMeta.label}) →</button>` : ""}
      </div>
    </div>
  `;
}

function findDialogueParaIdx(sourceText, quote) {
  const q = (quote || "").trim().toLowerCase();
  if (!q) return -1;
  const paras = splitParagraphs(sourceText);
  return paras.findIndex((p) => p.toLowerCase().includes(q));
}

function renderDialogueStudioPage(state, itemData) {
  const list = itemData.dialogues || [];
  const cardsHtml =
    list.length === 0
      ? `<div class="card"><div class="chapter-empty" style="padding:20px;">ยังไม่มีบทพูดในตอนนี้ กด <strong>+ เพิ่มบทพูดใหม่</strong> ด้านบน หรือลากคลุมประโยคคำพูดในหน้าแปลนิยายครับ</div></div>`
      : `<div class="dialogue-studio-grid">${list
          .map((d, idx) => {
            const isSelected = selectedDlgId === d.id;
            const paraIdx = findDialogueParaIdx(itemData.sourceText, d.quote);
            return `
              <article class="card dialogue-card ${isSelected ? "is-selected" : ""}" data-dlg-id="${esc(d.id)}">
                <div class="dlg-live-summary">
                  <span class="dlg-idx">#${idx + 1}</span>
                  <span><strong>${esc(d.speaker || "?")}</strong> → <strong>${esc(d.listener || "?")}</strong> · แทนตัว <code>${esc(d.selfPronoun || "-")}</code> · เรียก <code>${esc(d.addressTerm || "-")}</code>${d.particle && d.particle !== "ไม่ใส่" ? ` · ลงท้าย <code>${esc(d.particle)}</code>` : ""}</span>
                </div>

                <div class="dialogue-head">
                  <div class="btn-row">
                    <span class="chip ok">💬 ${esc(d.relation || "คู่สนทนา")}</span>
                  </div>
                  <div class="btn-row">
                    ${
                      paraIdx >= 0
                        ? `<button type="button" class="mini-text-btn" data-jump-dlg="${esc(d.id)}" data-jump-para="${paraIdx}" title="กลับไปที่ย่อหน้า ¶${paraIdx + 1} ซึ่งมีบทพูดนี้อยู่">📍 ไปที่ ¶${paraIdx + 1}</button>`
                        : ""
                    }
                    <button type="button" class="mini-text-btn danger-text" data-del-dlg="${esc(d.id)}" title="ลบบทพูดนี้">🗑️ ลบ</button>
                  </div>
                </div>

                <textarea class="dialogue-quote" data-dlg-field="quote" data-dlg-id="${esc(d.id)}" rows="2" aria-label="ประโยคบทพูด">${esc(d.quote)}</textarea>

                <div class="dlg-grid-wide">
                  <div class="field-compact"><label>ผู้พูด</label><input type="text" class="input" data-dlg-field="speaker" data-dlg-id="${esc(d.id)}" value="${esc(d.speaker)}" /></div>
                  <div class="field-compact"><label>ผู้ฟัง</label><input type="text" class="input" data-dlg-field="listener" data-dlg-id="${esc(d.id)}" value="${esc(d.listener)}" /></div>
                  <div class="field-compact"><label>ความสัมพันธ์ (Preset)</label><select class="select" data-dlg-preset="${esc(d.id)}">${RELATION_PRESETS.map((p) => `<option value="${esc(p.label)}" ${d.relation === p.label ? "selected" : ""}>${esc(p.label)}</option>`).join("")}</select></div>
                  <div class="field-compact"><label>คำแทนตัว</label><input type="text" class="input" data-dlg-field="selfPronoun" data-dlg-id="${esc(d.id)}" value="${esc(d.selfPronoun)}" /></div>
                  <div class="field-compact"><label>คำเรียกอีกฝ่าย</label><input type="text" class="input" data-dlg-field="addressTerm" data-dlg-id="${esc(d.id)}" value="${esc(d.addressTerm)}" /></div>
                  <div class="field-compact"><label>หางเสียง</label><input type="text" class="input" data-dlg-field="particle" data-dlg-id="${esc(d.id)}" value="${esc(d.particle)}" /></div>
                </div>
              </article>
            `;
          })
          .join("")}</div>`;

  const dlgTrashCount = (state.trash || []).filter((e) => e.kind === "dialogue").length;

  return `
    ${renderToastBanner(state)}

    <div class="tag-studio-bar">
      <div class="btn-row">
        <button type="button" class="btn primary" data-close-dlg-studio="1">← กลับหน้าแปลนิยาย</button>
        <span class="chip accent">บทสนทนาทั้งหมด (${list.length})</span>
      </div>
      <div class="btn-row">
        <button type="button" class="btn" data-open-trash="dialogue">🗑️ ถังขยะ (${dlgTrashCount})</button>
        <button type="button" class="btn primary" data-add-dlg="1">+ เพิ่มบทพูดใหม่</button>
      </div>
    </div>

    ${cardsHtml}
  `;
}

function closeQuickPopover() {
  popoverState = null;
  if (popoverEl) popoverEl.hidden = true;
}

export function closeTranslateFloatingUI() {
  closeQuickPopover();
  modelMenuOpen = false;
  stageSearchOpen = false;
}

function ensureQuickPopover() {
  if (popoverEl) return popoverEl;
  popoverEl = document.createElement("div");
  popoverEl.id = "quickTagPopover";
  popoverEl.className = "quick-tag-popover";
  popoverEl.hidden = true;
  document.body.appendChild(popoverEl);

  popoverEl.addEventListener("mousedown", (event) => {
    if (popoverState?.mode === "mini_select") {
      event.preventDefault();
    }
  });

  popoverEl.addEventListener("click", (event) => {
    const ctx = latestContext;
    if (!ctx || !ctx.itemId || !popoverState) return;

    if (event.target.closest("[data-pop-close]")) {
      closeQuickPopover();
      return;
    }

    const expandBtn = event.target.closest("[data-pop-expand]");
    if (expandBtn && popoverState.mode === "mini_select") {
      popoverState = {
        ...popoverState,
        mode: "select",
        tab: expandBtn.dataset.popExpand,
      };
      renderQuickPopover();
      return;
    }

    if (event.target.closest("[data-pop-copy]") && popoverState.text) {
      const toCopy = popoverState.text;
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(toCopy).catch(() => {});
      }
      closeQuickPopover();
      return;
    }

    const tabBtn = event.target.closest("[data-pop-tab]");
    if (tabBtn && popoverState.mode === "select") {
      popoverState.tab = tabBtn.dataset.popTab;
      renderQuickPopover();
      return;
    }

    const quickCatBtn = event.target.closest("[data-pop-set-cat]");
    if (quickCatBtn && popoverState.mode === "edit_entity") {
      const ent = (ctx.itemData.entities || []).find((e) => e.id === popoverState.entityId);
      if (!ent) return;
      const catId = quickCatBtn.dataset.popSetCat;
      toastMsg = `✅ เปลี่ยนหมวด "${ent.source}" เรียบร้อยแล้ว`;
      upsertEntityTag(ctx.itemId, { ...ent, categoryId: catId });
      renderQuickPopover();
      return;
    }

    if (event.target.closest("[data-pop-del-entity]") && popoverState.mode === "edit_entity") {
      const ent = (ctx.itemData.entities || []).find((e) => e.id === popoverState.entityId);
      const idToDel = popoverState.entityId;
      closeQuickPopover();
      const trashId = deleteEntityTag(ctx.itemId, idToDel);
      if (trashId) {
        lastDeletedTrashId = trashId;
        toastMsg = `🗑️ ย้าย Tag "${ent?.source || ""}" ลงถังขยะแล้ว (เก็บไว้ 60 วัน)`;
        rerender();
      }
      return;
    }

    if (event.target.closest("[data-pop-open-studio]")) {
      if (popoverState.mode === "edit_entity") {
        editingEntityId = popoverState.entityId;
      }
      closeQuickPopover();
      updateTranslateUI({ showTagStudio: true, showDialogueStudio: false });
      return;
    }

    if (event.target.closest("[data-pop-open-dlg-studio]") && popoverState.mode === "edit_dlg") {
      selectedDlgId = popoverState.dlgId;
      closeQuickPopover();
      updateTranslateUI({ showDialogueStudio: true, showTagStudio: false });
      requestAnimationFrame(() => {
        const card = initializedForContainer?.querySelector(`.dialogue-card[data-dlg-id="${CSS.escape(selectedDlgId)}"]`);
        if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      return;
    }

    if (event.target.closest("[data-pop-del-dlg]") && popoverState.mode === "edit_dlg") {
      const dlg = (ctx.itemData.dialogues || []).find((d) => d.id === popoverState.dlgId);
      const idToDel = popoverState.dlgId;
      if (selectedDlgId === idToDel) selectedDlgId = "";
      closeQuickPopover();
      const trashId = deleteDialogueCard(ctx.itemId, idToDel);
      if (trashId) {
        lastDeletedTrashId = trashId;
        toastMsg = `🗑️ ย้ายคู่สนทนา "${dlg?.speaker || "?"} → ${dlg?.listener || "?"}" ลงถังขยะแล้ว (เก็บไว้ 60 วัน)`;
        rerender();
      }
    }
  });

  popoverEl.addEventListener("change", (event) => {
    const ctx = latestContext;
    if (!ctx || !ctx.itemId || !popoverState) return;
    if (event.target.id === "popEditDlgPreset" && popoverState.mode === "edit_dlg") {
      const preset = RELATION_PRESETS.find((p) => p.label === event.target.value);
      if (preset) {
        const selfEl = document.getElementById("popEditDlgSelf");
        const addrEl = document.getElementById("popEditDlgAddr");
        const partEl = document.getElementById("popEditDlgPart");
        if (selfEl) selfEl.value = preset.self;
        if (addrEl) addrEl.value = preset.addr;
        if (partEl) partEl.value = preset.particle;
      }
    }
  });

  popoverEl.addEventListener("submit", (event) => {
    event.preventDefault();
    const ctx = latestContext;
    if (!ctx || !ctx.itemId || !popoverState) return;

    if (event.target.id === "popQuickTagForm") {
      const source = document.getElementById("popTagSource").value.trim();
      const target = document.getElementById("popTagTarget").value.trim();
      const categoryId = document.getElementById("popTagCat").value;
      const note = document.getElementById("popTagNote").value.trim();
      if (!source || !target) return;
      const existingId = popoverState.mode === "edit_entity" ? popoverState.entityId : undefined;
      const existing = existingId ? (ctx.itemData.entities || []).find((e) => e.id === existingId) : null;
      closeQuickPopover();
      toastMsg = existing
        ? `✅ อัปเดต Tag "${source} → ${target}" แล้ว`
        : `✅ ติด Tag "${source} → ${target}" ลงเนื้อหาเรียบร้อย`;
      upsertEntityTag(ctx.itemId, {
        ...(existing || {}),
        id: existingId,
        source,
        target,
        categoryId,
        note,
      });
      return;
    }

    if (event.target.id === "popEditDlgForm" && popoverState.mode === "edit_dlg") {
      const dlgId = popoverState.dlgId;
      const speaker = document.getElementById("popEditDlgSpeaker").value.trim();
      const listener = document.getElementById("popEditDlgListener").value.trim();
      const relation = document.getElementById("popEditDlgPreset").value;
      const selfPronoun = document.getElementById("popEditDlgSelf").value.trim();
      const addressTerm = document.getElementById("popEditDlgAddr").value.trim();
      const particle = document.getElementById("popEditDlgPart").value.trim();
      closeQuickPopover();
      toastMsg = `✅ อัปเดตคู่สนทนา "${speaker} → ${listener}" แล้ว`;
      updateDialogueCard(ctx.itemId, dlgId, {
        speaker: speaker || "ตัวละคร A",
        listener: listener || "ตัวละคร B",
        relation,
        selfPronoun: selfPronoun || "-",
        addressTerm: addressTerm || "-",
        particle: particle || "ไม่ใส่",
      });
      return;
    }

    if (event.target.id === "popQuickDlgForm") {
      const quote = document.getElementById("popDlgQuote").value.trim();
      const speaker = document.getElementById("popDlgSpeaker").value.trim();
      const listener = document.getElementById("popDlgListener").value.trim();
      const presetLabel = document.getElementById("popDlgPreset").value;
      const preset = RELATION_PRESETS.find((p) => p.label === presetLabel) || RELATION_PRESETS[0];
      if (!quote) return;
      closeQuickPopover();
      toastMsg = `💬 ติดคู่สนทนา "${speaker} → ${listener}" เรียบร้อยแล้ว`;
      addDialogueCard(ctx.itemId, {
        quote,
        speaker: speaker || "ตัวละคร A",
        listener: listener || "ตัวละคร B",
        relation: preset.label,
        selfPronoun: preset.self,
        addressTerm: preset.addr,
        particle: preset.particle,
      });
    }
  });

  document.addEventListener("mousedown", (event) => {
    if (!popoverState || !popoverEl || popoverEl.hidden) return;
    if (popoverEl.contains(event.target)) return;
    if (event.target.closest("[data-pick-entity], [data-pick-dlg]")) return;
    closeQuickPopover();
  });

  return popoverEl;
}

function positionPopover(el, x, y) {
  el.hidden = false;
  const rect = el.getBoundingClientRect();
  const popW = rect.width || 320;
  const popH = rect.height || 260;
  const left = Math.min(window.innerWidth - popW - 12, Math.max(12, x - popW / 2));
  const top = y + 12 + popH > window.innerHeight ? Math.max(12, y - popH - 12) : y + 12;
  el.style.left = `${left}px`;
  el.style.top = `${top}px`;
}

function renderQuickPopover() {
  const ctx = latestContext;
  if (!ctx || !ctx.itemData || !popoverState) {
    closeQuickPopover();
    return;
  }
  const el = ensureQuickPopover();
  const cats = ctx.categories || [];
  el.classList.toggle("is-mini", popoverState.mode === "mini_select");

  if (popoverState.mode === "mini_select") {
    el.innerHTML = `
      <div class="pop-mini-bar" role="toolbar" aria-label="คำสั่งด่วนสำหรับข้อความที่เลือก">
        <button type="button" class="pop-mini-btn primary" data-pop-expand="tag">🏷️ ติด Tag</button>
        <button type="button" class="pop-mini-btn" data-pop-expand="dialogue">💬 คู่สนทนา</button>
        <button type="button" class="pop-mini-btn" data-pop-copy="1">📋 คัดลอก</button>
        <button type="button" class="pop-mini-close" data-pop-close="1" aria-label="ปิด">✕</button>
      </div>
    `;
    positionPopover(el, popoverState.x, popoverState.y);
    return;
  }

  if (popoverState.mode === "edit_dlg") {
    const dlg = (ctx.itemData.dialogues || []).find((d) => d.id === popoverState.dlgId);
    if (!dlg) {
      closeQuickPopover();
      return;
    }
    el.innerHTML = `
      <div class="pop-head">
        <strong>💬 แก้ไขคู่สนทนา</strong>
        <button type="button" class="mini-text-btn" data-pop-close="1" aria-label="ปิด">✕</button>
      </div>
      <form id="popEditDlgForm" class="stack-col" style="gap:8px;">
        <div class="form-row-2">
          <div class="field-compact">
            <label for="popEditDlgSpeaker">ผู้พูด</label>
            <input id="popEditDlgSpeaker" type="text" class="input" value="${esc(dlg.speaker)}" required />
          </div>
          <div class="field-compact">
            <label for="popEditDlgListener">ผู้ฟัง</label>
            <input id="popEditDlgListener" type="text" class="input" value="${esc(dlg.listener)}" required />
          </div>
        </div>
        <div class="field-compact">
          <label for="popEditDlgPreset">ความสัมพันธ์ (Preset)</label>
          <select id="popEditDlgPreset" class="select">
            ${RELATION_PRESETS.map((p) => `<option value="${esc(p.label)}" ${dlg.relation === p.label ? "selected" : ""}>${esc(p.label)}</option>`).join("")}
          </select>
        </div>
        <div class="form-row-2">
          <div class="field-compact">
            <label for="popEditDlgSelf">คำแทนตัว</label>
            <input id="popEditDlgSelf" type="text" class="input" value="${esc(dlg.selfPronoun)}" />
          </div>
          <div class="field-compact">
            <label for="popEditDlgAddr">คำเรียกอีกฝ่าย</label>
            <input id="popEditDlgAddr" type="text" class="input" value="${esc(dlg.addressTerm)}" />
          </div>
        </div>
        <div class="field-compact">
          <label for="popEditDlgPart">หางเสียง</label>
          <input id="popEditDlgPart" type="text" class="input" value="${esc(dlg.particle)}" />
        </div>
        <div class="pop-actions">
          <button type="button" class="mini-text-btn danger-text" data-pop-del-dlg="1">🗑️ ถอดออก</button>
          <button type="button" class="mini-text-btn" data-pop-open-dlg-studio="1">⚙️ หน้าคู่สนทนา</button>
          <button type="submit" class="btn primary mini-submit" style="flex:0 0 auto;">บันทึก</button>
        </div>
      </form>
    `;
    positionPopover(el, popoverState.x, popoverState.y);
    return;
  }

  if (popoverState.mode === "edit_entity") {
    const ent = (ctx.itemData.entities || []).find((e) => e.id === popoverState.entityId);
    if (!ent) {
      closeQuickPopover();
      return;
    }
    el.innerHTML = `
      <div class="pop-head">
        <strong>🏷️ แก้ไข / ถอด Tag</strong>
        <button type="button" class="mini-text-btn" data-pop-close="1" aria-label="ปิด">✕</button>
      </div>
      <div class="pop-cat-pills">
        ${cats
          .map(
            (c) =>
              `<button type="button" class="pop-cat-pill ${ent.categoryId === c.id ? "active" : ""}" style="--tag-color:${esc(c.color)}" data-pop-set-cat="${esc(c.id)}">${esc(c.emoji)} ${esc(c.label)}</button>`
          )
          .join("")}
      </div>
      <form id="popQuickTagForm" class="stack-col" style="gap:8px;">
        <input id="popTagSource" type="hidden" value="${esc(ent.source)}" />
        <input id="popTagCat" type="hidden" value="${esc(ent.categoryId)}" />
        <div class="field-compact">
          <label for="popTagTarget">คำแปลไทย (${esc(ent.source)})</label>
          <input id="popTagTarget" type="text" class="input" value="${esc(ent.target)}" required />
        </div>
        <div class="field-compact">
          <label for="popTagNote">หมายเหตุ / สรรพนาม</label>
          <input id="popTagNote" type="text" class="input" value="${esc(ent.note || "")}" placeholder="เช่น แทนตัวว่า หนู" />
        </div>
        <div class="pop-actions">
          <button type="button" class="mini-text-btn danger-text" data-pop-del-entity="1">🗑️ ถอด Tag</button>
          <button type="button" class="mini-text-btn" data-pop-open-studio="1">⚙️ ตั้งค่าละเอียด</button>
          <button type="submit" class="btn primary mini-submit" style="flex:0 0 auto;">บันทึก</button>
        </div>
      </form>
    `;
    positionPopover(el, popoverState.x, popoverState.y);
    return;
  }

  // Selection mode: attach new Tag or Dialogue directly from highlighted text
  const isTagTab = popoverState.tab !== "dialogue";
  const selectedText = popoverState.text || "";
  const existingMatch = (ctx.itemData.entities || []).find(
    (e) => e.source.toLowerCase() === selectedText.toLowerCase()
  );

  el.innerHTML = `
    <div class="pop-head">
      <div class="provider-switch compare-switch" role="tablist">
        <button type="button" class="mode-switch-btn ${isTagTab ? "active" : ""}" data-pop-tab="tag">🏷️ ติด Tag คำนี้</button>
        <button type="button" class="mode-switch-btn ${!isTagTab ? "active" : ""}" data-pop-tab="dialogue">💬 ติดคู่สนทนา</button>
      </div>
      <button type="button" class="mini-text-btn" data-pop-close="1" aria-label="ปิด">✕</button>
    </div>

    ${
      isTagTab
        ? `
      <form id="popQuickTagForm" class="stack-col" style="gap:8px;">
        <div class="field-compact">
          <label for="popTagSource">คำที่เลือก</label>
          <input id="popTagSource" type="text" class="input" value="${esc(selectedText)}" required />
        </div>
        <div class="form-row-2">
          <div class="field-compact">
            <label for="popTagTarget">คำแปลไทยบังคับ *</label>
            <input id="popTagTarget" type="text" class="input" value="${existingMatch ? esc(existingMatch.target) : ""}" placeholder="พิมพ์คำแปลไทย..." required />
          </div>
          <div class="field-compact">
            <label for="popTagCat">หมวด Tag</label>
            <select id="popTagCat" class="select">
              ${cats.map((c) => `<option value="${esc(c.id)}" ${existingMatch?.categoryId === c.id ? "selected" : ""}>${esc(c.emoji)} ${esc(c.label)}</option>`).join("")}
            </select>
          </div>
        </div>
        <div class="field-compact">
          <label for="popTagNote">หมายเหตุ / สรรพนาม (ไม่บังคับ)</label>
          <input id="popTagNote" type="text" class="input" value="${existingMatch ? esc(existingMatch.note || "") : ""}" placeholder="เช่น เมืองท่า / แทนตัวว่า ผม" />
        </div>
        <div class="pop-actions">
          <button type="button" class="mini-text-btn" data-pop-open-studio="1">⚙️ หน้า Tag เต็มจอ</button>
          <button type="submit" class="btn primary mini-submit" style="flex:0 0 auto;">✓ ติด Tag</button>
        </div>
      </form>
    `
        : `
      <form id="popQuickDlgForm" class="stack-col" style="gap:8px;">
        <div class="field-compact">
          <label for="popDlgQuote">ประโยคบทพูดที่เลือก</label>
          <textarea id="popDlgQuote" class="dialogue-quote" rows="2" required>${esc(selectedText)}</textarea>
        </div>
        <div class="form-row-2">
          <div class="field-compact">
            <label for="popDlgSpeaker">ผู้พูด</label>
            <input id="popDlgSpeaker" type="text" class="input" value="Elina" required />
          </div>
          <div class="field-compact">
            <label for="popDlgListener">ผู้ฟัง</label>
            <input id="popDlgListener" type="text" class="input" value="Arthur" required />
          </div>
        </div>
        <div class="field-compact">
          <label for="popDlgPreset">ความสัมพันธ์</label>
          <select id="popDlgPreset" class="select">
            ${RELATION_PRESETS.map((p) => `<option value="${esc(p.label)}">${esc(p.label)}</option>`).join("")}
          </select>
        </div>
        <div class="pop-actions" style="justify-content:flex-end;">
          <button type="submit" class="btn primary mini-submit" style="flex:0 0 auto;">✓ บันทึกคู่สนทนา</button>
        </div>
      </form>
    `
    }
  `;

  positionPopover(el, popoverState.x, popoverState.y);
  const focusTarget = isTagTab ? document.getElementById("popTagTarget") : document.getElementById("popDlgSpeaker");
  if (focusTarget) focusTarget.focus();
}

function preserveAnchorAndRun(paraIdx, fn) {
  const prevEl = document.querySelector(`[data-para="${paraIdx}"]`);
  const prevTop = prevEl ? prevEl.getBoundingClientRect().top : null;
  fn();
  if (prevTop !== null) {
    requestAnimationFrame(() => {
      const nextEl = document.querySelector(`[data-para="${paraIdx}"]`);
      if (nextEl) {
        const delta = nextEl.getBoundingClientRect().top - prevTop;
        if (Math.abs(delta) > 1) window.scrollBy({ top: delta, behavior: "instant" });
      }
    });
  }
}

function attachDelegatedHandlers(container, getCurrentContext) {
  if (initializedForContainer === container) return;
  initializedForContainer = container;

  window.addEventListener("toggle-stage-search", () => {
    if (getState().activeView !== "translate") return;
    stageSearchBarVisible = !stageSearchBarVisible;
    stageSearchOpen = stageSearchBarVisible;
    if (!stageSearchBarVisible) {
      stageSearchQuery = "";
      stageSearchMatchIdx = 0;
    }
    rerender();
    if (stageSearchBarVisible) {
      const input = document.getElementById("stageSearchInput");
      if (input) {
        input.focus({ preventScroll: true });
        input.select();
      }
    }
  });

  document.addEventListener("keydown", (event) => {
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && getState().activeView === "translate") {
      event.preventDefault();
      stageSearchBarVisible = true;
      stageSearchOpen = true;
      rerender();
      const input = document.getElementById("stageSearchInput");
      if (input) {
        input.focus({ preventScroll: true });
        input.select();
      }
      return;
    }
    if (event.key === "Escape") {
      if (popoverState) closeQuickPopover();
      if (modelMenuOpen || stageSearchOpen || stageSearchBarVisible) {
        modelMenuOpen = false;
        if (stageSearchOpen) {
          stageSearchOpen = false;
        } else if (stageSearchBarVisible) {
          stageSearchBarVisible = false;
          stageSearchQuery = "";
          stageSearchMatchIdx = 0;
        }
        rerender();
      }
    }
  });

  document.addEventListener("click", (event) => {
    if (modelMenuOpen && !event.target.closest(".model-picker-wrap")) {
      modelMenuOpen = false;
      rerender();
    }
    if (stageSearchOpen && !event.target.closest(".stage-search-wrap, #topSearchBtn")) {
      stageSearchOpen = false;
      rerender();
    }
  });

  document.addEventListener("copy", () => {
    if (popoverState?.mode === "mini_select") {
      closeQuickPopover();
    }
  });

  container.addEventListener("mouseup", (event) => {
    if (getState().activeView !== "translate") return;
    const ctx = getCurrentContext();
    if (!ctx || !ctx.itemId || ctx.state.translateState.showTagStudio) return;
    if (!event.target.closest(".para-grid-body")) return;
    if (event.target.closest("button")) return;

    let selectedText = "";
    const ta = event.target.closest("textarea.para-textarea");
    if (ta) {
      const start = ta.selectionStart ?? 0;
      const end = ta.selectionEnd ?? 0;
      if (end > start) {
        selectedText = ta.value.slice(start, end).trim();
      }
    } else {
      const sel = window.getSelection();
      if (sel && !sel.isCollapsed) {
        selectedText = sel.toString().trim();
      }
    }

    if (selectedText.length >= 1 && selectedText.length <= 180) {
      popoverState = {
        mode: "mini_select",
        text: selectedText,
        x: event.clientX,
        y: event.clientY,
      };
      renderQuickPopover();
    }
  });

  container.addEventListener("focusin", (event) => {
    if (getState().activeView !== "translate") return;
    if (event.target.id === "stageSearchInput" && !stageSearchOpen) {
      stageSearchOpen = true;
      const pos = event.target.selectionStart;
      rerender();
      const input = document.getElementById("stageSearchInput");
      if (input) {
        input.focus();
        if (typeof pos === "number") input.setSelectionRange(pos, pos);
      }
    }
  });

  container.addEventListener("keydown", (event) => {
    if (getState().activeView !== "translate") return;
    if (event.target.id === "stageSearchInput" && event.key === "Enter") {
      event.preventDefault();
      stageSearchOpen = false;
      const activeEl = container.querySelector(".search-hit-active");
      if (event.shiftKey) {
        stageSearchMatchIdx -= 1;
        stageSearchHasJumped = true;
      } else if (!stageSearchHasJumped && activeEl && !isElementInViewport(activeEl)) {
        // First Enter jumps directly to the nearest match if it's outside the viewport
        stageSearchHasJumped = true;
      } else {
        stageSearchMatchIdx += 1;
        stageSearchHasJumped = true;
      }
      rerender();
      const input = document.getElementById("stageSearchInput");
      if (input) input.focus({ preventScroll: true });
      syncSearchHighlightsAndJump(container, true);
    }
  });

  container.addEventListener("click", (event) => {
    if (getState().activeView !== "translate") return;
    const ctx = getCurrentContext();
    if (!ctx) return;

    if (event.target.closest("[data-create-empty-item]")) {
      if (!ctx.groupId) {
        addModeGroup("กลุ่มแปลใหม่", "AUTO");
        addModeItem();
      } else {
        addModeItem(ctx.groupId);
      }
      return;
    }

    if (!ctx.itemId) return;
    const { itemId, itemData, state } = ctx;
    const ts = state.translateState;

    const paraEl = event.target.closest("[data-para]");
    if (paraEl && !event.target.closest("button, textarea, input, select")) {
      const nextIdx = Number(paraEl.dataset.para);
      if (nextIdx !== ts.activeParaIdx) {
        updateTranslateUI({ activeParaIdx: nextIdx });
      }
      return;
    }

    const pickCatEmojiBtn = event.target.closest("[data-pick-cat-emoji]");
    if (pickCatEmojiBtn) {
      const emojiInput = document.getElementById("newCatEmoji");
      if (emojiInput) emojiInput.value = pickCatEmojiBtn.dataset.pickCatEmoji;
      container.querySelectorAll(".emoji-pick-btn").forEach((b) => b.classList.toggle("active", b === pickCatEmojiBtn));
      return;
    }

    const toggleTagTypeBtn = event.target.closest("[data-toggle-tag-type]");
    if (toggleTagTypeBtn) {
      const key = toggleTagTypeBtn.dataset.toggleTagType;
      if (hiddenTagTypes.has(key)) {
        hiddenTagTypes.delete(key);
      } else {
        hiddenTagTypes.add(key);
      }
      rerender();
      return;
    }

    const searchPickBtn = event.target.closest("[data-search-pick]");
    if (searchPickBtn) {
      const inserted = searchPickBtn.dataset.searchPick;
      stageSearchQuery = inserted;
      stageSearchPendingNearest = true;
      stageSearchHasJumped = false;
      const isPrefixOnly = /:$|^"$/.test(inserted);
      stageSearchOpen = isPrefixOnly;
      rerender();
      const input = document.getElementById("stageSearchInput");
      if (input) {
        input.focus({ preventScroll: true });
        input.setSelectionRange(inserted.length, inserted.length);
      }
      if (!isPrefixOnly) {
        // Highlight nearest match to current scroll without warping; user presses Enter or ▲/▼ to jump
        syncSearchHighlightsAndJump(container, false);
      }
      return;
    }

    const searchNavBtn = event.target.closest("[data-search-nav]");
    if (searchNavBtn) {
      stageSearchOpen = false;
      stageSearchHasJumped = true;
      stageSearchMatchIdx += searchNavBtn.dataset.searchNav === "prev" ? -1 : 1;
      syncSearchHighlightsAndJump(container, true);
      return;
    }

    if (event.target.closest("[data-open-search-bar]")) {
      stageSearchBarVisible = !stageSearchBarVisible;
      stageSearchOpen = stageSearchBarVisible;
      if (!stageSearchBarVisible) {
        stageSearchQuery = "";
        stageSearchMatchIdx = 0;
      }
      rerender();
      if (stageSearchBarVisible) {
        const input = document.getElementById("stageSearchInput");
        if (input) {
          input.focus();
          input.select();
        }
      }
      return;
    }

    if (event.target.closest("[data-search-close]")) {
      stageSearchBarVisible = false;
      stageSearchQuery = "";
      stageSearchOpen = false;
      stageSearchMatchIdx = 0;
      rerender();
      return;
    }

    if (event.target.closest("[data-toggle-model-menu]")) {
      modelMenuOpen = !modelMenuOpen;
      rerender();
      return;
    }

    const pickModelBtn = event.target.closest("[data-pick-model]");
    if (pickModelBtn) {
      modelMenuOpen = false;
      setState({ gemini: { model: pickModelBtn.dataset.pickModel } });
      return;
    }

    if (event.target.closest("[data-open-gemini-modal]")) {
      modelMenuOpen = false;
      rerender();
      window.dispatchEvent(new CustomEvent("open-gemini-settings"));
      return;
    }

    const modeBtn = event.target.closest("[data-pipeline-mode]");
    if (modeBtn) {
      modelMenuOpen = false;
      setTranslatePipelineMode(modeBtn.dataset.pipelineMode);
      return;
    }

    const stepBtn = event.target.closest("[data-step]");
    if (stepBtn) {
      toastMsg = "";
      polishPending = null;
      const nextStep = Number(stepBtn.dataset.step);
      if (nextStep === 2) {
        updateTranslateUI({ activeStep: 2, leftLayer: "source", rightLayer: "tagged", singleLayer: "tagged", prevSingleLayer: "source" });
      } else if (nextStep === 3) {
        updateTranslateUI({ activeStep: 3, leftLayer: "tagged", rightLayer: "ai_raw", singleLayer: "ai_raw", prevSingleLayer: "tagged" });
      } else if (nextStep === 4) {
        updateTranslateUI({ activeStep: 4, leftLayer: "tagged", rightLayer: "final", singleLayer: "final", prevSingleLayer: "tagged" });
      } else {
        setTranslateStep(nextStep);
      }
      return;
    }

    if (event.target.closest("[data-clear-source]")) {
      toastMsg = "🗑️ ล้างข้อความต้นฉบับแล้ว";
      updateChapterSource(itemId, "");
      return;
    }

    if (event.target.closest("[data-toggle-polish]")) {
      showPolishBar = !showPolishBar;
      rerender();
      return;
    }

    if (event.target.closest("[data-copy-formatted]")) {
      const formatted = formatNovelForExport(itemData.finalText || itemData.aiRawText || "", {
        preset: exportPreset,
        splitDialogue: exportSplitDialogue,
        splitAfterDialogue: exportSplitAfterDialogue,
        skipShortQuotes: exportSkipShortQuotes,
      });
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(formatted.plainText).catch(() => {});
      }
      toastMsg = `📋 คัดลอกนิยายจัดหน้าแล้ว (${formatted.blocks.length} บล็อก) พร้อมวางลงเว็บนิยาย!`;
      rerender();
      return;
    }

    const layoutBtn = event.target.closest("[data-layout]");
    if (layoutBtn) {
      const current = ts.viewLayout === "single" ? "single" : "split";
      const clicked = layoutBtn.dataset.layout;
      const nextLayout = clicked === current ? (current === "split" ? "single" : "split") : clicked;
      preserveAnchorAndRun(ts.activeParaIdx || 0, () => {
        updateTranslateUI({ viewLayout: nextLayout });
      });
      return;
    }

    const singleLayerBtn = event.target.closest("[data-single-layer]");
    if (singleLayerBtn) {
      const anchorIdx = getViewportAnchorParaIdx(ts.activeParaIdx || 0);
      preserveAnchorAndRun(anchorIdx, () => {
        setSingleLayer(singleLayerBtn.dataset.singleLayer, anchorIdx);
      });
      return;
    }

    if (event.target.closest("[data-quick-swap-layer]")) {
      const anchorIdx = getViewportAnchorParaIdx(ts.activeParaIdx || 0);
      preserveAnchorAndRun(anchorIdx, () => {
        swapRecentSingleLayer(anchorIdx);
      });
      return;
    }

    const paraSwapBtn = event.target.closest("[data-para-swap]");
    if (paraSwapBtn) {
      const anchorIdx = Number(paraSwapBtn.dataset.paraSwap);
      preserveAnchorAndRun(anchorIdx, () => {
        swapRecentSingleLayer(anchorIdx);
      });
      return;
    }

    if (event.target.closest("[data-swap-layers]")) {
      preserveAnchorAndRun(ts.activeParaIdx || 0, () => {
        updateTranslateUI({ leftLayer: ts.rightLayer, rightLayer: ts.leftLayer });
      });
      return;
    }

    if (event.target.closest("[data-toggle-compact]")) {
      preserveAnchorAndRun(ts.activeParaIdx || 0, () => {
        updateTranslateUI({ compactTags: !ts.compactTags });
      });
      return;
    }

    if (event.target.closest("[data-toggle-tag-drawer]")) {
      updateTranslateUI({ showTagDrawer: !(ts.showTagDrawer !== false) });
      return;
    }

    if (event.target.closest("[data-open-tag-studio]")) {
      closeQuickPopover();
      updateTranslateUI({ showTagStudio: true, showDialogueStudio: false });
      return;
    }

    if (event.target.closest("[data-close-tag-studio]")) {
      editingEntityId = "";
      editingCatId = "";
      updateTranslateUI({ showTagStudio: false });
      return;
    }

    if (event.target.closest("[data-open-dlg-studio]")) {
      closeQuickPopover();
      updateTranslateUI({ showDialogueStudio: true, showTagStudio: false });
      return;
    }

    if (event.target.closest("[data-close-dlg-studio]")) {
      selectedDlgId = "";
      updateTranslateUI({ showDialogueStudio: false });
      return;
    }

    const filterCatBtn = event.target.closest("[data-filter-cat]");
    if (filterCatBtn) {
      tagStudioCatFilter = filterCatBtn.dataset.filterCat;
      rerender();
      return;
    }

    if (event.target.closest("[data-export-glossary]")) {
      const payload = JSON.stringify(itemData.entities || [], null, 2);
      downloadTextFile(`${itemId}_glossary.json`, payload, "application/json;charset=utf-8");
      toastMsg = `📤 ส่งออกพจนานุกรม ${(itemData.entities || []).length} คำ เป็น ${itemId}_glossary.json แล้ว`;
      rerender();
      return;
    }

    const editCatBtn = event.target.closest("[data-edit-cat]");
    if (editCatBtn) {
      editingCatId = editCatBtn.dataset.editCat;
      rerender();
      return;
    }

    if (event.target.closest("[data-cancel-edit-cat]")) {
      editingCatId = "";
      rerender();
      return;
    }

    const openTrashBtn = event.target.closest("[data-open-trash]");
    if (openTrashBtn) {
      window.dispatchEvent(new CustomEvent("open-trash-bin", { detail: { filter: openTrashBtn.dataset.openTrash } }));
      return;
    }

    const undoTrashBtn = event.target.closest("[data-undo-trash-id]");
    if (undoTrashBtn) {
      const tid = undoTrashBtn.dataset.undoTrashId;
      const conflict = checkTrashRestoreConflict(tid);
      if (!conflict) {
        restoreFromTrash(tid);
        lastDeletedTrashId = "";
        toastMsg = "↩️ กู้คืนรายการกลับมาแล้ว";
        rerender();
      } else {
        window.dispatchEvent(new CustomEvent("open-trash-bin", { detail: { filter: "all" } }));
      }
      return;
    }

    const delCatBtn = event.target.closest("[data-del-cat]");
    if (delCatBtn) {
      const targetId = delCatBtn.dataset.delCat;
      if (ctx.categories.length <= 1) {
        toastMsg = "⚠️ ต้องเหลือหมวด Tag อย่างน้อย 1 หมวด";
        rerender();
        return;
      }
      const cat = ctx.categories.find((c) => c.id === targetId);
      if (editingCatId === targetId) editingCatId = "";
      const trashId = deleteTagCategory(targetId);
      if (trashId) {
        lastDeletedTrashId = trashId;
        toastMsg = `🗑️ ย้ายหมวด "${cat?.label || targetId}" ลงถังขยะแล้ว (เก็บไว้ 60 วัน)`;
        rerender();
      }
      return;
    }

    if (event.target.closest("[data-demo-epub]")) {
      toastMsg = "📘 [Demo] ระบบ Import .epub จะแยกตอนเข้ากลุ่มอัตโนมัติเมื่อเชื่อม Backend FastAPI";
      rerender();
      return;
    }

    if (event.target.closest("[data-cancel-edit-ent]")) {
      editingEntityId = "";
      rerender();
      return;
    }

    const pickInlineBtn = event.target.closest("[data-pick-entity]");
    if (pickInlineBtn) {
      const rect = pickInlineBtn.getBoundingClientRect();
      popoverState = {
        mode: "edit_entity",
        entityId: pickInlineBtn.dataset.pickEntity,
        x: rect.left + rect.width / 2,
        y: rect.bottom,
      };
      renderQuickPopover();
      return;
    }

    const editEntBtn = event.target.closest("[data-edit-entity]");
    if (editEntBtn) {
      editingEntityId = editEntBtn.dataset.editEntity;
      rerender();
      return;
    }

    const delEntBtn = event.target.closest("[data-del-entity]");
    if (delEntBtn) {
      const ent = (itemData.entities || []).find((e) => e.id === delEntBtn.dataset.delEntity);
      if (editingEntityId === delEntBtn.dataset.delEntity) editingEntityId = "";
      const trashId = deleteEntityTag(itemId, delEntBtn.dataset.delEntity);
      if (trashId) {
        lastDeletedTrashId = trashId;
        toastMsg = `🗑️ ย้าย Tag "${ent?.source || ""}" ลงถังขยะแล้ว (เก็บไว้ 60 วัน)`;
        rerender();
      }
      return;
    }

    const globalBtn = event.target.closest("[data-global-rename]");
    if (globalBtn) {
      const ent = (itemData.entities || []).find((e) => e.id === globalBtn.dataset.globalRename);
      if (!ent) return;
      const next = document.getElementById("entTarget")?.value?.trim();
      const targetToUse = editingEntityId === ent.id && next ? next : ent.target;
      const count = globalRenameEntity(ent.source, targetToUse);
      toastMsg =
        count > 0
          ? `🔁 Global Rename สำเร็จ: อัปเดต "${ent.source} → ${targetToUse}" ใน ${count} จุดทั่วทั้งกลุ่ม`
          : `🔁 "${ent.source} → ${targetToUse}" ตรงกันทุกตอนในกลุ่มนี้แล้ว`;
      rerender();
      return;
    }

    if (event.target.closest("[data-run-auto]")) {
      toastMsg = "⏳ กำลังสแกนคำเฉพาะและคู่สนทนา...";
      rerender();
      runAutoScan(itemId).then((res) => {
        toastMsg = res.message || "";
        rerender();
      });
      return;
    }

    if (event.target.closest("[data-add-dlg]")) {
      addDialogueCard(itemId);
      return;
    }

    const jumpDlgBtn = event.target.closest("[data-jump-dlg]");
    if (jumpDlgBtn) {
      const targetDlgId = jumpDlgBtn.dataset.jumpDlg;
      const targetPara = Number(jumpDlgBtn.dataset.jumpPara);
      selectedDlgId = targetDlgId;
      updateTranslateUI({
        showDialogueStudio: false,
        showTagStudio: false,
        activeStep: ts.activeStep === 1 || ts.activeStep === 5 ? 2 : ts.activeStep,
        ...(Number.isFinite(targetPara) && targetPara >= 0 ? { activeParaIdx: targetPara } : {}),
      });
      requestAnimationFrame(() => {
        const pill = container.querySelector(`[data-pick-dlg="${CSS.escape(targetDlgId)}"]`);
        const row = Number.isFinite(targetPara) && targetPara >= 0 ? container.querySelector(`[data-para="${targetPara}"]`) : null;
        (pill || row)?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
      return;
    }

    const pickDlgBtn = event.target.closest("[data-pick-dlg]");
    if (pickDlgBtn) {
      const rect = pickDlgBtn.getBoundingClientRect();
      selectedDlgId = pickDlgBtn.dataset.pickDlg;
      popoverState = {
        mode: "edit_dlg",
        dlgId: pickDlgBtn.dataset.pickDlg,
        x: rect.left + rect.width / 2,
        y: rect.bottom,
      };
      renderQuickPopover();
      return;
    }

    const delDlgBtn = event.target.closest("[data-del-dlg]");
    if (delDlgBtn) {
      const dlg = (itemData.dialogues || []).find((d) => d.id === delDlgBtn.dataset.delDlg);
      if (selectedDlgId === delDlgBtn.dataset.delDlg) selectedDlgId = "";
      const trashId = deleteDialogueCard(itemId, delDlgBtn.dataset.delDlg);
      if (trashId) {
        lastDeletedTrashId = trashId;
        toastMsg = `🗑️ ย้ายคู่สนทนา "${dlg?.speaker || "?"} → ${dlg?.listener || "?"}" ลงถังขยะแล้ว (เก็บไว้ 60 วัน)`;
        rerender();
      }
      return;
    }

    if (event.target.closest("[data-run-translate]")) {
      toastMsg = isGeminiReady(getState())
        ? `⏳ กำลังแปลด้วย ${getState().gemini.model}...`
        : "⏳ กำลังรันคำแปลจำลอง (Demo Mode)...";
      rerender();
      runTranslate(itemId).then((res) => {
        toastMsg = res.message || "";
        if (res.ok) {
          updateTranslateUI({ leftLayer: "tagged", rightLayer: "final", singleLayer: "final", prevSingleLayer: "tagged" });
        } else {
          rerender();
        }
      });
      return;
    }

    if (event.target.closest("[data-undo-final]")) {
      undoFinalText(itemId);
      return;
    }

    if (event.target.closest("[data-redo-final]")) {
      redoFinalText(itemId);
      return;
    }

    const presetBtn = event.target.closest("[data-polish-preset]");
    if (presetBtn) {
      polishCustom = presetBtn.dataset.polishPreset;
      rerender();
      return;
    }

    if (event.target.closest("[data-run-polish]")) {
      const idx = ts.activeParaIdx || 0;
      toastMsg = isGeminiReady(getState())
        ? `⏳ กำลังเกลาสำนวนย่อหน้า ¶${idx + 1} ด้วย ${getState().gemini.model}...`
        : "⏳ กำลังปรับจูนจำลอง (Demo Mode)...";
      rerender();
      runPolishParagraph(itemId, idx, {
        tightness: polishTight,
        mood: polishMood,
        customInstruction: polishCustom,
      }).then((res) => {
        if (res.ok && res.pending) {
          toastMsg = "";
          polishPending = res.pending;
        } else {
          toastMsg = res.message || "";
        }
        rerender();
      });
      return;
    }

    if (event.target.closest("[data-cancel-polish]")) {
      polishPending = null;
      rerender();
      return;
    }

    if (event.target.closest("[data-accept-polish]")) {
      if (polishPending) {
        const { paraIdx, after } = polishPending;
        polishPending = null;
        toastMsg = `✅ นำฉบับที่ปรับแล้วไปแทนที่ย่อหน้า ¶${paraIdx + 1} (กด Undo ย้อนกลับได้)`;
        applyFinalParagraph(itemId, paraIdx, after);
      }
      return;
    }

    if (event.target.closest("[data-export-glossary-json]")) {
      const payload = JSON.stringify(itemData.entities || [], null, 2);
      downloadTextFile(`${itemId}_glossary.json`, payload, "application/json;charset=utf-8");
      toastMsg = `📥 ดาวน์โหลด ${itemId}_glossary.json (${(itemData.entities || []).length} คำ) เรียบร้อยแล้ว`;
      rerender();
      return;
    }

    if (event.target.closest("[data-export-html]")) {
      const title = `${ctx.groupName} - ${itemId}`;
      const formatted = formatNovelForExport(itemData.finalText || itemData.aiRawText || "", {
        preset: exportPreset,
        splitDialogue: exportSplitDialogue,
        splitAfterDialogue: exportSplitAfterDialogue,
        skipShortQuotes: exportSkipShortQuotes,
      });
      const indentCss = exportPreset === "book" ? "text-indent:2em;margin:0 0 0.7em" : "text-indent:0;margin:0 0 1.25em";
      const body = formatted.blocks.map((p) => `<p>${esc(p)}</p>`).join("\n");
      const html = `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>body{max-width:720px;margin:0 auto;padding:24px 20px;font-family:'Noto Sans Thai','Sarabun',sans-serif;font-size:19px;line-height:1.95;background:#f8f6f1;color:#222}p{${indentCss}}@media(prefers-color-scheme:dark){body{background:#14161c;color:#e6e8ee}}</style></head><body><h1>${esc(title)}</h1>${body}</body></html>`;
      downloadTextFile(`${itemId}.html`, html, "text/html;charset=utf-8");
      toastMsg = `📱 ดาวน์โหลด ${itemId}.html (${formatted.blocks.length} บล็อกอ่าน) เรียบร้อยแล้ว`;
      rerender();
      return;
    }

    if (event.target.closest("[data-export-md]")) {
      const formatted = formatNovelForExport(itemData.finalText || itemData.aiRawText || "", {
        preset: exportPreset,
        splitDialogue: exportSplitDialogue,
        splitAfterDialogue: exportSplitAfterDialogue,
        skipShortQuotes: exportSkipShortQuotes,
      });
      const md = `# ${ctx.groupName} - ${itemId}\n\n${formatted.plainText}\n`;
      downloadTextFile(`${itemId}.md`, md, "text/markdown;charset=utf-8");
      toastMsg = `📄 ดาวน์โหลด ${itemId}.md (${formatted.blocks.length} บล็อกอ่าน) เรียบร้อยแล้ว`;
      rerender();
      return;
    }
  });

  container.addEventListener("submit", (event) => {
    if (getState().activeView !== "translate") return;
    const ctx = getCurrentContext();
    if (!ctx || !ctx.itemId) return;
    const { itemId } = ctx;

    if (event.target.id === "customCatForm") {
      event.preventDefault();
      const label = document.getElementById("newCatLabel").value.trim();
      const emoji = document.getElementById("newCatEmoji").value.trim();
      const color = document.getElementById("newCatColor").value;
      const rule = document.getElementById("newCatRule").value.trim();
      if (!label) return;
      if (editingCatId) {
        const targetId = editingCatId;
        editingCatId = "";
        toastMsg = `✅ บันทึกการแก้ไขหมวด "${emoji} ${label}" แล้ว`;
        updateTagCategory(targetId, { label, emoji, color, rule });
      } else {
        toastMsg = `✅ เพิ่มหมวด Tag ใหม่ "${emoji} ${label}" แล้ว`;
        addTagCategory({ label, emoji, color, rule });
      }
      return;
    }

    if (event.target.id === "entityForm") {
      event.preventDefault();
      const source = document.getElementById("entSource").value.trim();
      const target = document.getElementById("entTarget").value.trim();
      const categoryId = document.getElementById("entCat").value;
      const note = document.getElementById("entNote").value.trim();
      const aliases = document.getElementById("entAliases")?.value?.trim() || "";
      const scope = document.getElementById("entScope")?.value || "chapter";
      const caseSensitive = Boolean(document.getElementById("entCaseSensitive")?.checked);
      if (!source || !target) return;
      const wasEditing = editingEntityId;
      editingEntityId = "";
      toastMsg = wasEditing
        ? `✅ อัปเดต Tag "${source} → ${target}" แล้ว`
        : `✅ เพิ่ม Tag "${source} → ${target}"${scope === "group" ? " (ทั้งกลุ่ม)" : ""} แล้ว`;
      upsertEntityTag(itemId, {
        id: wasEditing || undefined,
        source,
        target,
        categoryId,
        note,
        aliases,
        scope,
        caseSensitive,
      });
    }
  });

  container.addEventListener("change", (event) => {
    if (getState().activeView !== "translate") return;
    const ctx = getCurrentContext();
    if (!ctx || !ctx.itemId) return;
    const { itemId, itemData, state } = ctx;
    const ts = state.translateState;

    const layerSel = event.target.closest("[data-layer-pick]");
    if (layerSel) {
      preserveAnchorAndRun(ts.activeParaIdx || 0, () => {
        updateTranslateUI({ [layerSel.dataset.layerPick]: layerSel.value });
      });
      return;
    }

    if (event.target.id === "fullSourceEditor") {
      updateChapterSource(itemId, event.target.value);
      return;
    }

    if (event.target.id === "exportPresetSelect") {
      exportPreset = event.target.value;
      rerender();
      return;
    }

    if (event.target.id === "expSplitDlg") {
      exportSplitDialogue = event.target.checked;
      rerender();
      return;
    }

    if (event.target.id === "expSplitAfter") {
      exportSplitAfterDialogue = event.target.checked;
      rerender();
      return;
    }

    if (event.target.id === "expSkipShort") {
      exportSkipShortQuotes = event.target.checked;
      rerender();
      return;
    }

    if (event.target.id === "importGlossaryInput") {
      const file = event.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result || "[]"));
          const count = importEntitiesToItem(itemId, parsed);
          toastMsg = count > 0 ? `📥 นำเข้าพจนานุกรมสำเร็จ ${count} คำ` : "⚠️ ไม่พบรายการ Tag ที่ถูกต้องในไฟล์ JSON";
          if (count === 0) rerender();
        } catch {
          toastMsg = "⚠️ ไฟล์ JSON ไม่ถูกต้อง";
          rerender();
        }
      };
      reader.readAsText(file, "utf-8");
      event.target.value = "";
      return;
    }

    if (event.target.id === "importTxtInput") {
      const file = event.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        toastMsg = `📂 นำเข้าไฟล์ "${file.name}" เรียบร้อยแล้ว`;
        updateChapterSource(itemId, String(reader.result || ""));
      };
      reader.readAsText(file, "utf-8");
      event.target.value = "";
      return;
    }

    const presetSel = event.target.closest("[data-dlg-preset]");
    if (presetSel) {
      const preset = RELATION_PRESETS.find((p) => p.label === presetSel.value);
      if (preset) {
        updateDialogueCard(itemId, presetSel.dataset.dlgPreset, {
          relation: preset.label,
          selfPronoun: preset.self,
          addressTerm: preset.addr,
          particle: preset.particle,
        });
      }
      return;
    }

    const dlgField = event.target.closest("[data-dlg-field]");
    if (dlgField) {
      updateDialogueCard(itemId, dlgField.dataset.dlgId, {
        [dlgField.dataset.dlgField]: dlgField.value,
      });
      return;
    }

    if (event.target.dataset.paraEditFinal !== undefined) {
      applyFinalParagraph(itemId, Number(event.target.dataset.paraEditFinal), event.target.value);
      return;
    }

    if (event.target.dataset.paraEditSource !== undefined) {
      const idx = Number(event.target.dataset.paraEditSource);
      const paras = splitParagraphs(itemData.sourceText);
      while (paras.length <= idx) paras.push("");
      paras[idx] = event.target.value.trim();
      updateChapterSource(itemId, paras.filter(Boolean).join("\n\n"));
    }
  });

  container.addEventListener("input", (event) => {
    if (getState().activeView !== "translate") return;
    if (event.target.id === "stageSearchInput") {
      stageSearchQuery = event.target.value;
      stageSearchOpen = true;
      stageSearchPendingNearest = true;
      stageSearchHasJumped = false;
      const pos = event.target.selectionStart;
      rerender();
      const input = document.getElementById("stageSearchInput");
      if (input) {
        input.focus({ preventScroll: true });
        if (typeof pos === "number") input.setSelectionRange(pos, pos);
      }
      syncSearchHighlightsAndJump(container, false);
      return;
    }
    if (event.target.matches("textarea.para-textarea") && !CSS.supports?.("field-sizing", "content")) {
      event.target.style.height = "auto";
      event.target.style.height = `${event.target.scrollHeight + 2}px`;
      return;
    }
    if (event.target.id === "tagStudioSearchInput") {
      tagStudioSearch = event.target.value;
      const pos = event.target.selectionStart;
      rerender();
      const input = document.getElementById("tagStudioSearchInput");
      if (input) {
        input.focus();
        if (typeof pos === "number") input.setSelectionRange(pos, pos);
      }
      return;
    }
    if (event.target.id === "polishTightRange") {
      polishTight = Number(event.target.value);
      event.target.previousElementSibling.querySelector("strong").textContent = `(${polishTight}%)`;
    } else if (event.target.id === "polishMoodRange") {
      polishMood = Number(event.target.value);
      event.target.previousElementSibling.querySelector("strong").textContent = `(${polishMood}%)`;
    } else if (event.target.id === "polishCustomInput") {
      polishCustom = event.target.value;
    }
  });
}

export function renderTranslateView(container, state) {
  const group = getActiveGroup(state);
  const item = getActiveItem(state);
  const itemId = item?.id || "";
  const activeStep = Math.min(5, state.translateState.activeStep || 1);

  if (itemId !== lastRenderedItemId) {
    lastRenderedItemId = itemId;
    editingEntityId = "";
    editingCatId = "";
    selectedDlgId = "";
    polishPending = null;
    toastMsg = "";
    closeQuickPopover();
  }

  attachDelegatedHandlers(container, () => latestContext);

  if (!group || !item) {
    latestContext = {
      state,
      groupId: group?.id || "",
      itemId: "",
      groupName: group?.name || "-",
      itemData: null,
      activeStep,
      categories: state.translateState.tagCategories,
    };
    const emptyMsg = !group
      ? "ยังไม่มีกลุ่มเรื่องในโหมดแปลนิยาย กดปุ่มด้านล่างเพื่อสร้างกลุ่มและตอนแรก"
      : `กลุ่ม "${esc(group.name)}" ยังไม่มีตอนแปล กดปุ่มด้านล่างเพื่อเริ่มสร้างตอนใหม่`;
    const btnLabel = !group ? "+ สร้างกลุ่มและตอนใหม่" : "+ สร้างตอนแปลใหม่ในกลุ่มนี้";

    container.innerHTML = `
      <div class="view-header compact-header">
        <div>
          <h2>🌐 แปลนิยาย</h2>
          <p>กลุ่ม: <strong>${esc(group ? group.name : "ยังไม่มีกลุ่ม")}</strong> · ตอน: <strong>ยังไม่มีตอน</strong></p>
        </div>
      </div>
      <div class="card stack-col" style="align-items:flex-start;">
        <h3>ยังไม่มีตอนให้แปล</h3>
        <p class="card-sub">${emptyMsg}</p>
        <button type="button" class="btn primary" data-create-empty-item="1">${btnLabel}</button>
      </div>
    `;
    return;
  }

  const itemData = getTranslateItemData(state, itemId);

  latestContext = {
    state,
    groupId: group.id,
    itemId,
    groupName: group.name,
    itemData,
    activeStep,
    categories: state.translateState.tagCategories,
  };

  const isTagStudio = Boolean(state.translateState.showTagStudio);
  const prevCatScroll = container.querySelector(".cat-manager-list")?.scrollTop ?? 0;
  const prevPreviewScroll = container.querySelector(".novel-preview-paper")?.scrollTop ?? 0;
  const prevWinY = window.scrollY;

  if (isTagStudio) {
    closeQuickPopover();
    container.innerHTML = `
      <div class="view-header">
        <div>
          <h2>🏷️ จัดการ Tag &amp; พจนานุกรมคำเฉพาะ</h2>
          <p>กลุ่ม: <strong>${esc(group.name)}</strong> (<code>${esc(group.tag)}</code>) · ตอน: <strong>${esc(item.code)} · ${esc(item.title)}</strong></p>
        </div>
        <span class="chip accent">โหมดตั้งค่า Tag เต็มจอ</span>
      </div>
      ${renderTagStudioPage(state, itemId, itemData)}
    `;
    const nextCatList = container.querySelector(".cat-manager-list");
    if (nextCatList && prevCatScroll > 0) nextCatList.scrollTop = prevCatScroll;
    if (prevWinY > 0) window.scrollTo({ top: prevWinY, behavior: "instant" });
    return;
  }

  const isDlgStudio = Boolean(state.translateState.showDialogueStudio);
  if (isDlgStudio) {
    closeQuickPopover();
    container.innerHTML = `
      <div class="view-header">
        <div>
          <h2>💬 จัดการคู่สนทนา &amp; สรรพนาม</h2>
          <p>กลุ่ม: <strong>${esc(group.name)}</strong> (<code>${esc(group.tag)}</code>) · ตอน: <strong>${esc(item.code)} · ${esc(item.title)}</strong></p>
        </div>
        <span class="chip accent">โหมดจัดการคู่สนทนาเต็มจอ</span>
      </div>
      ${renderDialogueStudioPage(state, itemData)}
    `;
    if (prevWinY > 0) window.scrollTo({ top: prevWinY, behavior: "instant" });
    return;
  }

  const showFab = activeStep === 4;

  container.innerHTML = `
    <div class="view-header compact-header">
      <div>
        <h2>🌐 แปลนิยาย · <span class="header-chapter-title">${esc(item.code)} · ${esc(item.title)}</span></h2>
        <p>กลุ่ม: <strong>${esc(group.name)}</strong> (<code>${esc(group.tag)}</code>)</p>
      </div>
    </div>

    ${renderSlimStepper(activeStep)}
    ${renderUnifiedActionBar(state, itemData)}
    ${renderStepWorkspace(state, itemId, itemData)}
    ${renderFloatingSearchBar(state, itemData)}
    ${showFab ? renderQuickSwapFab(state) : ""}
  `;
  autoSizeTextareas(container);
  const nextPreview = container.querySelector(".novel-preview-paper");
  if (nextPreview && prevPreviewScroll > 0) nextPreview.scrollTop = prevPreviewScroll;
  if (prevWinY > 0) window.scrollTo({ top: prevWinY, behavior: "instant" });
  syncSearchHighlightsAndJump(container, false);
}
