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
  getTagCommitsForGroup,
  revertTagCommit,
  deleteTagCommit,
  toggleEntityScope,
  setActiveGroupItem,
  addDialogueCard,
  updateDialogueCard,
  deleteDialogueCard,
  findBookDialogueProfile,
  getBookDialogueSuggestions,
  getBookCharacterTags,
  findCharacterEntity,
  getGroupOrderedItems,
  resolveCharacterAtChapter,
  upsertEntityMilestone,
  deleteEntityMilestone,
  getRelationMilestonesForPair,
  getAllGroupRelationTimelines,
  getAllGroupCharacterTimelines,
  upsertRelationMilestone,
  deleteRelationMilestone,
  upsertRelationPreset,
  deleteRelationPreset,
  upsertSpeechStylePreset,
  deleteSpeechStylePreset,
  resetDefaultDialoguePresets,
  runAutoScan,
  runScanSingleParagraph,
  cancelScanStream,
  clearScanJob,
  splitParagraphs,
  runTranslate,
  cancelTranslateStream,
  clearTranslateJob,
  runRetranslateParagraph,
  runRetranslateParagraphs,
  runPolishParagraph,
  runPolishParagraphs,
  cancelBatchParaJob,
  isGeminiReady,
  toggleChapterDoneStatus,
  applyFinalParagraph,
  applyFinalParagraphsBatch,
  undoFinalText,
  redoFinalText,
  addModeGroup,
  addModeItem,
  restoreFromTrash,
  checkTrashRestoreConflict,
  updatePreferences,
  flushPendingPersistence,
} from "../store.js?v=27";
import {
  esc,
  escapeRegExp,
  buildEntityMatcher,
  downloadTextFile,
  formatNovelForExport,
  parseTraitTokens,
  formatTraitTokens,
} from "../utils.js?v=27";

const LAYER_OPTIONS = [
  { id: "source", label: "📄 ต้นฉบับ" },
  { id: "tagged", label: "🏷️ หลังติด Tag & คู่สนทนา" },
  { id: "ai_raw", label: "🤖 ฉบับแปล AI" },
  { id: "final", label: "✍️ ฉบับเกลาแล้ว" },
];

const GENDER_OPTIONS = ["ไม่ระบุ", "หญิง", "ชาย"];

const ICON_PRESETS = ["👤", "🏙️", "⚔️", "💥", "🧙", "🐉", "👑", "🔮", "📜", "🏰", "🌿", "🔥", "💎", "🛡️", "🎭", "📖", "🌙", "🏷️"];

const SLIM_STEPS = [
  { num: 1, label: "วางต้นฉบับ" },
  { num: 2, label: "Tag & คู่สนทนา" },
  { num: 3, label: "แปล & เกลาสำนวน" },
  { num: 4, label: "อ่าน & ส่งออก" },
];

let editingEntityId = "";
let editingCatId = "";
let editingMilestoneId = "";
let milestonePanelOpen = false;
let editingRelMilestoneId = "";
let selectedDlgId = "";
let activeMixerKey = "";
const hiddenTagTypes = new Set(); // stores hidden categoryIds and/or "dialogue"
let stageSearchQuery = "";
let stageSearchBarVisible = false;
let stageSearchOpen = false;
let stageSearchMatchIdx = 0;
let stageSearchPendingNearest = false;
let stageSearchHasJumped = false;
let showPolishBar = false;
let showExportPanel = false;
let modelMenuOpen = false;
let tagStudioSearch = "";
let tagStudioCatFilter = "all";
let tagStudioTab = "list"; // "list" | "commits" | "cats"
let tagCommitSourceFilter = "";
let tagDrawerOpen = false;
let catFormOpen = false;
let dlgStudioSearch = "";
let dlgStudioTab = "cards"; // "cards" | "timeline" | "presets"
let timelineSubTab = "relations"; // "relations" | "characters"
let tlRelFormOpen = false;
let editingTlRelId = "";
let tlCharFormOpen = false;
let editingTlCharTarget = null; // { entityId, ownerItemId, milestoneId }
let editingDlgId = "";
let editingRelPresetId = "";
let editingStylePresetId = "";
let relFormOpen = false;
let styleFormOpen = false;
let activeCombo = null; // { key, filter }
let exportPreset = "web_novel"; // "web_novel" | "book" | "original"
let exportSplitDialogue = true;
let exportSplitAfterDialogue = false;
let exportSkipShortQuotes = true;
let demoBannerDismissed = false;
let toastMsg = "";
let lastDeletedTrashId = "";
let lastClearedSource = null; // { itemId, text }
let pendingSkipJump = null; // { groupId, targetId }
let skipDialogBound = false;
let sourceInputTimer = null;

const SKIP_MUTE_KEY = "ai_novel_translator_skip_notice_date";

function getLocalDateKey() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function isSkipNoticeMutedToday() {
  try {
    return localStorage.getItem(SKIP_MUTE_KEY) === getLocalDateKey();
  } catch {
    return false;
  }
}

function performJumpToDoneChapter(groupId, targetItemId) {
  setActiveGroupItem(groupId, targetItemId);
  setTranslateStep(4);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function renderToastBanner(state) {
  if (!toastMsg) return "";
  const canUndoTrash =
    Boolean(lastDeletedTrashId) &&
    (state?.trash || []).some((entry) => entry.trashId === lastDeletedTrashId);
  const canUndoClear = Boolean(lastClearedSource && lastClearedSource.itemId === latestContext?.itemId);
  const canUndoFinal =
    !canUndoTrash &&
    !canUndoClear &&
    toastMsg.includes("Undo") &&
    ((latestContext?.itemData?.history || []).length > 0);
  const actionBtn = canUndoTrash
    ? `<button type="button" class="btn mini-btn inline-undo-btn" data-undo-trash-id="${esc(lastDeletedTrashId)}">↩️ เลิกทำ</button>`
    : canUndoClear
      ? `<button type="button" class="btn mini-btn inline-undo-btn" data-undo-clear-source="1">↩️ กู้คืนข้อความ</button>`
      : canUndoFinal
        ? `<button type="button" class="btn mini-btn inline-undo-btn" data-undo-final="1">↩️ ย้อนกลับ (Undo)</button>`
        : "";
  return `<div class="inline-toast ok"><span>${esc(toastMsg)}</span>${actionBtn}</div>`;
}
const POLISH_PRESETS = [
  { id: "smooth", icon: "🌸", label: "สละสลวยขึ้น", prompt: "เกลาสำนวนให้สละสลวย อ่านลื่นไหล เป็นธรรมชาติแบบนิยายไทย" },
  { id: "concise", icon: "✂️", label: "กระชับตัดคำซ้ำ", prompt: "กระชับประโยค ตัดคำซ้ำและคำฟุ่มเฟือย" },
  { id: "lively_dlg", icon: "💬", label: "บทพูดมีชีวิตชีวา", prompt: "ปรับบทพูดให้มีจังหวะเป็นธรรมชาติ มีชีวิตชีวาสมบุคลิกตัวละคร" },
  { id: "intense", icon: "🔥", label: "เข้มข้นกดดัน", prompt: "เพิ่มความเข้มข้น กดดัน และน้ำหนักอารมณ์ของฉาก" },
  { id: "sensory", icon: "🎨", label: "ภาพพจน์ชัดขึ้น", prompt: "เสริมภาพพจน์และสัมผัสให้เห็นบรรยากาศชัดเจนขึ้น" },
  { id: "soft", icon: "🌙", label: "อ่อนโยนละมุน", prompt: "ปรับน้ำเสียงให้นุ่มนวล อบอุ่น ละมุนละไมขึ้น" },
];

const selectedParas = new Set();
let lastSelectedParaAnchor = null;
const selectedPolishPresets = new Set();
let polishPending = null; // { mode: "polish" | "retranslate", promptLabel, items: [{ paraIdx, before, after, checked }] }
let polishTight = 50;
let polishMood = 50;
let polishCustom = "";

function formatParaIndices(indices) {
  const sorted = [...new Set((indices || []).map(Number).filter((n) => Number.isInteger(n) && n >= 0))].sort((a, b) => a - b);
  if (sorted.length === 0) return "—";
  if (sorted.length === 1) return `¶${sorted[0] + 1}`;
  const ranges = [];
  let start = sorted[0];
  let prev = sorted[0];
  for (let i = 1; i <= sorted.length; i++) {
    const cur = sorted[i];
    if (cur === prev + 1) {
      prev = cur;
      continue;
    }
    ranges.push(start === prev ? `¶${start + 1}` : `¶${start + 1}–¶${prev + 1}`);
    start = cur;
    prev = cur;
  }
  return `${ranges.join(", ")} (${sorted.length} ย่อหน้า)`;
}

function getSelectedTargetIndices(state, totalCount) {
  const maxIdx = Math.max(0, totalCount - 1);
  const validSel = [...selectedParas]
    .filter((n) => Number.isInteger(n) && n >= 0 && n < totalCount)
    .sort((a, b) => a - b);
  if (validSel.length > 0) return validSel;
  return [Math.min(state.translateState.activeParaIdx || 0, maxIdx)];
}

function buildCombinedPolishInstruction() {
  const parts = [];
  for (const p of POLISH_PRESETS) {
    if (selectedPolishPresets.has(p.id)) parts.push(p.prompt);
  }
  const extra = (polishCustom || "").trim();
  if (extra) parts.push(extra);
  return parts.join(" · ");
}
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

function syncActiveSearchClass(container) {
  if (!container) return;
  container.classList.toggle("has-active-search", Boolean(stageSearchBarVisible && stageSearchQuery.trim()));
}

function syncSearchHighlightsAndJump(container, shouldScroll = false) {
  if (!container) return;
  syncActiveSearchClass(container);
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
      const summary = `${dlg.speaker || "?"} → ${dlg.listener || "?"} | แทนตัวเอง: ${dlg.selfPronoun || "-"} | เรียก: ${dlg.addressTerm || "-"}${dlg.speechStyle ? ` | นิสัย: ${dlg.speechStyle}` : ""}`;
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
  const activeStep = Math.min(4, ts.activeStep || 1);
  const isSplit = ts.viewLayout !== "single";
  const entCount = (itemData.entities || []).length;
  const dlgCount = (itemData.dialogues || []).length;
  const isAuto = ts.pipelineMode === "auto";
  const busy = Boolean(state.aiBusy || state.scanningPara || state.retranslatingPara);
  const activeItem = getActiveItem(state);
  const itemId = activeItem?.id || "";
  const isDone = activeItem?.status === "done";
  const demoNotice = !demoBannerDismissed && !isGeminiReady(state) && activeStep >= 2 && activeStep <= 3;
  const cats = ts.tagCategories || [];
  const showWorkspaceControls = activeStep === 2 || activeStep === 3;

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
            📂 Import .txt / .md
            <input id="importTxtInput" type="file" accept=".txt,.md" hidden />
          </label>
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
          <button type="button" class="mini-text-btn" data-open-timeline-studio="1" title="เปิดหน้าไทม์ไลน์ความสัมพันธ์และพัฒนาการตัวละครทั้งเรื่อง">
            📈 ไทม์ไลน์
          </button>
        `
            : ""
        }
        ${
          activeStep === 2
            ? (() => {
                const sJob = state.scanJob;
                const isThisScan = sJob && sJob.itemId === itemId;
                const isScanning = isThisScan && sJob.status === "running";
                const canResumeScan =
                  isThisScan &&
                  (sJob.status === "cancelled" || sJob.status === "error") &&
                  sJob.failedOffset > 0 &&
                  sJob.failedOffset < sJob.totalTarget;
                const nextParaNum = canResumeScan ? (sJob.paraIndices?.[sJob.failedOffset] ?? sJob.failedOffset) + 1 : 0;
                return `
                  ${isScanning ? `<button type="button" class="mini-text-btn danger-text" data-cancel-scan="1">⏹️ ยกเลิกสแกน</button>` : ""}
                  ${canResumeScan ? `<button type="button" class="mini-text-btn action-primary" data-resume-scan="1" ${busy ? "disabled" : ""}>▶️ สแกนต่อ (¶${nextParaNum})</button>` : ""}
                  <button type="button" class="mini-text-btn ${canResumeScan ? "" : "action-primary"}" data-run-auto="1" ${busy ? "disabled" : ""}>${isScanning ? `⏳ ${sJob.completedCount}/${sJob.totalTarget}` : busy ? "⏳ กำลังสแกน..." : canResumeScan ? "🔄 สแกนใหม่ทั้งตอน" : isAuto ? "⚡ AI สแกน Tag" : "🔍 สแกน Tag ด้วย AI"}</button>
                `;
              })()
            : ""
        }
        ${
          activeStep === 3
            ? (() => {
                const job = state.translateJob;
                const isThisJob = job && job.itemId === itemId;
                const isRunning = isThisJob && job.status === "running";
                const canResume =
                  isThisJob &&
                  (job.status === "cancelled" || job.status === "error") &&
                  job.failedStartIndex > 0 &&
                  job.failedStartIndex < job.totalParas;
                const hasTranslation = Boolean((itemData.finalText || itemData.aiRawText || "").trim());
                const canUndo = (itemData.history || []).length > 0;
                const maxParas = Math.max(
                  splitParagraphs(itemData.sourceText).length,
                  splitParagraphs(itemData.finalText || itemData.aiRawText).length,
                  1
                );
                const validSelCount = [...selectedParas].filter((n) => n >= 0 && n < maxParas).length;
                return `
                  ${isRunning ? `<button type="button" class="mini-text-btn danger-text" data-cancel-translate="1">⏹️ ยกเลิก</button>` : ""}
                  ${canResume ? `<button type="button" class="mini-text-btn action-primary" data-resume-translate="1" ${busy ? "disabled" : ""}>▶️ แปลต่อ (¶${job.failedStartIndex + 1})</button>` : ""}
                  <button type="button" class="mini-text-btn ${canResume || hasTranslation ? "" : "action-primary"}" data-run-translate="1" ${busy ? "disabled" : ""}>${isRunning ? `⏳ ${job.completedParas}/${job.totalParas}` : busy ? "⏳ กำลังแปล..." : canResume || hasTranslation ? "🔄 แปลใหม่ทั้งตอน" : "🚀 เริ่มแปล"}</button>
                  <button type="button" class="mini-text-btn ${showPolishBar ? "active-toggle" : ""}" data-toggle-polish="1">✨ ${showPolishBar ? "ซ่อน" : "เปิด"} AI Polish Bar${!showPolishBar && validSelCount > 0 ? ` (${validSelCount})` : ""}</button>
                  ${!showPolishBar && canUndo ? `<button type="button" class="mini-text-btn" data-undo-final="1" title="ย้อนกลับคำแปลก่อนหน้า">↩ Undo</button>` : ""}
                  <button type="button" class="mini-text-btn ${isDone ? "active-toggle" : ""}" data-toggle-chapter-done="1" title="สลับสถานะตอนระหว่าง ร่าง / เสร็จแล้ว">${isDone ? "✅ เสร็จแล้ว" : "☑️ เสร็จ"}</button>
                `;
              })()
            : ""
        }
        ${
          activeStep === 4
            ? `
          <button type="button" class="mini-text-btn action-primary" data-copy-formatted="1">📋 คัดลอก</button>
          <button type="button" class="mini-text-btn" data-export-html="1">📱 .HTML</button>
          <button type="button" class="mini-text-btn" data-export-md="1">📄 .MD</button>
          <button type="button" class="mini-text-btn ${isDone ? "active-toggle" : ""}" data-toggle-chapter-done="1" title="สลับสถานะตอนระหว่าง ร่าง / เสร็จแล้ว">${isDone ? "✅ เสร็จแล้ว" : "☑️ ทำเครื่องหมายว่าเสร็จ"}</button>
          <button type="button" class="mini-text-btn ${showExportPanel ? "active-toggle" : ""}" data-toggle-export-panel="1" title="เปิด/ซ่อนตั้งค่าจัดหน้าและสรุปข้อมูลตอน">⚙️ จัดหน้า &amp; สรุป</button>
        `
            : ""
        }
      </div>
    </div>
    ${demoNotice ? `<div class="inline-toast" style="background:var(--warn-soft);border-color:transparent;"><span>🧪 กำลังทำงานใน <strong>Demo Mode</strong> — คลิกปุ่ม <strong>Gemini · Demo Mode</strong> มุมขวาบนเพื่อใส่ API Key แปลจริง</span><button type="button" class="mini-text-btn" data-dismiss-demo-banner="1" aria-label="ปิดแถบ Demo Mode">✕</button></div>` : ""}
  `;
}

function renderSourceInputStep(itemData) {
  const text = itemData.sourceText || "";
  const paraCount = splitParagraphs(text).length;
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const charCount = text.trim().length;

  return `
    ${renderToastBanner(getState())}

    <section class="card stack-col">
      <div class="card-head-row">
        <div>
          <h3>📋 วางหรือนำเข้าต้นฉบับนิยาย</h3>
          <p class="card-sub">กด <code>Cmd+V</code> / <code>Ctrl+V</code> วางเนื้อหาทั้งตอนที่นี่ได้เลย (เว้น 1 บรรทัดว่างเพื่อแบ่งย่อหน้า <code>¶1, ¶2, ...</code>) หรือกด <strong>📂 Import .txt / .md</strong> ด้านบน</p>
        </div>
        <div class="btn-row">
          <span id="srcParaChip" class="chip ok">${paraCount} ย่อหน้า</span>
          <span id="srcWordChip" class="chip">${wordCount.toLocaleString()} คำ · ${charCount.toLocaleString()} ตัวอักษร</span>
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

function renderTranslateProgressCard(state, itemId) {
  const job = state.translateJob;
  if (!job || job.itemId !== itemId) return "";
  const total = Math.max(Number(job.totalParas) || 0, 1);
  const done = Math.min(Number(job.completedParas) || 0, total);
  const pct = Math.round((done / total) * 100);
  const canResume =
    (job.status === "cancelled" || job.status === "error") &&
    job.failedStartIndex > 0 &&
    job.failedStartIndex < job.totalParas;

  let statusClass = "is-running";
  let title = `⏳ กำลังแปลชุดที่ ${job.currentBatch || 1}/${job.totalBatches || 1} (¶${(job.fromPara || 0) + 1}–${(job.toPara || 0) + 1})`;
  if (job.status === "cancelled") {
    statusClass = "is-cancelled";
    title = `⏹️ หยุดแปลชั่วคราวแล้ว — เก็บไว้ ${done}/${job.totalParas} ย่อหน้า`;
  } else if (job.status === "error") {
    statusClass = "is-error";
    title = `❌ เกิดข้อผิดพลาดในชุดที่ ${job.currentBatch || 1}/${job.totalBatches || 1}`;
  } else if (job.status === "done") {
    statusClass = "is-done";
    title = `✅ แปลครบทั้งตอน ${job.totalParas} ย่อหน้าเรียบร้อย`;
  }

  return `
    <div class="translate-progress-card is-translate-progress ${statusClass}" role="status" aria-live="polite">
      <div class="progress-head">
        <div class="progress-title-row">
          <strong>${esc(title)}</strong>
          <span class="chip">${esc(job.model || "")}</span>
          <span class="chip ${job.status === "done" ? "ok" : ""}">${done}/${job.totalParas} ย่อหน้า (${pct}%)</span>
        </div>
        <div class="btn-row">
          ${job.status === "running" ? `<button type="button" class="mini-text-btn danger-text" data-cancel-translate="1">⏹️ ยกเลิก</button>` : ""}
          ${canResume ? `<button type="button" class="btn primary mini-submit" data-resume-translate="1" ${state.aiBusy ? "disabled" : ""}>${job.status === "error" ? `🔄 ลองต่อจากชุดที่ ${job.currentBatch || 1} (¶${job.failedStartIndex + 1})` : `▶️ แปลต่อจาก ¶${job.failedStartIndex + 1}`}</button>` : ""}
          ${job.status === "cancelled" || job.status === "error" ? `<button type="button" class="btn mini-submit" data-run-translate="1" ${state.aiBusy ? "disabled" : ""}>🔄 เริ่มใหม่ทั้งตอน</button>` : ""}
          ${job.status !== "running" ? `<button type="button" class="mini-text-btn" data-dismiss-job="1" aria-label="ปิดแถบความคืบหน้า">✕</button>` : ""}
        </div>
      </div>
      <div class="progress-bar-track">
        <div class="progress-bar-fill" style="width:${pct}%"></div>
      </div>
      ${job.status === "error" && job.errorMessage ? `<small class="progress-error-msg">${esc(job.errorMessage)}</small>` : ""}
    </div>
  `;
}

function renderScanProgressCard(state, itemId) {
  const job = state.scanJob;
  if (!job || job.itemId !== itemId) return "";
  const total = Math.max(Number(job.totalTarget) || 0, 1);
  const done = Math.min(Number(job.completedCount) || 0, total);
  const pct = Math.round((done / total) * 100);
  const canResume =
    (job.status === "cancelled" || job.status === "error") &&
    job.failedOffset > 0 &&
    job.failedOffset < job.totalTarget;
  const nextParaNum = canResume ? (job.paraIndices?.[job.failedOffset] ?? job.failedOffset) + 1 : 0;

  let statusClass = "is-running";
  let title = `🔍 กำลังสแกนชุดที่ ${job.currentBatch || 1}/${job.totalBatches || 1} (¶${(job.fromPara || 0) + 1}–${(job.toPara || 0) + 1})`;
  if (job.status === "cancelled") {
    statusClass = "is-cancelled";
    title = `⏹️ หยุดสแกนชั่วคราวแล้ว — เก็บไว้ ${done}/${job.totalTarget} ย่อหน้า`;
  } else if (job.status === "error") {
    statusClass = "is-error";
    title = `❌ สแกนสะดุดในชุดที่ ${job.currentBatch || 1}/${job.totalBatches || 1}`;
  } else if (job.status === "done") {
    statusClass = "is-done";
    title = `✅ สแกนครบ ${job.totalTarget} ย่อหน้าเรียบร้อย`;
  }

  return `
    <div class="translate-progress-card is-scan-progress ${statusClass}" role="status" aria-live="polite">
      <div class="progress-head">
        <div class="progress-title-row">
          <strong>${esc(title)}</strong>
          <span class="chip">${esc(job.model || "")}</span>
          <span class="chip ok">+${Number(job.addedEntities || 0)} Tag${Number(job.enrichedEntities || 0) > 0 ? ` · เติมข้อมูล ${Number(job.enrichedEntities)} ตัว` : ""} · +${Number(job.addedDialogues || 0)} บทพูด</span>
          <span class="chip ${job.status === "done" ? "ok" : ""}">${done}/${job.totalTarget} (${pct}%)</span>
        </div>
        <div class="btn-row">
          ${job.status === "running" ? `<button type="button" class="mini-text-btn danger-text" data-cancel-scan="1">⏹️ ยกเลิก</button>` : ""}
          ${canResume ? `<button type="button" class="btn primary mini-submit" data-resume-scan="1" ${state.aiBusy ? "disabled" : ""}>▶️ สแกนต่อจาก ¶${nextParaNum}</button>` : ""}
          ${job.status === "cancelled" || job.status === "error" ? `<button type="button" class="btn mini-submit" data-run-auto="1" ${state.aiBusy ? "disabled" : ""}>🔄 สแกนใหม่ทั้งตอน</button>` : ""}
          ${job.status !== "running" ? `<button type="button" class="mini-text-btn" data-dismiss-scan-job="1" aria-label="ปิดแถบความคืบหน้าการสแกน">✕</button>` : ""}
        </div>
      </div>
      <div class="progress-bar-track">
        <div class="progress-bar-fill" style="width:${pct}%"></div>
      </div>
      ${job.status === "error" && job.errorMessage ? `<small class="progress-error-msg">${esc(job.errorMessage)}</small>` : ""}
    </div>
  `;
}

function renderParagraphWorkspace(state, itemData, { editableSource = false, editableFinal = false, allowLayerSwitch = false, allowRetranslate = false, allowParaSelect = false, allowParaScan = false, itemId = "" } = {}) {
  const ts = state.translateState;
  const isSplit = ts.viewLayout !== "single";
  const cats = ts.tagCategories;
  const tagCtx = createTagRenderContext(itemData, cats, ts.compactTags);
  const srcParas = splitParagraphs(itemData.sourceText);
  const retransState = state.retranslatingPara;
  const scanParaState = state.scanningPara;
  const canSelect = allowParaSelect || allowRetranslate;
  const isAnyBusy = Boolean(state.aiBusy || retransState || scanParaState);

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
      const isMultiSel = canSelect && selectedParas.has(idx);
      const isThisRetrans = retransState && retransState.itemId === itemId && retransState.paraIdx === idx;
      const isThisScanning = scanParaState && scanParaState.itemId === itemId && scanParaState.paraIdx === idx;
      const hasSrc = Boolean(srcParas[idx]);
      return `
        <div class="para-row split-windows center-rail-grid ${isAct ? "active" : ""} ${isMultiSel ? "is-multi-selected" : ""} ${isLast ? "is-last" : ""}" data-para="${idx}">
          <div class="para-cell pane-left">
            ${renderCellContent(ts.leftLayer, lText, tagCtx, idx, editableSource || (editableFinal && ts.leftLayer === "final"))}
          </div>
          <div class="para-center-rail">
            ${
              canSelect
                ? `<button type="button" class="para-num para-select-btn ${isMultiSel ? "is-selected" : ""}" data-select-para="${idx}" aria-pressed="${isMultiSel}" title="คลิกเลือก/ยกเลิก ¶${idx + 1} · Shift+คลิก เลือกเป็นช่วง">${isMultiSel ? `✓ ¶${idx + 1}` : `¶${idx + 1}`}</button>`
                : `<span class="para-num">¶${idx + 1}</span>`
            }
            ${
              allowParaScan && hasSrc
                ? `<button type="button" class="para-retrans-btn para-scan-btn ${isThisScanning ? "is-busy" : ""}" data-scan-para="${idx}" title="สแกน Tag & คู่สนทนาเฉพาะย่อหน้า ¶${idx + 1}" aria-label="สแกนย่อหน้า ¶${idx + 1}" ${isAnyBusy ? "disabled" : ""}>${isThisScanning ? "⏳" : "🔍"}</button>`
                : ""
            }
            ${
              allowRetranslate && hasSrc
                ? `<button type="button" class="para-retrans-btn ${isThisRetrans ? "is-busy" : ""}" data-retrans-para="${idx}" title="แปลใหม่เฉพาะย่อหน้า ¶${idx + 1} จากต้นฉบับ" aria-label="แปลใหม่ย่อหน้า ¶${idx + 1}" ${isAnyBusy ? "disabled" : ""}>${isThisRetrans ? "⏳" : "🔄"}</button>`
                : ""
            }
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
    const isMultiSel = canSelect && selectedParas.has(idx);
    const isThisRetrans = retransState && retransState.itemId === itemId && retransState.paraIdx === idx;
    const isThisScanning = scanParaState && scanParaState.itemId === itemId && scanParaState.paraIdx === idx;
    const hasSrc = Boolean(srcParas[idx]);
    return `
      <div class="para-row single ${isAct ? "active" : ""} ${isMultiSel ? "is-multi-selected" : ""}" data-para="${idx}">
        <div class="para-num-col">
          ${
            canSelect
              ? `<button type="button" class="para-num para-select-btn ${isMultiSel ? "is-selected" : ""}" data-select-para="${idx}" aria-pressed="${isMultiSel}" title="คลิกเลือก/ยกเลิก ¶${idx + 1} · Shift+คลิก เลือกเป็นช่วง">${isMultiSel ? `✓ ¶${idx + 1}` : `¶${idx + 1}`}</button>`
              : `<div class="para-num">¶${idx + 1}</div>`
          }
          ${allowLayerSwitch ? `<button type="button" class="para-swap-inline" data-para-swap="${idx}" title="${esc(swapHint)}" aria-label="${esc(swapHint)}">⇄</button>` : ""}
          ${
            allowParaScan && hasSrc
              ? `<button type="button" class="para-retrans-btn para-scan-btn ${isThisScanning ? "is-busy" : ""}" data-scan-para="${idx}" title="สแกน Tag & คู่สนทนาเฉพาะย่อหน้า ¶${idx + 1}" aria-label="สแกนย่อหน้า ¶${idx + 1}" ${isAnyBusy ? "disabled" : ""}>${isThisScanning ? "⏳" : "🔍"}</button>`
              : ""
          }
          ${
            allowRetranslate && hasSrc
              ? `<button type="button" class="para-retrans-btn ${isThisRetrans ? "is-busy" : ""}" data-retrans-para="${idx}" title="แปลใหม่เฉพาะย่อหน้า ¶${idx + 1} จากต้นฉบับ" aria-label="แปลใหม่ย่อหน้า ¶${idx + 1}" ${isAnyBusy ? "disabled" : ""}>${isThisRetrans ? "⏳" : "🔄"}</button>`
              : ""
          }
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

function renderBatchParaProgress(state, itemId) {
  const job = state.batchParaJob;
  if (!job || job.itemId !== itemId || job.status !== "running") return "";
  const pct = job.total > 0 ? Math.min(100, Math.round((job.completed / job.total) * 100)) : 0;
  const label = job.mode === "retranslate" ? "แปลใหม่" : "เกลาสำนวน";
  return `
    <div class="batch-para-progress">
      <div class="progress-head">
        <div class="progress-title-row">
          <span>⏳ กำลัง${label} ชุด <strong>${job.currentChunk}/${job.totalChunks}</strong></span>
          <span class="chip accent">${job.completed}/${job.total} ย่อหน้า (${pct}%)</span>
        </div>
        <button type="button" class="mini-text-btn danger-text" data-cancel-batch-para="1">⏹️ ยกเลิก</button>
      </div>
      <div class="progress-bar-track">
        <div class="progress-bar-fill" style="width:${pct}%"></div>
      </div>
    </div>
  `;
}

function renderPolishDiffPreview(pending) {
  if (!pending || !Array.isArray(pending.items) || pending.items.length === 0) return "";
  const items = pending.items;
  const checkedCount = items.filter((it) => it.checked).length;
  const isRetrans = pending.mode === "retranslate";
  const afterTitle = isRetrans ? "ฉบับแปลใหม่" : "หลัง AI ปรับให้";

  if (items.length === 1) {
    const it = items[0];
    return `
      <div class="diff-preview">
        <div class="diff-col before">
          <strong>ก่อนแก้ (¶${it.paraIdx + 1})</strong>
          <p>${esc(it.before)}</p>
        </div>
        <div class="diff-col after">
          <strong>${afterTitle} (${esc(pending.promptLabel)})</strong>
          <p>${esc(it.after)}</p>
        </div>
      </div>
      <div class="btn-row end">
        <button type="button" class="btn ghost" data-cancel-polish="1">ยกเลิก</button>
        <button type="button" class="btn primary" data-accept-polish="1">✓ ใช้ฉบับนี้กับย่อหน้า ¶${it.paraIdx + 1}</button>
      </div>
    `;
  }

  return `
    <div class="diff-batch-wrap">
      <div class="diff-batch-head">
        <div>
          <strong>📋 ผลลัพธ์${isRetrans ? "แปลใหม่" : "เกลาสำนวน"} (${checkedCount}/${items.length} ย่อหน้าที่เลือก)</strong>
          <small class="muted-hint" style="display:block;">${esc(pending.promptLabel)}</small>
        </div>
        <div class="btn-row">
          <button type="button" class="mini-text-btn" data-diff-check-all="1">ติ๊กทั้งหมด</button>
          <button type="button" class="mini-text-btn" data-diff-check-all="0">เอาออกทั้งหมด</button>
        </div>
      </div>
      <div class="diff-batch-list">
        ${items
          .map((it, i) => {
            const changed = String(it.before || "").trim() !== String(it.after || "").trim();
            return `
              <div class="diff-batch-item ${it.checked ? "" : "is-unchecked"}">
                <label class="diff-item-check">
                  <input type="checkbox" data-diff-toggle="${i}" ${it.checked ? "checked" : ""} />
                  <strong>¶${it.paraIdx + 1}</strong>
                  <span class="chip ${changed ? "ok" : ""}">${changed ? "มีการปรับ" : "เหมือนเดิม"}</span>
                </label>
                <div class="diff-preview">
                  <div class="diff-col before">
                    <strong>ก่อนแก้</strong>
                    <p>${esc(it.before || "(ว่าง)")}</p>
                  </div>
                  <div class="diff-col after">
                    <strong>${afterTitle}</strong>
                    <p>${esc(it.after)}</p>
                  </div>
                </div>
              </div>
            `;
          })
          .join("")}
      </div>
      <div class="btn-row end">
        <button type="button" class="btn ghost" data-cancel-polish="1">ยกเลิก</button>
        <button type="button" class="btn primary" data-accept-polish="1" ${checkedCount === 0 ? "disabled" : ""}>✓ นำไปใช้ (${checkedCount} ย่อหน้า · Undo 1 ทีคืนทั้งชุด)</button>
      </div>
    </div>
  `;
}

function renderMultiSelectBar(state, itemId, activeStep, itemData) {
  if (selectedParas.size === 0) return "";
  if (activeStep === 3 && showPolishBar) return "";
  const totalCount = Math.max(
    splitParagraphs(itemData.sourceText).length,
    splitParagraphs(itemData.finalText || itemData.aiRawText).length,
    1
  );
  const selList = [...selectedParas].filter((n) => n >= 0 && n < totalCount).sort((a, b) => a - b);
  if (selList.length === 0) return "";
  const isBusy = Boolean(state.aiBusy || state.retranslatingPara || state.scanningPara);
  return `
    <div class="multi-select-bar">
      <div class="btn-row" style="flex-wrap:wrap;gap:6px;">
        <span class="chip accent">✓ เลือกแล้ว ${formatParaIndices(selList)}</span>
        <small class="muted-hint">Shift+คลิกเลข ¶ เพื่อเลือกเป็นช่วง</small>
      </div>
      <div class="btn-row" style="flex-wrap:wrap;gap:6px;">
        ${
          activeStep === 2
            ? `<button type="button" class="btn primary mini-submit" data-scan-selected="1" ${isBusy ? "disabled" : ""}>🔍 สแกน Tag &amp; คู่สนทนา (${selList.length} ย่อหน้า)</button>`
            : `
              <button type="button" class="btn primary mini-submit" data-toggle-polish="1">✨ เปิด AI Polish Bar</button>
              <button type="button" class="btn mini-submit" data-retrans-selected="1" ${isBusy ? "disabled" : ""}>🔄 แปลใหม่ (${selList.length} ย่อหน้า)</button>
            `
        }
        <button type="button" class="mini-text-btn" data-clear-para-select="1">✕ ล้างที่เลือก</button>
      </div>
    </div>
  `;
}

function renderPolishPanel(state, itemData, itemId = "") {
  const paras = splitParagraphs(itemData.finalText || itemData.aiRawText);
  const srcParas = splitParagraphs(itemData.sourceText);
  const totalCount = Math.max(paras.length, srcParas.length, 1);
  const targetIndices = getSelectedTargetIndices(state, totalCount);
  const targetLabel = formatParaIndices(targetIndices);
  const canUndo = (itemData.history || []).length > 0;
  const canRedo = (itemData.redoStack || []).length > 0;
  const isBusy = Boolean(state.aiBusy || state.retranslatingPara);
  const isBatchRunning = state.batchParaJob?.itemId === itemId && state.batchParaJob.status === "running";
  const singleRetransBusy = targetIndices.length === 1 && state.retranslatingPara?.paraIdx === targetIndices[0];
  const selCount = [...selectedParas].filter((n) => n >= 0 && n < totalCount).length;

  return `
    <div class="card polish-bar">
      <div class="card-head-row">
        <div>
          <h3>✨ AI Polish Bar — จูนสไตล์ <code>${esc(targetLabel)}</code></h3>
          <p class="card-sub">คลิกเลข <strong>¶</strong> เพื่อเลือกหลายย่อหน้า · <strong>Shift+คลิก</strong> เลือกเป็นช่วง · กด Undo 1 ทีคืนทั้งชุด</p>
        </div>
        <div class="btn-row" style="flex-wrap:wrap;">
          <button type="button" class="mini-text-btn" data-select-next5="1" title="เลือก 5 ย่อหน้าต่อเนื่องจากตำแหน่งปัจจุบัน">+ เลือก 5 ย่อหน้า</button>
          ${selCount > 0 ? `<button type="button" class="mini-text-btn" data-clear-para-select="1">✕ ล้างที่เลือก (${selCount})</button>` : ""}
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

      <div class="btn-row" style="flex-wrap:wrap;gap:6px;" role="group" aria-label="เลือกผสมสไตล์การเกลาสำนวนได้หลายอัน">
        ${POLISH_PRESETS.map((p) => {
          const isOn = selectedPolishPresets.has(p.id);
          return `<button type="button" class="polish-chip-btn ${isOn ? "active" : ""}" data-polish-preset="${esc(p.id)}" aria-pressed="${isOn}">${isOn ? "✓ " : ""}${p.icon} ${esc(p.label)}</button>`;
        }).join("")}
      </div>

      <div class="form-row-polish">
        <input id="polishCustomInput" type="text" class="input" placeholder="สั่งปรับเพิ่มอิสระ เช่น เพิ่มจังหวะอารมณ์ตอนท้าย (ผสมกับชิปด้านบนได้)..." value="${esc(polishCustom)}" />
        <button type="button" class="btn" data-retrans-selected="1" ${isBusy ? "disabled" : ""} title="แปลย่อหน้าที่เลือกใหม่จากต้นฉบับโดยใช้ Tag + Core/Hat ปัจจุบัน">${singleRetransBusy ? "⏳ กำลังแปลใหม่..." : targetIndices.length > 1 ? `🔄 แปลใหม่ ${targetIndices.length} ย่อหน้า` : `🔄 แปลใหม่ ¶${targetIndices[0] + 1}`}</button>
        <button type="button" class="btn primary" data-run-polish="1" ${isBusy ? "disabled" : ""}>${isBatchRunning ? "⏳ กำลังประมวลผล..." : targetIndices.length > 1 ? `✨ สั่ง AI ปรับ ${targetIndices.length} ย่อหน้า` : `✨ สั่ง AI ปรับย่อหน้า ¶${targetIndices[0] + 1}`}</button>
      </div>

      ${isBatchRunning ? renderBatchParaProgress(state, itemId) : ""}
      ${renderPolishDiffPreview(polishPending)}
    </div>
  `;
}

function findAdjacentDoneChapter(group, currentItemId, direction) {
  const items = group?.items || [];
  const curIdx = items.findIndex((i) => i.id === currentItemId);
  if (curIdx < 0) return null;
  const skipped = [];
  for (let i = curIdx + direction; i >= 0 && i < items.length; i += direction) {
    const candidate = items[i];
    if (candidate.status === "done") {
      return { target: candidate, skipped };
    }
    skipped.push(candidate);
  }
  return null;
}

function getExportPrefs(state = getState()) {
  const p = state?.preferences || {};
  return {
    preset: p.defaultExportPreset || exportPreset || "web_novel",
    splitDialogue: p.exportSplitDialogue !== undefined ? Boolean(p.exportSplitDialogue) : exportSplitDialogue,
    splitAfterDialogue: p.exportSplitAfterDialogue !== undefined ? Boolean(p.exportSplitAfterDialogue) : exportSplitAfterDialogue,
    skipShortQuotes: p.exportSkipShortQuotes !== undefined ? Boolean(p.exportSkipShortQuotes) : exportSkipShortQuotes,
  };
}

function navigateDoneChapter(ctx, direction) {
  const s = ctx?.state || getState();
  const group = getActiveGroup(s);
  if (!group || !ctx?.itemId) return;
  const nav = findAdjacentDoneChapter(group, ctx.itemId, direction);
  if (!nav) {
    toastMsg =
      direction < 0
        ? "📖 นี่คือตอนที่เสร็จแล้วตอนแรกของเรื่องนี้"
        : "📖 นี่คือตอนที่เสร็จแล้วตอนล่าสุดของเรื่องนี้";
    rerender();
    return;
  }
  const warnSkip = s?.preferences?.warnSkipUnfinished !== false;
  if (!warnSkip || nav.skipped.length === 0 || isSkipNoticeMutedToday()) {
    performJumpToDoneChapter(group.id, nav.target.id);
    return;
  }
  const dlg = document.getElementById("skipChapterDialog");
  if (!dlg) {
    performJumpToDoneChapter(group.id, nav.target.id);
    return;
  }
  const descEl = document.getElementById("skipChapterDesc");
  const listEl = document.getElementById("skipChapterList");
  const muteEl = document.getElementById("skipNoticeMuteToday");
  if (descEl) {
    descEl.innerHTML = `กำลังข้าม <strong>${nav.skipped.length} ตอน</strong> ที่ยังไม่เสร็จ เพื่อไปเปิด <strong>${esc(nav.target.code)} · ${esc(nav.target.title)}</strong>:`;
  }
  if (listEl) {
    listEl.innerHTML = nav.skipped
      .map((s) => `<span class="chip warn">📄 ${esc(s.code || s.id)} · ${esc(s.title)}${s.meta ? ` (${esc(s.meta)})` : ""}</span>`)
      .join("");
  }
  if (muteEl) muteEl.checked = false;
  pendingSkipJump = { groupId: group.id, targetId: nav.target.id };
  dlg.showModal();
}

function renderExportStep(state, itemId, itemData) {
  const sourceFinal = itemData.finalText || itemData.aiRawText || "";
  const origCount = splitParagraphs(sourceFinal).length;
  const entCount = (itemData.entities || []).length;
  const dlgCount = (itemData.dialogues || []).length;
  const charCount = sourceFinal.trim().length;
  const expPrefs = getExportPrefs(state);
  const formatted = formatNovelForExport(sourceFinal, {
    preset: expPrefs.preset,
    splitDialogue: expPrefs.splitDialogue,
    splitAfterDialogue: expPrefs.splitAfterDialogue,
    skipShortQuotes: expPrefs.skipShortQuotes,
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

  const activeItem = getActiveItem(state);
  const activeGroup = getActiveGroup(state);
  const readerTitle = activeItem ? `${activeItem.code} · ${activeItem.title}` : itemId;
  const prevNav = findAdjacentDoneChapter(activeGroup, itemId, -1);
  const nextNav = findAdjacentDoneChapter(activeGroup, itemId, 1);
  const prevBtnLabel = prevNav
    ? `← ${prevNav.target.code} · ${prevNav.target.title}`
    : "← ไม่มีตอนก่อนหน้าที่เสร็จ";
  const nextBtnLabel = nextNav
    ? `${nextNav.target.code} · ${nextNav.target.title} →`
    : "ไม่มีตอนถัดไปที่เสร็จ →";

  return `
    ${renderToastBanner(state)}

    ${
      showExportPanel
        ? `
      <section class="card export-settings-drawer" aria-label="ตั้งค่าจัดหน้าและสรุปข้อมูลตอน">
        <div class="card-head-row" style="margin-bottom:10px;">
          <strong>⚙️ ตั้งค่าจัดหน้า &amp; สรุปข้อมูลตอน</strong>
          <button type="button" class="mini-text-btn" data-toggle-export-panel="1" aria-label="ซ่อนแผงตั้งค่า">✕ ซ่อน</button>
        </div>
        <div class="export-drawer-grid">
          <div class="stack-col" style="gap:10px;">
            <div class="field-compact">
              <label for="exportPresetSelect">รูปแบบการจัดหน้า (Smart Formatter)</label>
              <select id="exportPresetSelect" class="select">
                <option value="web_novel" ${expPrefs.preset === "web_novel" ? "selected" : ""}>📱 สไตล์เว็บนิยายไทย (ReadAWrite / Dek-D · เว้นบรรทัด)</option>
                <option value="book" ${expPrefs.preset === "book" ? "selected" : ""}>📖 สไตล์หนังสือ / อ่านมือถือ (ย่อหน้าเข้า 2 ตัวอักษร)</option>
                <option value="original" ${expPrefs.preset === "original" ? "selected" : ""}>📄 ตามย่อหน้าต้นฉบับเดิม (ไม่แตกบรรทัด)</option>
              </select>
            </div>
            ${
              expPrefs.preset !== "original"
                ? `
              <label class="checkbox-row" style="margin-bottom:0;">
                <input id="expSplitDlg" type="checkbox" ${expPrefs.splitDialogue ? "checked" : ""} />
                <span>แยกบทพูด (<code>"..."</code> / <code>「...」</code>) ขึ้นบรรทัดใหม่อัตโนมัติ</span>
              </label>
              <label class="checkbox-row" style="margin-bottom:0;">
                <input id="expSplitAfter" type="checkbox" ${expPrefs.splitAfterDialogue ? "checked" : ""} />
                <span>แยกบทบรรยายต่อท้ายบทพูดขึ้นบรรทัดใหม่ด้วย</span>
              </label>
              <label class="checkbox-row" style="margin-bottom:0;">
                <input id="expSkipShort" type="checkbox" ${expPrefs.skipShortQuotes ? "checked" : ""} />
                <span>กันพลาดคำสั้นในเครื่องหมายคำพูด (ข้ามคำสั้นกว่า 10 ตัวอักษร)</span>
              </label>
            `
                : ""
            }
          </div>

          <div class="stack-col" style="gap:10px;">
            <div class="btn-row" style="flex-wrap:wrap;gap:8px;">
              <span class="chip ok">📄 ${origCount} ย่อหน้า</span>
              <span class="chip ok">✍️ ${charCount.toLocaleString()} ตัวอักษร</span>
              <span class="chip accent">🏷️ ${entCount} คำเฉพาะ</span>
              <span class="chip accent">💬 ${dlgCount} คู่สนทนา</span>
            </div>
            ${itemData.regexReport ? `<div class="inline-toast ok" style="margin:0;">${esc(itemData.regexReport)}</div>` : ""}
            <div class="btn-row" style="flex-wrap:wrap;gap:8px;">
              <button type="button" class="btn primary" data-copy-formatted="1">📋 คัดลอกพร้อมลงเว็บ</button>
              <button type="button" class="btn" data-export-html="1">📱 โหลด .HTML</button>
              <button type="button" class="btn" data-export-md="1">📄 โหลด .MD</button>
              <button type="button" class="btn" data-export-glossary-json="1">📥 Glossary (.JSON)</button>
            </div>
          </div>
        </div>
      </section>
    `
        : ""
    }

    <section class="novel-preview-wrap full-reader">
      <div class="novel-preview-head">
        <strong>📖 ${esc(readerTitle)}</strong>
        <span class="chip ok">${origCount} ย่อหน้า → ${formatted.blocks.length} บล็อกอ่าน · ${charCount.toLocaleString()} ตัวอักษร</span>
      </div>
      <article class="novel-preview-paper full-reader preset-${esc(expPrefs.preset)}">
        <div class="novel-reader-body">
          ${previewHtml}
        </div>
      </article>
    </section>

    <div class="step-footer stage5-nav-footer">
      <button type="button" class="btn" data-nav-done-chapter="-1" ${prevNav ? "" : "disabled"} title="ไปตอนก่อนหน้าที่เสร็จแล้ว (ปุ่มลูกศร ←)">${esc(prevBtnLabel)}</button>
      <button type="button" class="btn ghost" data-step="3">✏️ ตรวจทาน &amp; เกลาสำนวน (ขั้น 3)</button>
      <button type="button" class="btn ${nextNav ? "primary" : ""}" data-nav-done-chapter="1" ${nextNav ? "" : "disabled"} title="ไปตอนถัดไปที่เสร็จแล้ว (ปุ่มลูกศร →)">${esc(nextBtnLabel)}</button>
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

  const commitAllData = getTagCommitsForGroup(state, itemId, {});
  const filteredCommitData = getTagCommitsForGroup(state, itemId, {
    sourceFilter: tagCommitSourceFilter,
    categoryFilter: tagStudioCatFilter,
    search: tagStudioSearch,
  });

  const formatCommitTime = (ts) => {
    const n = Number(ts);
    if (!Number.isFinite(n) || n <= 0) return "";
    const diffMin = Math.floor((Date.now() - n) / 60000);
    if (diffMin < 1) return "เมื่อสักครู่";
    if (diffMin < 60) return `${diffMin} นาทีที่แล้ว`;
    const diffHr = Math.floor(diffMin / 60);
    if (diffHr < 24) return `${diffHr} ชม.ที่แล้ว`;
    try {
      return new Date(n).toLocaleString("th-TH", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
    } catch {
      return "";
    }
  };

  const getTagCommitActionMeta = (action) => {
    switch (action) {
      case "create": return { label: "🌱 เพิ่มใหม่", cls: "is-create" };
      case "rename": return { label: "🔁 ทั้งเรื่อง", cls: "is-rename" };
      case "milestone": return { label: "📈 พัฒนาการ", cls: "is-milestone" };
      case "ai_scan": return { label: "⚡ AI สแกน", cls: "is-scan" };
      case "import": return { label: "📥 Import", cls: "is-import" };
      case "delete": return { label: "🗑️ ลบ", cls: "is-delete" };
      case "restore": return { label: "♻️ กู้คืน", cls: "is-restore" };
      case "revert": return { label: "↩️ ย้อนค่า", cls: "is-revert" };
      default: return { label: "✏️ แก้ไข", cls: "is-update" };
    }
  };

  const renderCommitRowHtml = (c, { compact = false } = {}) => {
    const meta = getTagCommitActionMeta(c.action);
    const cat = catMap[c.categoryId] || cats[0];
    const timeLabel = formatCommitTime(c.timestamp);
    const canRevert = Boolean(c.beforeSnapshot);
    return `
      <div class="tag-commit-row ${compact ? "is-compact" : ""}">
        <div class="tag-commit-main">
          <div class="tag-commit-top">
            <span class="tag-commit-badge ${meta.cls}">${meta.label}</span>
            <span class="studio-cat-chip" style="--tag-color:${esc(cat.color)}">${esc(cat.emoji)} ${esc(c.source)}${c.target ? ` → ${esc(c.target)}` : ""}</span>
            ${renderCommitRefBtn(c)}
            ${timeLabel ? `<small class="muted-hint">${esc(timeLabel)}</small>` : ""}
          </div>
          ${c.summary ? `<div class="tag-commit-summary">${esc(c.summary)}</div>` : ""}
          ${
            Array.isArray(c.diffs) && c.diffs.length > 0
              ? `<div class="tag-commit-diffs">${c.diffs.map((d) => `<span class="tag-diff-chip"><strong>${esc(d.field)}:</strong> ${esc(d.text)}</span>`).join("")}</div>`
              : ""
          }
          ${c.traitDelta || c.skillDelta ? `<div class="milestone-row-deltas">${c.traitDelta ? renderTraitPillsPreview(c.traitDelta, "trait") : ""}${c.skillDelta ? renderTraitPillsPreview(c.skillDelta, "skill") : ""}</div>` : ""}
        </div>
        <div class="entity-row-actions">
          ${canRevert ? `<button type="button" class="mini-text-btn" data-revert-tag-commit="${esc(c.id)}" title="ย้อนค่าของ Tag นี้กลับไปก่อนการแก้ไขรอบนี้">↩️ ย้อนค่า</button>` : ""}
          ${!compact ? `<button type="button" class="mini-text-btn danger-text" data-del-tag-commit="${esc(c.id)}" title="ลบรายการประวัตินี้">✕</button>` : ""}
        </div>
      </div>
    `;
  };

  const tableRows =
    filtered.length === 0
      ? `<div class="chapter-empty" style="padding:24px;">ไม่พบคำเฉพาะที่ตรงกับเงื่อนไข</div>`
      : filtered
          .map((e) => {
            const cat = catMap[e.categoryId] || cats[0];
            const isGroupScope = e.scope === "group";
            const scopeLabel = isGroupScope ? "🌐 ทั้งกลุ่ม" : "📄 เฉพาะตอนนี้";
            const commitCount = commitAllData.countsBySource.get(String(e.source || "").trim().toLowerCase()) || 0;
            const charResolved = e.categoryId === "char" ? resolveCharacterAtChapter(state, itemId, e) : null;
            const totalMs = charResolved?.allMilestones?.length || 0;
            const activeMs = charResolved?.activeMilestones?.length || 0;
            const stylePills = charResolved?.formattedStyle
              ? renderTraitPillsPreview(charResolved.formattedStyle, "trait")
              : "";
            const prefPills = e.categoryId === "char" && e.preferences
              ? renderTraitPillsPreview(e.preferences, "pref")
              : "";
            const pronParts = [];
            if (e.categoryId === "char") {
              if (e.defaultSelfPronoun) pronParts.push(`แทนตัว: ${e.defaultSelfPronoun}`);
              if (e.defaultParticle) pronParts.push(`หางเสียง: ${e.defaultParticle}`);
            }
            const subParts = [];
            if (e.aliases) subParts.push(`Aliases: ${e.aliases}`);
            if (e.note) subParts.push(e.note);
            return `
              <div class="studio-entity-row ${editingEntityId === e.id ? "is-editing" : ""}" style="--tag-color:${esc(cat.color)}">
                <div class="studio-row-main">
                  <div class="studio-row-head">
                    <strong>${esc(e.source)}</strong>
                    <span class="studio-row-arrow" aria-hidden="true">→</span>
                    <strong class="studio-row-target">${esc(e.target)}</strong>
                    <span class="studio-cat-chip" style="--tag-color:${esc(cat.color)}">${esc(cat.emoji)} ${esc(cat.label)}</span>
                    ${e.categoryId === "char" && e.gender && e.gender !== "ไม่ระบุ" ? `<span class="chip">${esc(e.gender)}</span>` : ""}
                    ${pronParts.length ? `<span class="chip">🗣️ ${esc(pronParts.join(" · "))}</span>` : ""}
                    ${activeMs > 0 ? `<span class="chip ok">📈 พัฒนาแล้ว (${activeMs}/${totalMs})</span>` : totalMs > 0 ? `<span class="chip">📈 ตอนหน้า (${totalMs})</span>` : ""}
                    ${commitCount > 0 ? `<button type="button" class="chip chip-btn" data-view-tag-commits="${esc(e.source)}" title="ดูประวัติ Commit ของ ${esc(e.source)}">📜 ${commitCount}</button>` : ""}
                    ${e.caseSensitive ? `<span class="chip warn">Aa</span>` : ""}
                  </div>
                  ${subParts.length ? `<div class="studio-row-sub">${subParts.map((s) => `<span>${esc(s)}</span>`).join(" · ")}</div>` : ""}
                  ${
                    stylePills || prefPills
                      ? `<div class="entity-trait-row">${stylePills}${prefPills ? `<small class="pref-mini-lbl">รสนิยม:</small>${prefPills}` : ""}</div>`
                      : ""
                  }
                </div>
                <div class="studio-row-right">
                  <button type="button" class="chip chip-btn ${isGroupScope ? "ok" : ""}" data-toggle-entity-scope="${esc(e.id)}" title="${isGroupScope ? "กำลังใช้ทั้งเรื่อง — คลิกเพื่อเปลี่ยนเป็นเฉพาะตอนนี้" : "กำลังใช้เฉพาะตอนนี้ — คลิกเพื่อขยายใช้ทั้งเรื่อง"}">${scopeLabel}</button>
                  <div class="entity-row-actions">
                    <button type="button" class="mini-text-btn" data-edit-entity="${esc(e.id)}">✏️ แก้ไข</button>
                    <button type="button" class="mini-text-btn" data-global-rename="${esc(e.id)}" title="อัปเดตคำแปลไทยนี้ให้ตรงกันทุกตอนในกลุ่ม">🔁</button>
                    <button type="button" class="mini-text-btn danger-text" data-del-entity="${esc(e.id)}" title="ลบ Tag นี้">✕</button>
                  </div>
                </div>
              </div>
            `;
          })
          .join("");

  const commitsPanelHtml = `
    <div class="tag-filter-bar">
      <button type="button" class="trash-filter-btn ${tagStudioCatFilter === "all" ? "active" : ""}" data-filter-cat="all">ทั้งหมด (${commitAllData.totalCount})</button>
      ${cats
        .map((c) => {
          const cnt = commitAllData.commits.filter((cm) => cm.categoryId === c.id).length;
          return `<button type="button" class="trash-filter-btn ${tagStudioCatFilter === c.id ? "active" : ""}" data-filter-cat="${esc(c.id)}">${esc(c.emoji)} ${esc(c.label)} (${cnt})</button>`;
        })
        .join("")}
      ${
        tagCommitSourceFilter
          ? `<button type="button" class="chip chip-btn ok" data-clear-tag-commit-source="1" title="ล้างตัวกรองคำเฉพาะ">กรองเฉพาะ: ${esc(tagCommitSourceFilter)} ✕</button>`
          : ""
      }
    </div>
    <section class="card stack-col">
      <div class="card-head-row">
        <div>
          <h3>📜 ประวัติ Commit ของ Tag ทั้งเรื่อง (${filteredCommitData.commits.length} / ${commitAllData.totalCount})</h3>
          <p class="card-sub">บันทึกเฉพาะเมื่อมีการเปลี่ยนแปลงจริง (เก็บล่าสุด 200 รายการต่อเรื่อง) · กด <strong>📍 ตอน · ¶N</strong> เพื่อกระโดดดูจุดอ้างอิง หรือ <strong>↩️ ย้อนค่า</strong> เพื่อคืนค่าก่อนแก้ได้ทันที</p>
        </div>
      </div>
      ${
        filteredCommitData.commits.length === 0
          ? `<div class="chapter-empty" style="padding:24px;">ยังไม่มีประวัติ Commit ที่ตรงกับเงื่อนไข — เมื่อเพิ่ม/แก้ไข/ลบ Tag ระบบจะบันทึก log ให้อัตโนมัติครับ</div>`
          : `<div class="tag-commit-list">${filteredCommitData.commits.map((c) => renderCommitRowHtml(c)).join("")}</div>`
      }
    </section>
  `;

  const groupOrder = getGroupOrderedItems(state, itemId);
  const currentChapterCode = groupOrder.items.find((it) => it.id === itemId)?.code || itemId;
  const editingResolved = editing && editing.categoryId === "char" ? resolveCharacterAtChapter(state, itemId, editing) : null;
  const editingMs = editingResolved?.allMilestones.find((m) => m.id === editingMilestoneId) || null;
  const showMsPanel = Boolean(editing && editing.categoryId === "char" && (milestonePanelOpen || editingMilestoneId || (editingResolved?.allMilestones?.length || 0) > 0));
  const isDrawerOpen = tagDrawerOpen || Boolean(editing);
  const isCharEditing = !editing || editing.categoryId === "char";
  const advFilledCount = editing
    ? [
        editing.aliases,
        editing.defaultSelfPronoun,
        editing.defaultParticle,
        editing.preferences,
        editing.caseSensitive,
        (editingResolved?.allMilestones?.length || 0) > 0,
      ].filter(Boolean).length
    : 0;
  const advAutoOpen = Boolean(milestonePanelOpen || editingMilestoneId);
  const showCatForm = catFormOpen || Boolean(editingCat);
  const tagTrashCount = (state.trash || []).filter((e) => e.kind === "entity" || e.kind === "tag_category").length;

  const listPanelHtml = `
    <div class="tag-filter-bar">
      <button type="button" class="trash-filter-btn ${tagStudioCatFilter === "all" ? "active" : ""}" data-filter-cat="all">ทั้งหมด (${allEntities.length})</button>
      ${cats
        .map((c) => {
          const cnt = allEntities.filter((e) => e.categoryId === c.id).length;
          return `<button type="button" class="trash-filter-btn ${tagStudioCatFilter === c.id ? "active" : ""}" data-filter-cat="${esc(c.id)}">${esc(c.emoji)} ${esc(c.label)} (${cnt})</button>`;
        })
        .join("")}
    </div>
    <div class="studio-entity-table">${tableRows}</div>
  `;

  const catsPanelHtml = `
    <section class="card stack-col">
      <div class="card-head-row">
        <div>
          <h3>⚙️ หมวด Tag &amp; กฎการแปล (${cats.length})</h3>
          <p class="card-sub">กำหนดสีป้าย ไอคอน และกฎการแปลประจำหมวดเพื่อส่งให้ AI อ่านทุกครั้ง</p>
        </div>
        <button type="button" class="btn primary mini-submit" data-toggle-cat-form="1">${catFormOpen && !editingCat ? "ปิดฟอร์ม" : "+ สร้างหมวดใหม่"}</button>
      </div>
      ${
        showCatForm
          ? `<form id="customCatForm" class="cat-edit-form preset-form">
              <div class="field-label">${editingCat ? `✏️ กำลังแก้หมวด: ${esc(editingCat.emoji)} ${esc(editingCat.label)}` : "+ สร้างหมวด Tag ใหม่"}</div>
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
                <button type="button" class="btn ghost" data-cancel-edit-cat="1">ยกเลิก</button>
                <button type="submit" class="btn primary">${editingCat ? "✓ บันทึกหมวด" : "+ เพิ่มหมวด"}</button>
              </div>
            </form>`
          : ""
      }
      <div class="cat-manager-grid">${catManagerRows}</div>
    </section>
  `;

  const drawerHtml = isDrawerOpen
    ? `
      <div class="tag-drawer-overlay" role="dialog" aria-modal="true" aria-label="${editing ? `แก้ไข Tag ${esc(editing.source)}` : "เพิ่ม Tag คำเฉพาะใหม่"}">
        <div class="tag-drawer-backdrop" data-close-tag-drawer="1"></div>
        <aside class="tag-drawer">
          <div class="tag-drawer-head">
            <div>
              <h3>${editing ? `✏️ แก้ไข Tag: ${esc(editing.source)}` : "🏷️ + เพิ่ม Tag คำเฉพาะใหม่"}</h3>
              <small class="muted-hint">${editing ? "ปรับข้อมูลหลักหรือเปิดตั้งค่าเพิ่มเติมด้านล่าง" : "กรอกคำต้นฉบับและคำแปลไทย แล้วกดบันทึก"}</small>
            </div>
            <button type="button" class="icon-btn" data-close-tag-drawer="1" aria-label="ปิดหน้าต่าง">✕</button>
          </div>
          <form id="entityForm" class="tag-drawer-form">
            <div class="tag-drawer-body stack-col">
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
                    <option value="group" ${(editing ? editing.scope === "group" : true) ? "selected" : ""}>🌐 ใช้ทั้งกลุ่ม (อัปเดตทุกตอน)</option>
                    <option value="chapter" ${editing && editing.scope === "chapter" ? "selected" : ""}>📄 เฉพาะตอนนี้</option>
                  </select>
                </div>
              </div>

              <div class="field-compact">
                <label for="entNote">บริบท / โทนการแปล (ส่งให้ AI อ่าน)</label>
                <input id="entNote" type="text" class="input" placeholder="เช่น เมืองหลวง ขุนนางเยอะ ใช้ภาษาหรูหรา / น้องสาวอาร์เธอร์" value="${editing ? esc(editing.note || "") : ""}" />
              </div>

              <div id="entCharFieldsRow" class="stack-col" style="gap:10px;" ${isCharEditing ? "" : "hidden"}>
                <div class="form-row-2">
                  <div class="field-compact">
                    <label for="entGender">เพศ (ซิงค์เข้าคู่สนทนาอัตโนมัติ)</label>
                    <select id="entGender" class="select">
                      ${GENDER_OPTIONS.map((g) => `<option value="${esc(g)}" ${(editing?.gender || "ไม่ระบุ") === g ? "selected" : ""}>${esc(g)}</option>`).join("")}
                    </select>
                  </div>
                  <div class="field-compact">
                    <label>${editing && groupOrder.currentIndex > 0 ? `แก่นนิสัย ณ ${esc(currentChapterCode)} (+มี / -ห้ามมี)` : "แก่นนิสัยตั้งต้น (+มี / -ห้ามมี)"}</label>
                    ${renderTraitMixer({ mixerKey: "tag_def_style", inputId: "entDefaultStyle", value: editing ? editingResolved?.formattedStyle || editing.defaultStyle || "" : "", placeholder: "พิมพ์ +สุขุม หรือ -พูดหยาบ...", mode: "trait" })}
                    ${
                      editing && editing.categoryId === "char" && groupOrder.currentIndex > 0
                        ? `<div class="git-commit-hint">
                            <small>🔀 แก้นิสัยใน ${esc(currentChapterCode)} = บันทึกจุดเปลี่ยนตั้งแต่ตอนนี้เป็นต้นไป (ไม่กระทบตอนก่อนหน้า)</small>
                            <label class="git-amend-chk"><input id="entAmendBase" type="checkbox" /> แก้ทับแก่นตั้งต้นตั้งแต่ตอนแรกแทน</label>
                          </div>`
                        : `<small class="field-hint-mini">พิมพ์คำเดี่ยวต่อเนื่อง · กด Enter ใส่ป้าย · คลิกสลับ + / −</small>`
                    }
                  </div>
                </div>
              </div>

              <details class="drawer-adv-details" ${advAutoOpen ? "open" : ""}>
                <summary>▸ ตั้งค่าเพิ่มเติม &amp; เส้นพัฒนาการตามตอน${advFilledCount > 0 ? ` <span class="chip ok">ตั้งค่าไว้ ${advFilledCount}</span>` : ""}</summary>
                <div class="drawer-adv-body stack-col">
                  <div class="field-compact">
                    <label for="entAliases">ชื่อเรียกอื่น / Aliases (คั่นด้วย ,)</label>
                    <input id="entAliases" type="text" class="input" placeholder="เช่น Artie, Lord Arthur" value="${editing ? esc(editing.aliases || "") : ""}" />
                  </div>

                  <div id="entCharAdvFields" class="stack-col" style="gap:10px;" ${isCharEditing ? "" : "hidden"}>
                    <div class="form-row-2">
                      <div class="field-compact">
                        <label for="entDefSelf">คำแทนตัวเองประจำตัว (ไม่บังคับ)</label>
                        <input id="entDefSelf" type="text" class="input" placeholder="ว่าง = อัตโนมัติตามนิสัย" value="${editing ? esc(editing.defaultSelfPronoun || "") : ""}" />
                      </div>
                      <div class="field-compact">
                        <label for="entDefPart">หางเสียงประจำตัว (ไม่บังคับ)</label>
                        <input id="entDefPart" type="text" class="input" placeholder="ว่าง = อัตโนมัติตามนิสัย" value="${editing ? esc(editing.defaultParticle || "") : ""}" />
                      </div>
                    </div>
                    <div class="field-compact">
                      <label>รสนิยมต่อคนอื่น (+ชอบคนแนวนี้ / -ไม่ชอบคนแนวนี้)</label>
                      ${renderTraitMixer({ mixerKey: "tag_prefs", inputId: "entPreferences", value: editing?.preferences || "", placeholder: "เช่น +อบอุ่น +พึ่งพาได้ -กดดัน...", mode: "pref" })}
                      <small class="field-hint-mini">แยกจากนิสัยการพูดของตัวเองชัดเจน เพื่อไม่ให้ AI สับสนตอนแปล</small>
                    </div>
                    ${
                      editing && editing.categoryId === "char"
                        ? `
                      <div class="milestone-panel">
                        <div class="milestone-panel-head">
                          <div class="milestone-panel-title">
                            <strong>📈 เส้นพัฒนาการตัวละครตามตอน (${editingResolved.allMilestones.length})</strong>
                            <button type="button" class="mini-text-btn" data-toggle-ms-panel="1">${showMsPanel ? "ซ่อน" : "+ เพิ่ม/ดูจุดเปลี่ยน"}</button>
                          </div>
                          <div class="milestone-live-state">
                            <small>สถานะสุทธิ ณ ตอนนี้ (<code>${esc(currentChapterCode)}</code>):</small>
                            ${editingResolved.formattedStyle ? renderTraitPillsPreview(editingResolved.formattedStyle, "trait") : `<span class="chip">ยังไม่ระบุแก่นนิสัย</span>`}
                            ${editingResolved.positiveSkills.map((sk) => `<span class="trait-pill is-skill">+ ${esc(sk)}</span>`).join("")}
                            ${editingResolved.negativeSkills.map((sk) => `<span class="trait-pill is-neg">- ${esc(sk)}</span>`).join("")}
                          </div>
                        </div>
                        ${
                          showMsPanel
                            ? `
                          <div class="milestone-list">
                            ${
                              editingResolved.allMilestones.length === 0
                                ? `<div class="chapter-empty" style="padding:10px;font-size:0.8rem;">ยังไม่มีจุดเปลี่ยน — หากตัวละครเติบโตหรือเปลี่ยนไปตั้งแต่ตอนไหน เพิ่มด้านล่างได้ครับ</div>`
                                : editingResolved.allMilestones
                                    .map((m) => {
                                      const dirMeta = getDirectionMeta(m.direction);
                                      return `
                                        <div class="milestone-row ${m.isActive ? "is-active" : "is-future"}">
                                          <div class="milestone-row-main">
                                            <div class="milestone-row-top">
                                              <span class="milestone-dir-badge ${dirMeta.cls}">${dirMeta.label}</span>
                                              <strong>ตั้งแต่ ${esc(m.chapterCode)}</strong>
                                              <span class="chip">${m.isActive ? "✓ กำลังมีผล" : "⏳ ตอนข้างหน้า"}</span>
                                              <span class="chip">${m.domain === "skill" ? "⚔️ ทักษะ" : m.domain === "both" ? "🎭+⚔️ ทั้งคู่" : "🎭 นิสัย"}</span>
                                            </div>
                                            <div class="milestone-row-deltas">
                                              ${m.traitDelta ? renderTraitPillsPreview(m.traitDelta, "trait") : ""}
                                              ${m.skillDelta ? renderTraitPillsPreview(m.skillDelta, "skill") : ""}
                                            </div>
                                            ${m.trigger ? `<small class="milestone-trigger">เหตุกระตุ้น/บริบท: ${esc(m.trigger)}</small>` : ""}
                                    ${m.autoGit ? `<div class="addon-diff-line">${renderCommitRefBtn(m)}</div>` : ""}
                                          </div>
                                          <div class="entity-row-actions">
                                            <button type="button" class="mini-text-btn" data-edit-milestone="${esc(m.id)}">แก้</button>
                                            <button type="button" class="mini-text-btn danger-text" data-del-milestone="${esc(m.id)}" data-ms-entity="${esc(editing.id)}" title="ลบจุดเปลี่ยนนี้">✕</button>
                                          </div>
                                        </div>
                                      `;
                                    })
                                    .join("")
                            }
                          </div>
                          <div class="milestone-editor-box stack-col">
                            <div class="field-label">${editingMs ? `✏️ แก้ไขจุดเปลี่ยน (${esc(editingMs.chapterCode)})` : "+ เพิ่มจุดเปลี่ยนใหม่"}</div>
                            <div class="form-row-3">
                              <div class="field-compact">
                                <label for="msFromItem">เริ่มมีผลตั้งแต่ตอน</label>
                                <select id="msFromItem" class="select">
                                  ${groupOrder.items.map((it) => `<option value="${esc(it.id)}" ${(editingMs?.fromItemId || itemId) === it.id ? "selected" : ""}>${esc(it.code || it.id)} · ${esc(it.title || "")}</option>`).join("")}
                                </select>
                              </div>
                              <div class="field-compact">
                                <label for="msDirection">ทิศทาง</label>
                                <select id="msDirection" class="select">
                                  <option value="growth" ${(editingMs?.direction || "growth") === "growth" ? "selected" : ""}>⬆️ พัฒนาขึ้น</option>
                                  <option value="regression" ${editingMs?.direction === "regression" ? "selected" : ""}>⬇️ ด้อยลง / บาดแผล</option>
                                  <option value="shift" ${editingMs?.direction === "shift" ? "selected" : ""}>🔄 เปลี่ยนแนว</option>
                                </select>
                              </div>
                              <div class="field-compact">
                                <label for="msDomain">มิติที่เปลี่ยน</label>
                                <select id="msDomain" class="select">
                                  <option value="trait" ${(editingMs?.domain || "trait") === "trait" ? "selected" : ""}>🎭 นิสัย/จิตใจ</option>
                                  <option value="skill" ${editingMs?.domain === "skill" ? "selected" : ""}>⚔️ ทักษะ/พลัง</option>
                                  <option value="both" ${editingMs?.domain === "both" ? "selected" : ""}>🎭+⚔️ ทั้งคู่</option>
                                </select>
                              </div>
                            </div>
                            <div class="form-row-2">
                              <div class="field-compact">
                                <label>นิสัยที่เปลี่ยน (+เพิ่ม / -ถอดออก)</label>
                                ${renderTraitMixer({ mixerKey: "ms_trait_delta", inputId: "msTraitDelta", value: editingMs?.traitDelta || "", placeholder: "เช่น +เด็ดเดี่ยว -ขี้อาย", mode: "trait" })}
                              </div>
                              <div class="field-compact">
                                <label>ทักษะ / สถานะที่เปลี่ยน (+ได้ / -เสีย)</label>
                                ${renderTraitMixer({ mixerKey: "ms_skill_delta", inputId: "msSkillDelta", value: editingMs?.skillDelta || "", placeholder: "เช่น +อ่านแผนที่ -บาดเจ็บแขนขวา", mode: "skill" })}
                              </div>
                            </div>
                            <div class="field-compact">
                              <label for="msTrigger">เหตุกระตุ้น / บริบท (ทำไมถึงเปลี่ยน)</label>
                              <input id="msTrigger" type="text" class="input" placeholder="เช่น รอดจากหอคอยคนเดียว / ถูกอาจารย์หักหลัง" value="${editingMs ? esc(editingMs.trigger || "") : ""}" />
                            </div>
                            <div class="btn-row end">
                              ${editingMs ? `<button type="button" class="btn ghost mini-submit" data-cancel-milestone="1">ยกเลิกแก้</button>` : ""}
                              <button type="button" class="btn primary mini-submit" data-save-milestone="${esc(editing.id)}">${editingMs ? "✓ บันทึกจุดเปลี่ยน" : "+ เพิ่มจุดเปลี่ยน"}</button>
                            </div>
                          </div>
                        `
                            : ""
                        }
                      </div>
                    `
                        : ""
                    }
                  </div>

                  <label class="checkbox-row" style="margin-bottom:0;">
                    <input id="entCaseSensitive" type="checkbox" ${editing?.caseSensitive ? "checked" : ""} />
                    <span>แยกตัวพิมพ์ใหญ่-เล็ก (<strong>Case-sensitive</strong>) — ป้องกันคำสั้นๆ ชนคำทั่วไป</span>
                  </label>
                </div>
              </details>
              ${
                editing
                  ? (() => {
                      const entCommits = getTagCommitsForGroup(state, itemId, { sourceFilter: editing.source }).commits;
                      return `
                        <details class="drawer-adv-details">
                          <summary>▸ 📜 ประวัติ Commit ของคำนี้ <span class="chip">${entCommits.length}</span></summary>
                          <div class="drawer-adv-body stack-col">
                            ${
                              entCommits.length === 0
                                ? `<small class="muted-hint">ยังไม่มีประวัติการแก้ไขสำหรับ "${esc(editing.source)}"</small>`
                                : `<div class="tag-commit-list">${entCommits.slice(0, 12).map((c) => renderCommitRowHtml(c, { compact: true })).join("")}</div>`
                            }
                          </div>
                        </details>
                      `;
                    })()
                  : ""
              }
            </div>
            <div class="tag-drawer-foot">
              <button type="button" class="btn ghost" data-close-tag-drawer="1">ยกเลิก</button>
              <button type="submit" class="btn primary">${editing ? "✓ บันทึก Tag" : "+ เพิ่ม Tag"}</button>
            </div>
          </form>
        </aside>
      </div>
    `
    : "";

  return `
    ${renderToastBanner(state)}

    <div class="tag-studio-bar">
      <div class="btn-row" style="flex-wrap:wrap;gap:8px;">
        <button type="button" class="btn" data-close-tag-studio="1">← กลับหน้าแปล</button>
        <div class="provider-switch compare-switch" role="tablist" aria-label="สลับมุมมองรายการคำเฉพาะ ประวัติ Commit และหมวด">
          <button type="button" class="mode-switch-btn ${tagStudioTab === "list" ? "active" : ""}" data-tag-sub="list" role="tab" aria-selected="${tagStudioTab === "list"}">🏷️ รายการคำเฉพาะ (${allEntities.length})</button>
          <button type="button" class="mode-switch-btn ${tagStudioTab === "commits" ? "active" : ""}" data-tag-sub="commits" role="tab" aria-selected="${tagStudioTab === "commits"}">📜 ประวัติ Commit (${commitAllData.totalCount})</button>
          <button type="button" class="mode-switch-btn ${tagStudioTab === "cats" ? "active" : ""}" data-tag-sub="cats" role="tab" aria-selected="${tagStudioTab === "cats"}">⚙️ หมวด &amp; กฎ (${cats.length})</button>
        </div>
        ${
          tagStudioTab === "list" || tagStudioTab === "commits"
            ? `<input id="tagStudioSearchInput" type="search" class="input studio-bar-search" placeholder="${tagStudioTab === "commits" ? "ค้นหาคำ / การเปลี่ยนแปลง..." : "ค้นหาคำต้นฉบับ / คำไทย / Aliases..."}" value="${esc(tagStudioSearch)}" />`
            : ""
        }
      </div>
      <div class="btn-row" style="flex-wrap:wrap;gap:6px;">
        <button type="button" class="btn" data-open-trash="tag">🗑️ ถังขยะ (${tagTrashCount})</button>
        <label class="btn" title="นำเข้าพจนานุกรมจากไฟล์ .json">
          📥 Import
          <input id="importGlossaryInput" type="file" accept=".json" hidden />
        </label>
        <button type="button" class="btn" data-export-glossary="1">📤 Export</button>
        <button type="button" class="btn primary" data-open-new-tag="1">+ เพิ่ม Tag</button>
      </div>
    </div>

    ${tagStudioTab === "cats" ? catsPanelHtml : tagStudioTab === "commits" ? commitsPanelHtml : listPanelHtml}
    ${drawerHtml}
  `;
}

function renderStepWorkspace(state, itemId, itemData) {
  const activeStep = Math.min(4, state.translateState.activeStep || 1);
  if (activeStep === 1) {
    return renderSourceInputStep(itemData);
  }
  if (activeStep === 4) {
    return renderExportStep(state, itemId, itemData);
  }

  const nextStepMeta = SLIM_STEPS.find((s) => s.num === activeStep + 1);
  const prevStepMeta = SLIM_STEPS.find((s) => s.num === activeStep - 1);
  const job = state.translateJob;
  const isThisJob = job && job.itemId === itemId;
  const showProgressCard = isThisJob && (activeStep === 3 || job.status === "running");
  const sJob = state.scanJob;
  const isThisScan = sJob && sJob.itemId === itemId;
  const showScanCard = isThisScan && (activeStep === 2 || sJob.status === "running");
  const canResumeFooter =
    activeStep === 3 &&
    isThisJob &&
    (job.status === "cancelled" || job.status === "error") &&
    job.failedStartIndex > 0 &&
    job.failedStartIndex < job.totalParas;
  const canResumeScanFooter =
    activeStep === 2 &&
    isThisScan &&
    (sJob.status === "cancelled" || sJob.status === "error") &&
    sJob.failedOffset > 0 &&
    sJob.failedOffset < sJob.totalTarget;
  const nextScanPara = canResumeScanFooter ? (sJob.paraIndices?.[sJob.failedOffset] ?? sJob.failedOffset) + 1 : 0;
  const otherScanRunning = sJob && sJob.status === "running" && sJob.itemId !== itemId;
  const otherTransRunning = job && job.status === "running" && job.itemId !== itemId;
  const otherJobBanner = otherScanRunning
    ? `<div class="inline-toast" style="background:var(--warn-soft);border-color:transparent;"><span>⏳ กำลังสแกน Tag ค้างอยู่ที่ตอนอื่น (${sJob.completedCount}/${sJob.totalTarget})</span><button type="button" class="btn mini-btn inline-undo-btn" data-cancel-scan="1">⏹️ ยกเลิกงานนั้น</button></div>`
    : otherTransRunning
      ? `<div class="inline-toast" style="background:var(--warn-soft);border-color:transparent;"><span>⏳ กำลังแปลนิยายค้างอยู่ที่ตอนอื่น (${job.completedParas}/${job.totalParas})</span><button type="button" class="btn mini-btn inline-undo-btn" data-cancel-translate="1">⏹️ ยกเลิกงานนั้น</button></div>`
      : "";

  const hasAnyProgressCard = showScanCard || showProgressCard;
  const showAutoCheckToast = Boolean(
    !hasAnyProgressCard &&
      !toastMsg &&
      activeStep === 2 &&
      state.translateState.autoCheckLog
  );
  const showRegexReportToast = Boolean(
    !hasAnyProgressCard &&
      !toastMsg &&
      activeStep === 3 &&
      itemData.regexReport
  );

  return `
    ${otherJobBanner ? otherJobBanner : hasAnyProgressCard && toastMsg && !toastMsg.startsWith("❌") && !toastMsg.startsWith("⚠️") ? "" : renderToastBanner(state)}
    ${showAutoCheckToast ? `<div class="inline-toast ok">${esc(state.translateState.autoCheckLog)}</div>` : ""}

    ${showScanCard ? renderScanProgressCard(state, itemId) : ""}
    ${showProgressCard ? renderTranslateProgressCard(state, itemId) : ""}

    ${showRegexReportToast ? `<div class="inline-toast" style="background:var(--surface);">${esc(itemData.regexReport)}</div>` : ""}

    ${activeStep === 3 && showPolishBar ? renderPolishPanel(state, itemData, itemId) : ""}
    ${renderMultiSelectBar(state, itemId, activeStep, itemData)}
    ${activeStep === 3 && !showPolishBar && state.batchParaJob?.itemId === itemId && state.batchParaJob.status === "running" ? `<div class="card" style="margin-bottom:12px;">${renderBatchParaProgress(state, itemId)}</div>` : ""}
    ${activeStep === 3 && !showPolishBar && polishPending ? `<div class="card polish-bar">${renderPolishDiffPreview(polishPending)}</div>` : ""}

    <div class="stack-col">
      ${renderParagraphWorkspace(state, itemData, {
        editableSource: true,
        editableFinal: true,
        allowLayerSwitch: activeStep === 3,
        allowRetranslate: activeStep === 3,
        allowParaSelect: activeStep === 2 || activeStep === 3,
        allowParaScan: activeStep === 2,
        itemId,
      })}
    </div>

    <div class="step-footer">
      <div>
        ${prevStepMeta ? `<button type="button" class="btn" data-step="${prevStepMeta.num}">← ขั้น ${prevStepMeta.num}: ${prevStepMeta.label}</button>` : ""}
      </div>
      <div class="btn-row">
        ${activeStep === 2 && isThisScan && sJob.status === "running" ? `<button type="button" class="btn ghost danger-text" data-cancel-scan="1">⏹️ ยกเลิกสแกน</button>` : ""}
        ${canResumeScanFooter ? `<button type="button" class="btn primary" data-resume-scan="1" ${state.aiBusy ? "disabled" : ""}>▶️ สแกนต่อ (¶${nextScanPara})</button>` : ""}
        ${activeStep === 3 && isThisJob && job.status === "running" ? `<button type="button" class="btn ghost danger-text" data-cancel-translate="1">⏹️ ยกเลิก</button>` : ""}
        ${canResumeFooter ? `<button type="button" class="btn primary" data-resume-translate="1" ${state.aiBusy ? "disabled" : ""}>▶️ แปลต่อ (¶${job.failedStartIndex + 1})</button>` : ""}
        ${activeStep === 3 ? `<button type="button" class="btn" data-run-translate="1" ${state.aiBusy ? "disabled" : ""}>${state.aiBusy ? "⏳ กำลังแปล..." : "🚀 แปลใหม่ทั้งตอน"}</button>` : ""}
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

function getRelationPresets(state) {
  return getBookDialogueSuggestions(state).relations || [];
}

function getSpeechStylePresets(state) {
  return getBookDialogueSuggestions(state).speechStyles || [];
}

function buildRelationComboItems(state) {
  return getRelationPresets(state).map((p) => {
    const descParts = [];
    if (p.self) descParts.push(`แทนตัวเอง: ${p.self}`);
    if (p.style) descParts.push(p.style);
    return {
      id: p.id,
      value: p.label,
      label: p.label,
      desc: descParts.join(" · ") || "บริบทที่บันทึกไว้",
      kind: p.isCustom ? "custom" : "preset",
    };
  });
}

function buildStyleComboItems(state) {
  return getSpeechStylePresets(state).map((p) => ({
    id: p.id,
    value: p.label,
    label: p.label,
    desc: p.desc || (p.isCustom ? "นิสัยที่เพิ่มเอง" : ""),
    kind: p.isCustom ? "custom" : "preset",
  }));
}

function buildCharacterComboItems(state, itemId) {
  return getBookCharacterTags(state, itemId).map((e) => {
    const descParts = [];
    if (e.gender && e.gender !== "ไม่ระบุ") descParts.push(e.gender);
    const resolvedStyle = resolveCharacterAtChapter(state, itemId, e)?.formattedStyle || e.defaultStyle || "";
    if (resolvedStyle) descParts.push(resolvedStyle);
    else if (e.note) descParts.push(e.note);
    return {
      id: e.id,
      value: e.source,
      label: `${e.source} → ${e.target}`,
      desc: descParts.join(" · ") || "ตัวละครในเรื่อง",
      kind: "char",
    };
  });
}

function getComboItemsByKind(state, itemId, kind) {
  if (kind === "style") return buildStyleComboItems(state);
  if (kind === "character") return buildCharacterComboItems(state, itemId);
  return buildRelationComboItems(state);
}

function renderComboDropdownHtml(items, filterText, { comboKey, comboKind, dlgId = "" }) {
  const q = String(filterText || "").trim().toLowerCase();
  const matched = q
    ? items.filter((it) => it.label.toLowerCase().includes(q) || (it.desc || "").toLowerCase().includes(q))
    : items;
  const isChar = comboKind === "character";
  const exactExists = q && items.some((it) => it.label.toLowerCase() === q || it.value.toLowerCase() === q);
  const rows = matched
    .slice(0, 10)
    .map(
      (it) => `
      <div class="combo-row">
        <button type="button" class="combo-item" role="option" data-combo-pick="${esc(it.value)}" data-combo-key="${esc(comboKey)}" data-combo-kind="${esc(comboKind)}" data-dlg-id="${esc(dlgId)}">
          <span class="combo-item-title">${it.kind === "custom" ? "★ " : it.kind === "char" ? "👤 " : ""}${esc(it.label)}</span>
          ${it.desc ? `<span class="combo-item-desc">${esc(it.desc)}</span>` : ""}
        </button>
        ${
          !isChar
            ? `<div class="combo-row-actions">
                <button type="button" class="combo-mini-btn" data-combo-edit-preset="${esc(it.id)}" data-combo-kind="${esc(comboKind)}" data-dlg-id="${esc(dlgId)}" title="แก้ไขคำนี้ในคลัง" aria-label="แก้ไข ${esc(it.label)}">✏️</button>
                <button type="button" class="combo-mini-btn danger" data-combo-del-preset="${esc(it.id)}" data-combo-kind="${esc(comboKind)}" data-combo-key="${esc(comboKey)}" data-dlg-id="${esc(dlgId)}" title="ลบคำนี้ออกจากคลัง" aria-label="ลบ ${esc(it.label)}">✕</button>
              </div>`
            : ""
        }
      </div>
    `
    )
    .join("");
  const createRow =
    !isChar && q && !exactExists
      ? `<div class="combo-row">
          <button type="button" class="combo-item is-create" role="option" data-combo-create="${esc(filterText.trim())}" data-combo-key="${esc(comboKey)}" data-combo-kind="${esc(comboKind)}" data-dlg-id="${esc(dlgId)}">
            <span class="combo-item-title">＋ เพิ่มเข้าคลัง: "${esc(filterText.trim())}"</span>
            <span class="combo-item-desc">แก้ไขหรือลบได้ภายหลังในแท็บ 🗂️ คลังความสัมพันธ์ &amp; นิสัย</span>
          </button>
        </div>`
      : "";
  return rows || createRow
    ? `${createRow}${rows}`
    : `<div class="combo-empty">${isChar ? "ไม่พบตัวละครใน Tag — พิมพ์ชื่อเองได้เลย" : "พิมพ์ข้อความใหม่ได้เลย แล้วกด Enter หรือคลิก ＋ เพิ่มเข้าคลัง"}</div>`;
}

function getDirectionMeta(dir) {
  if (dir === "regression") return { label: "⬇️ ด้อยลง", cls: "is-regression" };
  if (dir === "shift") return { label: "🔄 เปลี่ยนแนว", cls: "is-shift" };
  return { label: "⬆️ พัฒนา", cls: "is-growth" };
}

function renderCommitRefBtn(m) {
  const targetItem = m?.refItemId || m?.fromItemId || "";
  if (!targetItem) return "";
  const code = m.refChapterCode || m.chapterCode || targetItem;
  const hasPara = Number.isInteger(m.refParaIdx) && m.refParaIdx >= 0;
  const tip = m.refQuote ? `เปิดดูจุดอ้างอิง: "${m.refQuote}"` : `เปิดดูตอน ${code}`;
  return `<button type="button" class="mini-text-btn commit-ref-btn" data-jump-commit-ref="1" data-ref-item="${esc(targetItem)}" data-ref-para="${hasPara ? m.refParaIdx : 0}" title="${esc(tip)}">📍 ${esc(code)}${hasPara ? ` · ¶${m.refParaIdx + 1}` : ""}</button>`;
}

function renderTraitPillsPreview(raw, mode = "trait") {
  const tokens = parseTraitTokens(raw);
  if (!tokens.length) return "";
  return tokens
    .map((t) => {
      const cls = t.sign === "~" ? "is-clear" : t.sign === "-" ? "is-neg" : mode === "skill" ? "is-skill" : mode === "pref" ? "is-pref" : "is-pos";
      const prefix = t.sign === "~" ? "~เลิกห้าม " : t.sign === "-" ? (mode === "pref" ? "−ไม่ชอบ" : "−") : mode === "pref" ? "+ชอบ" : "+";
      return `<span class="trait-pill ${cls}">${prefix} ${esc(t.label)}</span>`;
    })
    .join("");
}

function renderTraitPillsInteractive(raw, mixerKey, mode = "trait") {
  const tokens = parseTraitTokens(raw);
  return tokens
    .map((t, idx) => {
      const cls = t.sign === "-" ? "is-neg" : mode === "skill" ? "is-skill" : mode === "pref" ? "is-pref" : "is-pos";
      const prefix = t.sign === "-" ? "−" : "+";
      return `<span class="trait-pill is-interactive ${cls}" data-mixer-pill="${esc(mixerKey)}" data-pill-idx="${idx}" title="คลิกเพื่อสลับ + / −">
        <span class="trait-pill-label">${prefix} ${esc(t.label)}</span>
        <button type="button" class="trait-pill-rm" data-mixer-rm="${esc(mixerKey)}" data-pill-idx="${idx}" aria-label="ลบ ${esc(t.label)}">×</button>
      </span>`;
    })
    .join("");
}

function renderTraitMixerDropdown(items, filterText, { mixerKey, mode = "trait" }) {
  const raw = String(filterText || "").trim();
  const sign = raw.startsWith("-") ? "-" : "+";
  const q = raw.replace(/^[+-]/, "").trim();
  const qLower = q.toLowerCase();
  const isSkill = mode === "skill";
  const matched = isSkill
    ? []
    : qLower
      ? items.filter((it) => it.label.toLowerCase().includes(qLower) || (it.desc || "").toLowerCase().includes(qLower))
      : items;
  const exactExists = !isSkill && qLower && items.some((it) => it.label.toLowerCase() === qLower);
  const signBadge = sign === "-" ? `<span class="combo-sign-neg">−</span>` : `<span class="combo-sign-pos">+</span>`;

  const rows = matched
    .slice(0, 12)
    .map(
      (it) => `
      <div class="combo-row">
        <button type="button" class="combo-item" role="option" data-mixer-pick="${esc(it.value)}" data-mixer-sign="${sign}" data-mixer-key="${esc(mixerKey)}">
          <span class="combo-item-title">${signBadge} ${it.kind === "custom" ? "★ " : ""}${esc(it.label)}</span>
          ${it.desc ? `<span class="combo-item-desc">${esc(it.desc)}</span>` : ""}
        </button>
        <div class="combo-row-actions">
          <button type="button" class="combo-mini-btn" data-combo-edit-preset="${esc(it.id)}" data-combo-kind="style" title="แก้ไขแม่สีนี้ในคลัง" aria-label="แก้ไข ${esc(it.label)}">✏️</button>
          <button type="button" class="combo-mini-btn danger" data-combo-del-preset="${esc(it.id)}" data-combo-kind="style" data-mixer-key="${esc(mixerKey)}" title="ลบแม่สีนี้ออกจากคลัง" aria-label="ลบ ${esc(it.label)}">✕</button>
        </div>
      </div>
    `
    )
    .join("");

  const createRow =
    q && !exactExists
      ? `<div class="combo-row">
          <button type="button" class="combo-item is-create" role="option" data-mixer-create="${esc(q)}" data-mixer-sign="${sign}" data-mixer-key="${esc(mixerKey)}">
            <span class="combo-item-title">${signBadge} ${isSkill ? `เพิ่มทักษะ: "${esc(q)}"` : `สร้างแม่สีใหม่: "${esc(q)}"`}</span>
            <span class="combo-item-desc">${isSkill ? "กด Enter หรือคลิกเพื่อเพิ่มเป็นป้ายสี" : "บันทึกเข้าคลังแม่สีนิสัย (แก้คำอธิบายได้ในแท็บ 🗂️ คลังความสัมพันธ์ & นิสัย)"}</span>
          </button>
        </div>`
      : "";

  return rows || createRow
    ? `${rows}${createRow}`
    : `<div class="combo-empty">${isSkill ? "พิมพ์ชื่อทักษะหรือสถานะ เช่น +อ่านแผนที่ หรือ -บาดเจ็บแขน" : "พิมพ์คำเดี่ยว (ขึ้นต้น - เพื่อห้าม) แล้วกด Enter"}</div>`;
}

function renderTraitMixer({ mixerKey, inputId = "", value = "", placeholder = "", mode = "trait", dlgId = "", fieldName = "" }) {
  const normalized = formatTraitTokens(value);
  const idAttr = inputId ? `id="${esc(inputId)}"` : "";
  const fieldAttrs = dlgId && fieldName ? `data-dlg-field="${esc(fieldName)}" data-dlg-id="${esc(dlgId)}"` : "";
  return `
    <div class="trait-mixer combo-wrap" data-trait-mixer="${esc(mixerKey)}" data-mixer-mode="${esc(mode)}" data-mixer-dlg-id="${esc(dlgId)}" data-mixer-field="${esc(fieldName)}">
      <input ${idAttr} type="hidden" class="trait-mixer-value" value="${esc(normalized)}" ${fieldAttrs} />
      <div class="trait-mixer-box">
        <div class="trait-mixer-pills">${renderTraitPillsInteractive(normalized, mixerKey, mode)}</div>
        <input type="text" class="trait-mixer-input" data-mixer-input="${esc(mixerKey)}" placeholder="${esc(placeholder)}" autocomplete="off" />
      </div>
      <div class="combo-dropdown" role="listbox" hidden></div>
    </div>
  `;
}

function syncTraitMixerDom(wrap, nextFormatted, ctxItemId, { refocus = true, triggerStore = true } = {}) {
  const mixerKey = wrap.dataset.traitMixer;
  const mode = wrap.dataset.mixerMode || "trait";
  const dlgId = wrap.dataset.mixerDlgId || "";
  const fieldName = wrap.dataset.mixerField || "";
  const valEl = wrap.querySelector(".trait-mixer-value");
  const pillsEl = wrap.querySelector(".trait-mixer-pills");
  const inputEl = wrap.querySelector(".trait-mixer-input");
  const dd = wrap.querySelector(".combo-dropdown");
  if (valEl) valEl.value = nextFormatted;
  if (pillsEl) pillsEl.innerHTML = renderTraitPillsInteractive(nextFormatted, mixerKey, mode);
  if (inputEl) inputEl.value = "";
  if (dd) {
    dd.hidden = true;
    dd.innerHTML = "";
  }
  if (activeMixerKey === mixerKey) activeMixerKey = "";

  if (triggerStore && dlgId && fieldName && ctxItemId) {
    updateDialogueCard(ctxItemId, dlgId, { [fieldName]: nextFormatted });
    if (refocus) {
      requestAnimationFrame(() => {
        const ref = initializedForContainer?.querySelector(`[data-mixer-input="${CSS.escape(mixerKey)}"]`);
        if (ref) ref.focus();
      });
    }
    return;
  }
  if (refocus && inputEl) inputEl.focus();
}

function addTokenToTraitMixer(wrap, sign, label, ctxItemId, { createPreset = false } = {}) {
  const cleanLabel = String(label || "").trim().replace(/^[+-]\s*/, "");
  if (!cleanLabel) return;
  const mode = wrap.dataset.mixerMode || "trait";
  if (createPreset && mode !== "skill") {
    upsertSpeechStylePreset({ label: cleanLabel, desc: "" }, { silent: true });
    toastMsg = `✅ สร้างแม่สี "${cleanLabel}" เข้าคลังแล้ว`;
  }
  const valEl = wrap.querySelector(".trait-mixer-value");
  const current = parseTraitTokens(valEl?.value || "");
  current.push({ sign: sign === "-" ? "-" : "+", label: cleanLabel });
  syncTraitMixerDom(wrap, formatTraitTokens(current), ctxItemId, { refocus: true, triggerStore: true });
}

function toggleTokenInTraitMixer(wrap, idx, ctxItemId) {
  const valEl = wrap.querySelector(".trait-mixer-value");
  const current = parseTraitTokens(valEl?.value || "");
  if (!current[idx]) return;
  current[idx] = { ...current[idx], sign: current[idx].sign === "-" ? "+" : "-" };
  syncTraitMixerDom(wrap, formatTraitTokens(current), ctxItemId, { refocus: true, triggerStore: true });
}

function removeTokenInTraitMixer(wrap, idx, ctxItemId) {
  const valEl = wrap.querySelector(".trait-mixer-value");
  const current = parseTraitTokens(valEl?.value || "");
  if (idx < 0 || idx >= current.length) return;
  current.splice(idx, 1);
  syncTraitMixerDom(wrap, formatTraitTokens(current), ctxItemId, { refocus: true, triggerStore: true });
}

function commitTraitMixerInput(wrap, inputEl, ctxItemId) {
  const raw = String(inputEl?.value || "").trim();
  if (!raw) return false;
  const mode = wrap.dataset.mixerMode || "trait";
  const sign = raw.startsWith("-") ? "-" : "+";
  const q = raw.replace(/^[+-]/, "").trim();
  if (!q) return false;
  if (mode === "skill") {
    addTokenToTraitMixer(wrap, sign, q, ctxItemId, { createPreset: false });
    return true;
  }
  const items = buildStyleComboItems(getState());
  const exact = items.find((it) => it.label.toLowerCase() === q.toLowerCase());
  if (exact) {
    addTokenToTraitMixer(wrap, sign, exact.value, ctxItemId, { createPreset: false });
    return true;
  }
  const prefixMatch = items.find((it) => it.label.toLowerCase().startsWith(q.toLowerCase()));
  if (prefixMatch && q.length >= 2) {
    addTokenToTraitMixer(wrap, sign, prefixMatch.value, ctxItemId, { createPreset: false });
    return true;
  }
  addTokenToTraitMixer(wrap, sign, q, ctxItemId, { createPreset: true });
  return true;
}

function setMixerInPopover(wrap, value) {
  if (!wrap) return;
  const norm = formatTraitTokens(value);
  const valEl = wrap.querySelector(".trait-mixer-value");
  const pillsEl = wrap.querySelector(".trait-mixer-pills");
  if (valEl) valEl.value = norm;
  if (pillsEl) pillsEl.innerHTML = renderTraitPillsInteractive(norm, wrap.dataset.traitMixer, wrap.dataset.mixerMode || "trait");
}

function attachTraitMixerHandlers(rootEl, getItemId, { onEditPreset } = {}) {
  rootEl.addEventListener("mousedown", (event) => {
    const rmBtn = event.target.closest("[data-mixer-rm]");
    if (rmBtn) {
      event.preventDefault();
      event.stopImmediatePropagation();
      event.stopPropagation();
      const wrap = rmBtn.closest("[data-trait-mixer]");
      if (wrap) removeTokenInTraitMixer(wrap, Number(rmBtn.dataset.pillIdx), getItemId());
      return;
    }

    const pillBtn = event.target.closest("[data-mixer-pill]");
    if (pillBtn) {
      event.preventDefault();
      event.stopImmediatePropagation();
      event.stopPropagation();
      const wrap = pillBtn.closest("[data-trait-mixer]");
      if (wrap) toggleTokenInTraitMixer(wrap, Number(pillBtn.dataset.pillIdx), getItemId());
      return;
    }

    const pickBtn = event.target.closest("[data-mixer-pick]");
    if (pickBtn) {
      event.preventDefault();
      event.stopImmediatePropagation();
      event.stopPropagation();
      const wrap = pickBtn.closest("[data-trait-mixer]");
      if (wrap) addTokenToTraitMixer(wrap, pickBtn.dataset.mixerSign, pickBtn.dataset.mixerPick, getItemId(), { createPreset: false });
      return;
    }

    const createBtn = event.target.closest("[data-mixer-create]");
    if (createBtn) {
      event.preventDefault();
      event.stopImmediatePropagation();
      event.stopPropagation();
      const wrap = createBtn.closest("[data-trait-mixer]");
      if (wrap) addTokenToTraitMixer(wrap, createBtn.dataset.mixerSign, createBtn.dataset.mixerCreate, getItemId(), { createPreset: true });
      return;
    }

    const box = event.target.closest(".trait-mixer-box");
    if (box && !event.target.closest(".trait-mixer-input")) {
      event.preventDefault();
      box.querySelector(".trait-mixer-input")?.focus();
      return;
    }

    const delPreset = event.target.closest("[data-combo-del-preset][data-mixer-key]");
    if (delPreset && onEditPreset) {
      event.preventDefault();
      event.stopImmediatePropagation();
      event.stopPropagation();
      const wrap = delPreset.closest("[data-trait-mixer]");
      deleteSpeechStylePreset(delPreset.dataset.comboDelPreset, { silent: true });
      toastMsg = "🗑️ ลบแม่สีออกจากคลังแล้ว";
      if (wrap) {
        const dd = wrap.querySelector(".combo-dropdown");
        const inputEl = wrap.querySelector(".trait-mixer-input");
        if (dd) {
          dd.innerHTML = renderTraitMixerDropdown(buildStyleComboItems(getState()), inputEl?.value || "", {
            mixerKey: wrap.dataset.traitMixer,
            mode: wrap.dataset.mixerMode || "trait",
          });
          dd.hidden = false;
        }
      }
    }
  });

  rootEl.addEventListener("focusin", (event) => {
    const inputEl = event.target.closest("[data-mixer-input]");
    if (!inputEl) return;
    const wrap = inputEl.closest("[data-trait-mixer]");
    if (!wrap) return;
    activeMixerKey = wrap.dataset.traitMixer;
    activeCombo = null;
    const dd = wrap.querySelector(".combo-dropdown");
    if (dd) {
      dd.innerHTML = renderTraitMixerDropdown(buildStyleComboItems(getState()), inputEl.value, {
        mixerKey: wrap.dataset.traitMixer,
        mode: wrap.dataset.mixerMode || "trait",
      });
      dd.hidden = false;
    }
  });

  rootEl.addEventListener("input", (event) => {
    const inputEl = event.target.closest("[data-mixer-input]");
    if (!inputEl) return;
    const wrap = inputEl.closest("[data-trait-mixer]");
    if (!wrap) return;
    activeMixerKey = wrap.dataset.traitMixer;
    if (inputEl.value.includes(",")) {
      const mixerKey = wrap.dataset.traitMixer;
      const mode = wrap.dataset.mixerMode || "trait";
      const parts = inputEl.value.split(",");
      const last = parts.pop() || "";
      const valEl = wrap.querySelector(".trait-mixer-value");
      const current = parseTraitTokens(valEl?.value || "");
      const existingLabels = new Set(buildStyleComboItems(getState()).map((it) => it.label.toLowerCase()));
      let createdAny = false;
      for (const p of parts) {
        const t = p.trim();
        if (!t) continue;
        const sign = t.startsWith("-") ? "-" : "+";
        const cleanLabel = t.replace(/^[+-]\s*/, "").trim();
        if (!cleanLabel) continue;
        if (mode !== "skill" && !existingLabels.has(cleanLabel.toLowerCase())) {
          upsertSpeechStylePreset({ label: cleanLabel, desc: "" }, { silent: true });
          existingLabels.add(cleanLabel.toLowerCase());
          createdAny = true;
        }
        current.push({ sign, label: cleanLabel });
      }
      if (createdAny) toastMsg = "✅ สร้างแม่สีใหม่เข้าคลังแล้ว";
      syncTraitMixerDom(wrap, formatTraitTokens(current), getItemId(), { refocus: true, triggerStore: true });
      requestAnimationFrame(() => {
        const liveInput = rootEl.querySelector(`[data-mixer-input="${CSS.escape(mixerKey)}"]`);
        if (liveInput) liveInput.value = last;
      });
      return;
    }
    const dd = wrap.querySelector(".combo-dropdown");
    if (dd) {
      dd.innerHTML = renderTraitMixerDropdown(buildStyleComboItems(getState()), inputEl.value, {
        mixerKey: wrap.dataset.traitMixer,
        mode: wrap.dataset.mixerMode || "trait",
      });
      dd.hidden = false;
    }
  });

  rootEl.addEventListener("keydown", (event) => {
    const inputEl = event.target.closest("[data-mixer-input]");
    if (!inputEl) return;
    const wrap = inputEl.closest("[data-trait-mixer]");
    if (!wrap) return;
    if (event.key === "Enter") {
      if (inputEl.value.trim()) {
        event.preventDefault();
        event.stopPropagation();
        commitTraitMixerInput(wrap, inputEl, getItemId());
      }
      return;
    }
    if (event.key === "Backspace" && !inputEl.value) {
      const valEl = wrap.querySelector(".trait-mixer-value");
      const current = parseTraitTokens(valEl?.value || "");
      if (current.length > 0) {
        event.preventDefault();
        removeTokenInTraitMixer(wrap, current.length - 1, getItemId());
      }
      return;
    }
    if (event.key === "Escape") {
      const dd = wrap.querySelector(".combo-dropdown");
      if (dd && !dd.hidden) {
        event.stopImmediatePropagation();
        event.stopPropagation();
        dd.hidden = true;
      }
      activeMixerKey = "";
    }
  });

  rootEl.addEventListener("focusout", (event) => {
    const inputEl = event.target.closest("[data-mixer-input]");
    if (!inputEl) return;
    const wrap = inputEl.closest("[data-trait-mixer]");
    if (!wrap) return;
    const key = wrap.dataset.traitMixer;
    setTimeout(() => {
      if (activeMixerKey === key) {
        activeMixerKey = "";
        const dd = wrap.querySelector(".combo-dropdown");
        if (dd) dd.hidden = true;
      }
    }, 150);
  });
}

function renderSmartCombobox({ comboKey, comboKind, value = "", placeholder = "", fieldName = "", dlgId = "", inputId = "", items = [] }) {
  const isOpen = activeCombo?.key === comboKey;
  const filterText = isOpen ? activeCombo.filter ?? value : value;
  const idAttr = inputId ? `id="${esc(inputId)}"` : "";
  const fieldAttrs = dlgId && fieldName ? `data-dlg-field="${esc(fieldName)}" data-dlg-id="${esc(dlgId)}"` : "";
  return `
    <div class="combo-wrap" data-combo-wrap="${esc(comboKey)}">
      <input ${idAttr} type="text" class="input combo-input" autocomplete="off" value="${esc(value)}" placeholder="${esc(placeholder)}" data-combo-input="${esc(comboKey)}" data-combo-kind="${esc(comboKind)}" ${fieldAttrs} role="combobox" aria-expanded="${isOpen}" />
      <div class="combo-dropdown" role="listbox" ${isOpen ? "" : "hidden"}>
        ${isOpen ? renderComboDropdownHtml(items, filterText, { comboKey, comboKind, dlgId }) : ""}
      </div>
    </div>
  `;
}

function renderDialoguePresetsManager(state) {
  const relPresets = getRelationPresets(state);
  const stylePresets = getSpeechStylePresets(state);
  const q = dlgStudioSearch.trim().toLowerCase();

  const filteredRel = q
    ? relPresets.filter((p) => [p.label, p.self, p.addr, p.style, p.gender].some((v) => String(v || "").toLowerCase().includes(q)))
    : relPresets;
  const filteredStyle = q
    ? stylePresets.filter((p) => [p.label, p.desc].some((v) => String(v || "").toLowerCase().includes(q)))
    : stylePresets;

  const editRel = relPresets.find((p) => p.id === editingRelPresetId) || null;
  const editStyle = stylePresets.find((p) => p.id === editingStylePresetId) || null;
  const showRelForm = relFormOpen || Boolean(editRel);
  const showStyleForm = styleFormOpen || Boolean(editStyle);

  return `
    <div class="preset-manager-grid">
      <section class="card stack-col">
        <div class="card-head-row">
          <h3>💬 คลังความสัมพันธ์ / บริบทสังคม (${filteredRel.length} / ${relPresets.length})</h3>
          <button type="button" class="btn primary mini-submit" data-toggle-rel-form="1">${relFormOpen && !editRel ? "ปิดฟอร์ม" : "+ เพิ่ม"}</button>
        </div>
        <small class="field-hint-mini" style="margin-top:-4px;">ช่องที่ไม่ได้ระบุ = ให้ AI เลือกอัตโนมัติตามแก่นนิสัยของตัวละคร</small>
        ${
          showRelForm
            ? `<form id="relPresetForm" class="preset-form stack-col">
                <div class="form-row-2">
                  <div class="field-compact">
                    <label for="relPresetLabel">ชื่อความสัมพันธ์ *</label>
                    <input id="relPresetLabel" type="text" class="input" placeholder="เช่น น้องสาว → พี่ชายต่างแม่" value="${editRel ? esc(editRel.label) : ""}" required />
                  </div>
                  <div class="field-compact">
                    <label for="relPresetGender">เพศผู้พูดเริ่มต้น</label>
                    <select id="relPresetGender" class="select">
                      ${GENDER_OPTIONS.map((g) => `<option value="${esc(g)}" ${(editRel?.gender || "ไม่ระบุ") === g ? "selected" : ""}>${esc(g)}</option>`).join("")}
                    </select>
                  </div>
                </div>
                <div class="form-row-3">
                  <div class="field-compact">
                    <label for="relPresetSelf">คำแทนตัวเอง (ไม่บังคับ)</label>
                    <input id="relPresetSelf" type="text" class="input" placeholder="ว่าง = อัตโนมัติตามนิสัย" value="${editRel ? esc(editRel.self || "") : ""}" />
                  </div>
                  <div class="field-compact">
                    <label for="relPresetAddr">คำเรียกอีกฝ่าย (ไม่บังคับ)</label>
                    <input id="relPresetAddr" type="text" class="input" placeholder="เช่น พี่ชาย / ท่าน · ว่าง = ตามนิสัย" value="${editRel ? esc(editRel.addr || "") : ""}" />
                  </div>
                  <div class="field-compact">
                    <label for="relPresetPart">หางเสียง (ไม่บังคับ)</label>
                    <input id="relPresetPart" type="text" class="input" placeholder="ว่าง = อัตโนมัติตามนิสัย" value="${editRel ? esc(editRel.particle || "") : ""}" />
                  </div>
                </div>
                <div class="field-compact">
                  <label>หมวก / นิสัยเริ่มต้น (+ปรับ / -ปิดชั่วคราว · ไม่บังคับ)</label>
                  ${renderTraitMixer({ mixerKey: "rel_preset_style", inputId: "relPresetStyle", value: editRel ? editRel.style || "" : "", placeholder: "เว้นว่างเพื่อให้ยึดตามแก่นนิสัยของตัวละคร...", mode: "trait" })}
                </div>
                <div class="btn-row end">
                  <button type="button" class="btn ghost" data-cancel-rel-preset="1">ยกเลิก</button>
                  <button type="submit" class="btn primary">${editRel ? "✓ บันทึกการแก้ไข" : "+ เพิ่มความสัมพันธ์"}</button>
                </div>
              </form>`
            : ""
        }

        <div class="preset-list">
          ${
            filteredRel.length === 0
              ? `<div class="chapter-empty" style="padding:14px;">ไม่พบรายการที่ตรงกับคำค้นหา</div>`
              : filteredRel
                  .map((p) => {
                    const metaParts = [];
                    if (p.self) metaParts.push(`แทนตัว: ${p.self}`);
                    if (p.addr) metaParts.push(`เรียก: ${p.addr}`);
                    if (p.particle) metaParts.push(`หางเสียง: ${p.particle}`);
                    if (p.gender && p.gender !== "ไม่ระบุ") metaParts.push(`เพศ: ${p.gender}`);
                    return `
                      <div class="preset-row ${editingRelPresetId === p.id ? "is-editing" : ""}">
                        <div class="preset-row-info">
                          <strong>${p.isCustom ? "★ " : ""}${esc(p.label)}</strong>
                          ${
                            metaParts.length > 0
                              ? `<small>${metaParts.map((m) => esc(m)).join(" · ")}</small>`
                              : !p.style
                                ? `<small class="muted-italic">✨ ยึดตามนิสัยตัวละครทั้งหมด</small>`
                                : ""
                          }
                          ${p.style ? `<div class="entity-trait-row">${renderTraitPillsPreview(p.style, "trait")}</div>` : ""}
                        </div>
                        <div class="entity-row-actions">
                          <button type="button" class="mini-text-btn" data-edit-rel-preset="${esc(p.id)}">แก้</button>
                          <button type="button" class="mini-text-btn danger-text" data-del-rel-preset="${esc(p.id)}" title="ลบรายการนี้">✕</button>
                        </div>
                      </div>
                    `;
                  })
                  .join("")
          }
        </div>
      </section>

      <section class="card stack-col">
        <div class="card-head-row">
          <h3>🎨 คลังแม่สีนิสัย (${filteredStyle.length} / ${stylePresets.length})</h3>
          <button type="button" class="btn primary mini-submit" data-toggle-style-form="1">${styleFormOpen && !editStyle ? "ปิดฟอร์ม" : "+ เพิ่มแม่สี"}</button>
        </div>
        <small class="field-hint-mini" style="margin-top:-4px;">สร้างคำเดี่ยวเพื่อนำไปพิมพ์ผสม <code>+</code> / <code>−</code> ได้กับทุกตัวละคร</small>
        ${
          showStyleForm
            ? `<form id="stylePresetForm" class="preset-form stack-col">
                <div class="field-compact">
                  <label for="stylePresetLabel">ชื่อแม่สี (คำเดี่ยว) *</label>
                  <input id="stylePresetLabel" type="text" class="input" placeholder="เช่น พูดน้อย / ขี้แกล้ง / ใจร้อน" value="${editStyle ? esc(editStyle.label) : ""}" required />
                </div>
                <div class="field-compact">
                  <label for="stylePresetDesc">คำอธิบายสั้นๆ (ส่งให้ AI เฉพาะตอนที่ถูกใช้)</label>
                  <input id="stylePresetDesc" type="text" class="input" placeholder="เช่น ตอบสั้นๆ ตรงประเด็น ไม่ยืดเยื้อ" value="${editStyle ? esc(editStyle.desc || "") : ""}" />
                </div>
                <div class="btn-row end">
                  <button type="button" class="btn ghost" data-cancel-style-preset="1">ยกเลิก</button>
                  <button type="submit" class="btn primary">${editStyle ? "✓ บันทึกการแก้ไข" : "+ เพิ่มแม่สี"}</button>
                </div>
              </form>`
            : ""
        }

        ${
          filteredStyle.length === 0
            ? `<div class="chapter-empty" style="padding:14px;">ไม่พบรายการที่ตรงกับคำค้นหา</div>`
            : `<div class="trait-catalog-grid">${filteredStyle
                .map(
                  (p) => `
                <div class="trait-catalog-card ${editingStylePresetId === p.id ? "is-editing" : ""}">
                  <div class="trait-catalog-head">
                    <strong>${p.isCustom ? "★ " : ""}${esc(p.label)}</strong>
                    <div class="entity-row-actions">
                      <button type="button" class="mini-text-btn" data-edit-style-preset="${esc(p.id)}">แก้</button>
                      <button type="button" class="mini-text-btn danger-text" data-del-style-preset="${esc(p.id)}" title="ลบรายการนี้">✕</button>
                    </div>
                  </div>
                  ${p.desc ? `<small class="trait-catalog-desc">${esc(p.desc)}</small>` : ""}
                </div>
              `
                )
                .join("")}</div>`
        }
      </section>
    </div>
  `;
}

function renderTimelineManager(state, itemId) {
  const relData = getAllGroupRelationTimelines(state, itemId);
  const charData = getAllGroupCharacterTimelines(state, itemId);
  const groupItems = relData.items || [];
  const currentChapterCode = groupItems.find((it) => it.id === itemId)?.code || itemId;
  const q = dlgStudioSearch.trim().toLowerCase();

  const filteredPairs = q
    ? relData.pairs.filter(
        (p) =>
          (p.speaker || "").toLowerCase().includes(q) ||
          (p.listener || "").toLowerCase().includes(q) ||
          p.milestones.some((m) =>
            [m.relation, m.selfPronoun, m.addressTerm, m.speechStyle, m.trigger, m.chapterCode]
              .some((v) => String(v || "").toLowerCase().includes(q))
          )
      )
    : relData.pairs;

  const filteredChars = q
    ? charData.characters.filter(
        (c) =>
          (c.entity.source || "").toLowerCase().includes(q) ||
          (c.entity.target || "").toLowerCase().includes(q) ||
          c.resolved.allMilestones.some((m) =>
            [m.traitDelta, m.skillDelta, m.trigger, m.chapterCode]
              .some((v) => String(v || "").toLowerCase().includes(q))
          )
      )
    : charData.characters;

  const editingRel = relData.milestones.find((m) => m.id === editingTlRelId) || null;
  const showRelForm = tlRelFormOpen || Boolean(editingRel);
  const charItems = buildCharacterComboItems(state, itemId);
  const relItems = buildRelationComboItems(state);

  const editCharObj = editingTlCharTarget
    ? charData.characters.find((c) => c.entity.id === editingTlCharTarget.entityId)
    : null;
  const editCharMs = editCharObj
    ? editCharObj.resolved.allMilestones.find((m) => m.id === editingTlCharTarget?.milestoneId) || null
    : null;
  const showCharForm = tlCharFormOpen || Boolean(editCharMs);

  const relPanelHtml = `
    <section class="card stack-col">
      <div class="card-head-row">
        <div>
          <h3>💬 ไทม์ไลน์ความสัมพันธ์รายคู่ (${filteredPairs.length} คู่ · ${relData.milestones.length} กฎ)</h3>
          <p class="card-sub">กฎที่กำลังมีผล ณ ตอน <code>${esc(currentChapterCode)}</code> จะถูกส่งให้ AI อัตโนมัติตอนแปล โดยไม่ต้องลากคลุมบทพูดซ้ำทุกตอน</p>
        </div>
        <button type="button" class="btn primary mini-submit" data-toggle-tl-rel-form="1">${tlRelFormOpen && !editingRel ? "ปิดฟอร์ม" : "+ เพิ่มกฎความสัมพันธ์"}</button>
      </div>

      ${
        showRelForm
          ? `<form id="tlRelForm" class="preset-form stack-col">
              <div class="field-label">${editingRel ? `✏️ แก้ไขกฎ: ${esc(editingRel.speaker)} → ${esc(editingRel.listener)} (${esc(editingRel.chapterCode)})` : "+ เพิ่มกฎความสัมพันธ์ประจำคู่ (มีผลตั้งแต่ตอนที่เลือกเป็นต้นไป)"}</div>
              <div class="form-row-2">
                <div class="field-compact">
                  <label for="tlRelSpeaker">ผู้พูด *</label>
                  ${renderSmartCombobox({ comboKey: "tl_rel_sp", comboKind: "character", value: editingRel ? editingRel.speaker : "", placeholder: "พิมพ์ชื่อตัวละคร...", inputId: "tlRelSpeaker", items: charItems })}
                </div>
                <div class="field-compact">
                  <label for="tlRelListener">ผู้ฟัง *</label>
                  ${renderSmartCombobox({ comboKey: "tl_rel_li", comboKind: "character", value: editingRel ? editingRel.listener : "", placeholder: "พิมพ์ชื่อตัวละคร...", inputId: "tlRelListener", items: charItems })}
                </div>
              </div>
              <div class="form-row-3">
                <div class="field-compact">
                  <label for="tlRelFromItem">เริ่มมีผลตั้งแต่ตอน</label>
                  <select id="tlRelFromItem" class="select">
                    ${groupItems.map((it) => `<option value="${esc(it.id)}" ${(editingRel?.fromItemId || itemId) === it.id ? "selected" : ""}>${esc(it.code || it.id)} · ${esc(it.title || "")}</option>`).join("")}
                  </select>
                </div>
                <div class="field-compact">
                  <label for="tlRelDir">ทิศทาง</label>
                  <select id="tlRelDir" class="select">
                    <option value="growth" ${editingRel?.direction === "growth" ? "selected" : ""}>⬆️ สนิท/ดีขึ้น</option>
                    <option value="regression" ${editingRel?.direction === "regression" ? "selected" : ""}>⬇️ ห่างเหิน/แตกหัก</option>
                    <option value="shift" ${(editingRel?.direction || "shift") === "shift" ? "selected" : ""}>🔄 เปลี่ยนสถานะ</option>
                  </select>
                </div>
                <div class="field-compact">
                  <label for="tlRelGender">เพศผู้พูด</label>
                  <select id="tlRelGender" class="select">
                    ${GENDER_OPTIONS.map((g) => `<option value="${esc(g)}" ${(editingRel?.gender || "ไม่ระบุ") === g ? "selected" : ""}>${esc(g)}</option>`).join("")}
                  </select>
                </div>
              </div>
              <div class="field-compact">
                <label for="tlRelPreset">ความสัมพันธ์ / บริบทสังคม</label>
                ${renderSmartCombobox({ comboKey: "tl_rel_preset", comboKind: "relation", value: editingRel ? editingRel.relation || "" : "", placeholder: "พิมพ์หรือเลือกบริบท...", inputId: "tlRelPreset", items: relItems })}
              </div>
              <div class="form-row-3">
                <div class="field-compact">
                  <label for="tlRelSelf">คำแทนตัวเอง (ไม่บังคับ)</label>
                  <input id="tlRelSelf" type="text" class="input" placeholder="ว่าง = อัตโนมัติตามนิสัย" value="${editingRel ? esc(editingRel.selfPronoun || "") : ""}" />
                </div>
                <div class="field-compact">
                  <label for="tlRelAddr">คำเรียกอีกฝ่าย (ไม่บังคับ)</label>
                  <input id="tlRelAddr" type="text" class="input" placeholder="เช่น พี่ชาย / ชื่อ · ว่าง = ตามนิสัย" value="${editingRel ? esc(editingRel.addressTerm || "") : ""}" />
                </div>
                <div class="field-compact">
                  <label for="tlRelPart">หางเสียง (ไม่บังคับ)</label>
                  <input id="tlRelPart" type="text" class="input" placeholder="ว่าง = อัตโนมัติตามนิสัย" value="${editingRel ? esc(editingRel.particle || "") : ""}" />
                </div>
              </div>
              <div class="field-compact">
                <label>🎩 หมวก / ท่าทีเมื่อคุยกับคนนี้ (+ปรับ / -ปิดชั่วคราว)</label>
                ${renderTraitMixer({ mixerKey: "tl_rel_style", inputId: "tlRelStyle", value: editingRel ? editingRel.speechStyle || "" : "", placeholder: "เช่น +ขี้อ้อน -ทางการ", mode: "trait" })}
              </div>
              <div class="field-compact">
                <label for="tlRelTrigger">เหตุกระตุ้น / บริบท (ทำไมถึงเปลี่ยน)</label>
                <input id="tlRelTrigger" type="text" class="input" placeholder="เช่น ตั้งแต่ต้นเรื่อง / หลังช่วยชีวิตกันในศึกประตูเหนือ" value="${editingRel ? esc(editingRel.trigger || "") : ""}" />
              </div>
              <div class="btn-row end">
                <button type="button" class="btn ghost" data-cancel-tl-rel="1">ยกเลิก</button>
                <button type="submit" class="btn primary">${editingRel ? "✓ บันทึกการแก้ไข" : "+ เพิ่มกฎความสัมพันธ์"}</button>
              </div>
            </form>`
          : ""
      }

      ${
        filteredPairs.length === 0
          ? `<div class="chapter-empty" style="padding:24px;">${relData.milestones.length === 0 ? "ยังไม่มีกฎความสัมพันธ์ระดับเรื่อง — กด <strong>+ เพิ่มกฎความสัมพันธ์</strong> ด้านบน เพื่อตั้งกฎให้คู่ตัวละครมีผลต่อเนื่องอัตโนมัติทุกตอนครับ" : "ไม่พบคู่ตัวละครที่ตรงกับคำค้นหา"}</div>`
          : `<div class="timeline-pair-grid">${filteredPairs
              .map(
                (pair) => `
              <article class="timeline-pair-card">
                <div class="timeline-pair-head">
                  <div class="dlg-compact-title">
                    <strong>${esc(pair.speaker)}</strong>
                    <span class="dlg-arrow">→</span>
                    <strong>${esc(pair.listener)}</strong>
                    ${pair.activeLatest ? `<span class="chip ok">✓ มีผล ณ ${esc(currentChapterCode)}</span>` : `<span class="chip">⏳ เริ่มตอนข้างหน้า</span>`}
                  </div>
                  <span class="chip">${pair.milestones.length} จุดเปลี่ยน</span>
                </div>
                <div class="milestone-list">
                  ${pair.milestones
                    .map((m) => {
                      const dirMeta = getDirectionMeta(m.direction);
                      const pronParts = [];
                      if (m.selfPronoun) pronParts.push(`แทนตัว: ${m.selfPronoun}`);
                      if (m.addressTerm) pronParts.push(`เรียก: ${m.addressTerm}`);
                      if (m.particle) pronParts.push(`หางเสียง: ${m.particle}`);
                      return `
                        <div class="milestone-row ${m.isActive ? "is-active" : "is-future"} ${editingTlRelId === m.id ? "is-editing" : ""}">
                          <div class="milestone-row-main">
                            <div class="milestone-row-top">
                              <span class="milestone-dir-badge ${m.isInitial ? "is-shift" : dirMeta.cls}">${m.isInitial ? "🌱 ตั้งต้น" : dirMeta.label}</span>
                              <strong>ตั้งแต่ ${esc(m.chapterCode)}</strong>
                              <span class="chip">${m.isActive ? "✓ กำลังมีผล" : "⏳ ตอนข้างหน้า"}</span>
                              ${m.relation ? `<span class="chip ok">${esc(m.relation)}</span>` : ""}
                              ${renderCommitRefBtn(m)}
                            </div>
                            ${!m.isInitial && m.diffSummary ? `<small class="git-diff-summary">🔀 เปลี่ยนแปลง: ${esc(m.diffSummary)}</small>` : ""}
                            ${pronParts.length ? `<small class="milestone-trigger">${esc(pronParts.join(" · "))}</small>` : `<small class="muted-italic">✨ สรรพนามอัตโนมัติตามนิสัยตัวละคร</small>`}
                            ${m.speechStyle ? `<div class="milestone-row-deltas">${renderTraitPillsPreview(m.speechStyle, "trait")}</div>` : ""}
                            ${m.basePreset && m.styleAddOn ? `<div class="addon-diff-line"><small>Add-on จาก ${esc(m.basePreset)}:</small>${renderTraitPillsPreview(m.styleAddOn, "trait")}</div>` : ""}
                            ${m.trigger ? `<small class="milestone-trigger">เหตุกระตุ้น: ${esc(m.trigger)}</small>` : ""}
                          </div>
                          <div class="entity-row-actions">
                            <button type="button" class="mini-text-btn" data-edit-tl-rel="${esc(m.id)}">แก้</button>
                            <button type="button" class="mini-text-btn danger-text" data-del-tl-rel="${esc(m.id)}" title="ลบจุดเปลี่ยนนี้">✕</button>
                          </div>
                        </div>
                      `;
                    })
                    .join("")}
                </div>
              </article>
            `
              )
              .join("")}</div>`
      }
    </section>
  `;

  const charPanelHtml = `
    <section class="card stack-col">
      <div class="card-head-row">
        <div>
          <h3>👤 เส้นพัฒนาการตัวละครทั้งเรื่อง (${charData.totalMilestones} จุดเปลี่ยน · ${charData.characters.length} ตัวละคร)</h3>
          <p class="card-sub">ดูภาพรวมจุดเปลี่ยนนิสัยและทักษะของทุกตัวละคร ณ ตอน <code>${esc(currentChapterCode)}</code> โดยไม่ต้องเปิดดูทีละ Tag</p>
        </div>
        <button type="button" class="btn primary mini-submit" data-toggle-tl-char-form="1" ${charData.characters.length === 0 ? "disabled" : ""}>${tlCharFormOpen && !editCharMs ? "ปิดฟอร์ม" : "+ เพิ่มจุดเปลี่ยนตัวละคร"}</button>
      </div>

      ${
        showCharForm && charData.characters.length > 0
          ? `<form id="tlCharMsForm" class="preset-form stack-col">
              <div class="field-label">${editCharMs ? `✏️ แก้ไขจุดเปลี่ยน: ${esc(editCharObj?.entity.source || "")} (${esc(editCharMs.chapterCode)})` : "+ เพิ่มจุดเปลี่ยนตัวละครตามตอน"}</div>
              <div class="form-row-2">
                <div class="field-compact">
                  <label for="tlCharEntId">ตัวละคร *</label>
                  <select id="tlCharEntId" class="select" ${editCharMs ? "disabled" : ""}>
                    ${charData.characters.map((c) => `<option value="${esc(c.entity.id)}|${esc(c.ownerItemId)}" ${(editingTlCharTarget?.entityId || "") === c.entity.id ? "selected" : ""}>${esc(c.entity.source)} → ${esc(c.entity.target)}</option>`).join("")}
                  </select>
                </div>
                <div class="field-compact">
                  <label for="tlCharFromItem">เริ่มมีผลตั้งแต่ตอน</label>
                  <select id="tlCharFromItem" class="select">
                    ${groupItems.map((it) => `<option value="${esc(it.id)}" ${(editCharMs?.fromItemId || itemId) === it.id ? "selected" : ""}>${esc(it.code || it.id)} · ${esc(it.title || "")}</option>`).join("")}
                  </select>
                </div>
              </div>
              <div class="form-row-2">
                <div class="field-compact">
                  <label for="tlCharDir">ทิศทาง</label>
                  <select id="tlCharDir" class="select">
                    <option value="growth" ${(editCharMs?.direction || "growth") === "growth" ? "selected" : ""}>⬆️ พัฒนาขึ้น</option>
                    <option value="regression" ${editCharMs?.direction === "regression" ? "selected" : ""}>⬇️ ด้อยลง / บาดแผล</option>
                    <option value="shift" ${editCharMs?.direction === "shift" ? "selected" : ""}>🔄 เปลี่ยนแนว</option>
                  </select>
                </div>
                <div class="field-compact">
                  <label for="tlCharDomain">มิติที่เปลี่ยน</label>
                  <select id="tlCharDomain" class="select">
                    <option value="trait" ${(editCharMs?.domain || "trait") === "trait" ? "selected" : ""}>🎭 นิสัย/จิตใจ</option>
                    <option value="skill" ${editCharMs?.domain === "skill" ? "selected" : ""}>⚔️ ทักษะ/พลัง</option>
                    <option value="both" ${editCharMs?.domain === "both" ? "selected" : ""}>🎭+⚔️ ทั้งคู่</option>
                  </select>
                </div>
              </div>
              <div class="form-row-2">
                <div class="field-compact">
                  <label>นิสัยที่เปลี่ยน (+เพิ่ม / -ถอดออก)</label>
                  ${renderTraitMixer({ mixerKey: "tl_char_trait", inputId: "tlCharTraitDelta", value: editCharMs?.traitDelta || "", placeholder: "เช่น +เด็ดเดี่ยว -ขี้อาย", mode: "trait" })}
                </div>
                <div class="field-compact">
                  <label>ทักษะ / สถานะ (+ได้ / -เสีย)</label>
                  ${renderTraitMixer({ mixerKey: "tl_char_skill", inputId: "tlCharSkillDelta", value: editCharMs?.skillDelta || "", placeholder: "เช่น +อ่านแผนที่ -บาดเจ็บ", mode: "skill" })}
                </div>
              </div>
              <div class="field-compact">
                <label for="tlCharTrigger">เหตุกระตุ้น / บริบท</label>
                <input id="tlCharTrigger" type="text" class="input" placeholder="เช่น รอดจากหอคอยคนเดียว" value="${editCharMs ? esc(editCharMs.trigger || "") : ""}" />
              </div>
              <div class="btn-row end">
                <button type="button" class="btn ghost" data-cancel-tl-char="1">ยกเลิก</button>
                <button type="submit" class="btn primary">${editCharMs ? "✓ บันทึกจุดเปลี่ยน" : "+ เพิ่มจุดเปลี่ยน"}</button>
              </div>
            </form>`
          : ""
      }

      ${
        filteredChars.length === 0
          ? `<div class="chapter-empty" style="padding:24px;">ยังไม่มี Tag หมวดตัวละครในเรื่องนี้</div>`
          : `<div class="timeline-pair-grid">${filteredChars
              .map(({ entity: e, ownerItemId, resolved }) => {
                return `
                  <article class="timeline-pair-card">
                    <div class="timeline-pair-head">
                      <div class="dlg-compact-title">
                        <strong>${esc(e.source)}</strong>
                        <span class="dlg-arrow">→</span>
                        <strong class="studio-row-target">${esc(e.target)}</strong>
                        ${e.gender && e.gender !== "ไม่ระบุ" ? `<span class="chip">${esc(e.gender)}</span>` : ""}
                      </div>
                      <span class="chip ${resolved.activeMilestones.length > 0 ? "ok" : ""}">${resolved.allMilestones.length} จุดเปลี่ยน</span>
                    </div>
                    <div class="milestone-live-state">
                      <small>สุทธิ ณ <code>${esc(currentChapterCode)}</code>:</small>
                      ${resolved.formattedStyle ? renderTraitPillsPreview(resolved.formattedStyle, "trait") : `<span class="chip">ยังไม่ระบุแก่นนิสัย</span>`}
                      ${resolved.positiveSkills.map((sk) => `<span class="trait-pill is-skill">+ ${esc(sk)}</span>`).join("")}
                      ${resolved.negativeSkills.map((sk) => `<span class="trait-pill is-neg">- ${esc(sk)}</span>`).join("")}
                    </div>
                    ${
                      resolved.allMilestones.length === 0
                        ? `<small class="muted-italic">ยังไม่มีจุดเปลี่ยนพัฒนาการตามตอน</small>`
                        : `<div class="milestone-list">${resolved.allMilestones
                            .map((m) => {
                              const dirMeta = getDirectionMeta(m.direction);
                              return `
                                <div class="milestone-row ${m.isActive ? "is-active" : "is-future"}">
                                  <div class="milestone-row-main">
                                    <div class="milestone-row-top">
                                      <span class="milestone-dir-badge ${dirMeta.cls}">${dirMeta.label}</span>
                                      <strong>ตั้งแต่ ${esc(m.chapterCode)}</strong>
                                      <span class="chip">${m.isActive ? "✓ กำลังมีผล" : "⏳ ตอนข้างหน้า"}</span>
                                      ${renderCommitRefBtn(m)}
                                    </div>
                                    <div class="milestone-row-deltas">
                                      ${m.traitDelta ? renderTraitPillsPreview(m.traitDelta, "trait") : ""}
                                      ${m.skillDelta ? renderTraitPillsPreview(m.skillDelta, "skill") : ""}
                                    </div>
                                    ${m.trigger ? `<small class="milestone-trigger">เหตุกระตุ้น: ${esc(m.trigger)}</small>` : ""}
                                  </div>
                                  <div class="entity-row-actions">
                                    <button type="button" class="mini-text-btn" data-edit-tl-char="${esc(m.id)}" data-tl-char-ent="${esc(e.id)}" data-tl-char-owner="${esc(ownerItemId)}">แก้</button>
                                    <button type="button" class="mini-text-btn danger-text" data-del-tl-char="${esc(m.id)}" data-tl-char-ent="${esc(e.id)}" data-tl-char-owner="${esc(ownerItemId)}" title="ลบจุดเปลี่ยนนี้">✕</button>
                                  </div>
                                </div>
                              `;
                            })
                            .join("")}</div>`
                    }
                  </article>
                `;
              })
              .join("")}</div>`
      }
    </section>
  `;

  return `
    <div class="timeline-sub-bar">
      <div class="provider-switch compare-switch" role="tablist" aria-label="สลับมุมมองไทม์ไลน์ความสัมพันธ์และตัวละคร">
        <button type="button" class="mode-switch-btn ${timelineSubTab === "relations" ? "active" : ""}" data-tl-sub="relations" role="tab" aria-selected="${timelineSubTab === "relations"}">💬 ความสัมพันธ์รายคู่ (${relData.pairs.length} คู่)</button>
        <button type="button" class="mode-switch-btn ${timelineSubTab === "characters" ? "active" : ""}" data-tl-sub="characters" role="tab" aria-selected="${timelineSubTab === "characters"}">👤 พัฒนาการตัวละคร (${charData.totalMilestones})</button>
      </div>
    </div>
    ${timelineSubTab === "characters" ? charPanelHtml : relPanelHtml}
  `;
}

function renderDialogueStudioPage(state, itemData) {
  const list = itemData.dialogues || [];
  const relPresets = getRelationPresets(state);
  const stylePresets = getSpeechStylePresets(state);
  const dlgTrashCount = (state.trash || []).filter((e) => e.kind === "dialogue").length;

  const q = dlgStudioSearch.trim().toLowerCase();
  const filtered = q
    ? list.filter((d) =>
        [d.speaker, d.listener, d.quote, d.relation, d.selfPronoun, d.addressTerm, d.particle, d.gender, d.speechStyle]
          .some((v) => String(v || "").toLowerCase().includes(q))
      )
    : list;

  const activeItemId = getActiveItem(state)?.id || "";
  const groupOrder = getGroupOrderedItems(state, activeItemId);
  const currentChapterCode = groupOrder.items.find((it) => it.id === activeItemId)?.code || activeItemId;
  const relItems = buildRelationComboItems(state);
  const charItems = buildCharacterComboItems(state, activeItemId);
  const sourceParasLower = splitParagraphs(itemData.sourceText).map((p) => p.toLowerCase());
  const relTlSummary = getAllGroupRelationTimelines(state, activeItemId);
  const charTlSummary = getAllGroupCharacterTimelines(state, activeItemId);
  const tlTotalCount = relTlSummary.milestones.length + charTlSummary.totalMilestones;

  const activeGroupRules = relTlSummary.pairs
    .map((p) => p.activeLatest)
    .filter(Boolean)
    .filter((m) =>
      !q
        ? true
        : [m.speaker, m.listener, m.relation, m.selfPronoun, m.addressTerm, m.speechStyle, m.chapterCode].some((v) =>
            String(v || "").toLowerCase().includes(q)
          )
    );

  const activeGroupRulesHtml =
    activeGroupRules.length === 0
      ? ""
      : `
        <section class="active-timeline-strip">
          <div class="active-tl-head">
            <div>
              <strong>📈 กฎความสัมพันธ์ที่กำลังมีผล ณ ตอน <code>${esc(currentChapterCode)}</code> (จากไทม์ไลน์ · ${activeGroupRules.length} คู่)</strong>
              <small class="muted-hint" style="display:block;">ระบบส่งกฎเหล่านี้ให้ AI อัตโนมัติตอนแปลตอนนี้ แม้ยังไม่ได้ลากคลุมบทพูดด้านล่าง</small>
            </div>
            <button type="button" class="mini-text-btn" data-dlg-tab="timeline">📈 จัดการไทม์ไลน์</button>
          </div>
          <div class="active-tl-grid">
            ${activeGroupRules
              .map((m) => {
                const pronParts = [];
                if (m.selfPronoun) pronParts.push(`แทนตัว: ${m.selfPronoun}`);
                if (m.addressTerm) pronParts.push(`เรียก: ${m.addressTerm}`);
                if (m.particle) pronParts.push(`หางเสียง: ${m.particle}`);
                return `
                  <div class="active-tl-card">
                    <div class="active-tl-card-top">
                      <div class="dlg-compact-title">
                        <strong>${esc(m.speaker)}</strong>
                        <span class="dlg-arrow">→</span>
                        <strong>${esc(m.listener)}</strong>
                        ${m.relation ? `<span class="chip ok">${esc(m.relation)}</span>` : ""}
                        <span class="chip">ตั้งแต่ ${esc(m.chapterCode)}</span>
                      </div>
                      <div class="btn-row" style="gap:4px;">
                        ${renderCommitRefBtn(m)}
                        <button type="button" class="mini-text-btn" data-jump-edit-tl-rel="${esc(m.id)}">✏️ แก้</button>
                      </div>
                    </div>
                    ${pronParts.length ? `<small class="milestone-trigger">${esc(pronParts.join(" · "))}</small>` : `<small class="muted-italic">✨ สรรพนามอัตโนมัติตามนิสัยตัวละคร</small>`}
                    ${m.speechStyle ? `<div class="entity-trait-row">${renderTraitPillsPreview(m.speechStyle, "trait")}</div>` : ""}
                    ${m.basePreset && m.styleAddOn ? `<div class="addon-diff-line"><small>Add-on:</small>${renderTraitPillsPreview(m.styleAddOn, "trait")}</div>` : ""}
                  </div>
                `;
              })
              .join("")}
          </div>
        </section>
      `;

  const cardsHtml =
    filtered.length === 0
      ? `${activeGroupRulesHtml}<div class="card"><div class="chapter-empty" style="padding:20px;">${list.length === 0 ? "ยังไม่มีบทพูดเฉพาะประโยคในตอนนี้ กด <strong>+ เพิ่มบทพูดใหม่</strong> ด้านบน หรือลากคลุมประโยคคำพูดในหน้าแปลนิยายครับ" : "ไม่พบคู่สนทนาที่ตรงกับคำค้นหา"}</div></div>`
      : `${activeGroupRulesHtml}<div class="dialogue-studio-grid">${filtered
          .map((d, idx) => {
            const isSelected = selectedDlgId === d.id;
            const isEditing = editingDlgId === d.id;
            const qLow = (d.quote || "").trim().toLowerCase();
            const paraIdx = qLow ? sourceParasLower.findIndex((p) => p.includes(qLow)) : -1;
            const charEnt = findCharacterEntity(state, activeItemId, d.speaker);
            const gender = d.gender && d.gender !== "ไม่ระบุ" ? d.gender : charEnt?.gender || "ไม่ระบุ";
            const coreResolved = charEnt ? resolveCharacterAtChapter(state, activeItemId, charEnt) : null;
            const inheritedStyle = coreResolved?.formattedStyle || "";
            const relMilestones = getRelationMilestonesForPair(state, activeItemId, d.speaker, d.listener);

            if (!isEditing) {
              const pronParts = [];
              if (d.selfPronoun) pronParts.push(`แทนตัว: <strong>${esc(d.selfPronoun)}</strong>`);
              else if (charEnt?.defaultSelfPronoun) pronParts.push(`แทนตัว (Tag): <strong>${esc(charEnt.defaultSelfPronoun)}</strong>`);
              if (d.addressTerm) pronParts.push(`เรียก: <strong>${esc(d.addressTerm)}</strong>`);
              if (d.particle) pronParts.push(`ลงท้าย: <strong>${esc(d.particle)}</strong>`);
              else if (charEnt?.defaultParticle) pronParts.push(`ลงท้าย (Tag): <strong>${esc(charEnt.defaultParticle)}</strong>`);
              return `
                <article class="card dialogue-card is-collapsed ${isSelected ? "is-selected" : ""}" data-dlg-id="${esc(d.id)}">
                  <div class="dialogue-head">
                    <div class="dlg-compact-title">
                      <span class="dlg-idx">#${idx + 1}</span>
                      <strong>${esc(d.speaker || "(ระบุผู้พูด)")}</strong>
                      ${gender !== "ไม่ระบุ" ? `<span class="dlg-gender-tag">(${esc(gender)})</span>` : ""}
                      <span class="dlg-arrow">→</span>
                      <strong>${esc(d.listener || "(ระบุผู้ฟัง)")}</strong>
                      <span class="chip ok">💬 ${esc(d.relation || "คู่สนทนา")}</span>
                      ${relMilestones.length > 0 ? `<span class="chip ok">📈 Timeline (${relMilestones.length})</span>` : ""}
                    </div>
                    <div class="btn-row">
                      ${
                        paraIdx >= 0
                          ? `<button type="button" class="mini-text-btn" data-jump-dlg="${esc(d.id)}" data-jump-para="${paraIdx}" title="กลับไปที่ย่อหน้า ¶${paraIdx + 1}">📍 ¶${paraIdx + 1}</button>`
                          : ""
                      }
                      <button type="button" class="mini-text-btn" data-toggle-edit-dlg="${esc(d.id)}">✏️ แก้ไข</button>
                      <button type="button" class="mini-text-btn danger-text" data-del-dlg="${esc(d.id)}" title="ลบบทพูดนี้">🗑️</button>
                    </div>
                  </div>
                  <blockquote class="dlg-quote-clean">${d.quote ? esc(d.quote) : `<span class="muted-italic">(ยังไม่ได้ระบุประโยคบทพูด)</span>`}</blockquote>
                  <div class="dlg-card-footer">
                    <div class="dlg-pronoun-line">${
                      pronParts.length
                        ? pronParts.join(" · ")
                        : `<span class="muted-italic">✨ สรรพนามและหางเสียงอัตโนมัติตามนิสัยตัวละคร</span>`
                    }</div>
                    ${
                      inheritedStyle || d.speechStyle
                        ? `<div class="core-hat-preview">
                            ${inheritedStyle ? `<div class="core-hat-line"><small>แก่น:</small>${renderTraitPillsPreview(inheritedStyle, "trait")}</div>` : ""}
                            ${d.speechStyle ? `<div class="core-hat-line"><small>🎩 หมวก:</small>${renderTraitPillsPreview(d.speechStyle, "trait")}</div>` : ""}
                          </div>`
                        : ""
                    }
                  </div>
                </article>
              `;
            }

            const editRelMs = relMilestones.find((m) => m.id === editingRelMilestoneId) || null;

            return `
              <article class="card dialogue-card is-editing-card ${isSelected ? "is-selected" : ""}" data-dlg-id="${esc(d.id)}">
                <div class="dialogue-head">
                  <div class="dlg-compact-title">
                    <span class="dlg-idx">#${idx + 1}</span>
                    <strong>กำลังแก้ไข: ${esc(d.speaker || "?")} → ${esc(d.listener || "?")}</strong>
                  </div>
                  <div class="btn-row">
                    ${
                      paraIdx >= 0
                        ? `<button type="button" class="mini-text-btn" data-jump-dlg="${esc(d.id)}" data-jump-para="${paraIdx}">📍 ¶${paraIdx + 1}</button>`
                        : ""
                    }
                    <button type="button" class="btn primary mini-submit" data-toggle-edit-dlg="${esc(d.id)}">✓ เสร็จสิ้น</button>
                    <button type="button" class="mini-text-btn danger-text" data-del-dlg="${esc(d.id)}" title="ลบบทพูดนี้">🗑️</button>
                  </div>
                </div>

                <textarea class="dialogue-quote" data-dlg-field="quote" data-dlg-id="${esc(d.id)}" rows="2" aria-label="ประโยคบทพูด">${esc(d.quote)}</textarea>

                <div class="dlg-grid-wide">
                  <div class="field-compact"><label>ผู้พูด</label>${renderSmartCombobox({ comboKey: `sp:${d.id}`, comboKind: "character", value: d.speaker || "", placeholder: "พิมพ์ชื่อตัวละคร...", fieldName: "speaker", dlgId: d.id, items: charItems })}</div>
                  <div class="field-compact"><label>เพศผู้พูด</label><select class="select" data-dlg-field="gender" data-dlg-id="${esc(d.id)}">${GENDER_OPTIONS.map((g) => `<option value="${esc(g)}" ${gender === g ? "selected" : ""}>${esc(g)}</option>`).join("")}</select></div>
                  <div class="field-compact"><label>ผู้ฟัง</label>${renderSmartCombobox({ comboKey: `li:${d.id}`, comboKind: "character", value: d.listener || "", placeholder: "พิมพ์ชื่อตัวละคร...", fieldName: "listener", dlgId: d.id, items: charItems })}</div>
                  <div class="field-compact"><label>ความสัมพันธ์ / บริบทสังคม</label>${renderSmartCombobox({ comboKey: `rel:${d.id}`, comboKind: "relation", value: d.relation || "", placeholder: "พิมพ์หรือเลือกบริบท...", fieldName: "relation", dlgId: d.id, items: relItems })}</div>
                  <div class="field-compact"><label>คำแทนตัวเอง (ว่าง = Tag / ตามนิสัย)</label><input type="text" class="input" data-dlg-field="selfPronoun" data-dlg-id="${esc(d.id)}" value="${esc(d.selfPronoun || "")}" placeholder="${charEnt?.defaultSelfPronoun ? `จาก Tag: ${esc(charEnt.defaultSelfPronoun)}` : "✨ อัตโนมัติตามนิสัย"}" /></div>
                  <div class="field-compact"><label>คำเรียกอีกฝ่าย (ว่าง = ตามนิสัย)</label><input type="text" class="input" data-dlg-field="addressTerm" data-dlg-id="${esc(d.id)}" value="${esc(d.addressTerm || "")}" placeholder="✨ อัตโนมัติตามนิสัย" /></div>
                  <div class="field-compact"><label>หางเสียง (ว่าง = Tag / ตามนิสัย)</label><input type="text" class="input" data-dlg-field="particle" data-dlg-id="${esc(d.id)}" value="${esc(d.particle || "")}" placeholder="${charEnt?.defaultParticle ? `จาก Tag: ${esc(charEnt.defaultParticle)}` : "✨ อัตโนมัติตามนิสัย"}" /></div>
                  <div class="field-compact dlg-field-span2">
                    <label>🎩 หมวก / ท่าทีเมื่อคุยกับคนนี้ (+ปรับ / -ปิดชั่วคราว · สวมทับแก่นนิสัย)</label>
                    ${inheritedStyle ? `<div class="core-hat-line" style="margin-bottom:4px;"><small>แก่น ณ ตอนนี้ (คงไว้ห้ามหลุด):</small>${renderTraitPillsPreview(inheritedStyle, "trait")}</div>` : ""}
                    ${renderTraitMixer({ mixerKey: `style:${d.id}`, value: d.speechStyle || "", placeholder: "เช่น +ขี้อ้อน -ทางการ", mode: "trait", dlgId: d.id, fieldName: "speechStyle" })}
                  </div>
                </div>

                <details class="rel-timeline-details" ${relMilestones.length > 0 || editRelMs ? "open" : ""}>
                  <summary>📈 พัฒนาการความสัมพันธ์คู่นี้ตามตอน (${relMilestones.length}) — บันทึกกฎตั้งแต่ ${esc(currentChapterCode)} เป็นต้นไป</summary>
                  <div class="rel-timeline-body stack-col">
                    ${
                      relMilestones.length > 0
                        ? `<div class="milestone-list">
                            ${relMilestones
                              .map((m) => {
                                const dirMeta = getDirectionMeta(m.direction);
                                return `
                                  <div class="milestone-row ${m.isActive ? "is-active" : "is-future"}">
                                    <div class="milestone-row-main">
                                      <div class="milestone-row-top">
                                        <span class="milestone-dir-badge ${dirMeta.cls}">${dirMeta.label}</span>
                                        <strong>ตั้งแต่ ${esc(m.chapterCode)}</strong>
                                        <span class="chip">${m.isActive ? "✓ กำลังมีผล" : "⏳ ตอนข้างหน้า"}</span>
                                        <span class="chip ok">${esc(m.relation || "-")}</span>
                                        <span class="chip">${esc(m.selfPronoun || "-")} / ${esc(m.addressTerm || "-")}</span>
                                      </div>
                                      ${m.speechStyle ? `<div class="milestone-row-deltas">${renderTraitPillsPreview(m.speechStyle, "trait")}</div>` : ""}
                                      ${m.trigger ? `<small class="milestone-trigger">เหตุกระตุ้น: ${esc(m.trigger)}</small>` : ""}
                                    </div>
                                    <div class="entity-row-actions">
                                      <button type="button" class="mini-text-btn" data-edit-rel-ms="${esc(m.id)}">แก้</button>
                                      <button type="button" class="mini-text-btn danger-text" data-del-rel-ms="${esc(m.id)}">✕</button>
                                    </div>
                                  </div>
                                `;
                              })
                              .join("")}
                          </div>`
                        : ""
                    }
                    <div class="form-row-2">
                      <div class="field-compact">
                        <label for="relMsFrom_${esc(d.id)}">เริ่มมีผลตั้งแต่ตอน</label>
                        <select id="relMsFrom_${esc(d.id)}" class="select">
                          ${groupOrder.items.map((it) => `<option value="${esc(it.id)}" ${(editRelMs?.fromItemId || activeItemId) === it.id ? "selected" : ""}>${esc(it.code || it.id)} · ${esc(it.title || "")}</option>`).join("")}
                        </select>
                      </div>
                      <div class="field-compact">
                        <label for="relMsDir_${esc(d.id)}">ทิศทางความสัมพันธ์</label>
                        <select id="relMsDir_${esc(d.id)}" class="select">
                          <option value="growth" ${editRelMs?.direction === "growth" ? "selected" : ""}>⬆️ สนิท/ดีขึ้น</option>
                          <option value="regression" ${editRelMs?.direction === "regression" ? "selected" : ""}>⬇️ ห่างเหิน/แตกหัก</option>
                          <option value="shift" ${(editRelMs?.direction || "shift") === "shift" ? "selected" : ""}>🔄 เปลี่ยนสถานะ</option>
                        </select>
                      </div>
                    </div>
                    <div class="field-compact">
                      <label for="relMsTrigger_${esc(d.id)}">เหตุกระตุ้น / บริบท</label>
                      <input id="relMsTrigger_${esc(d.id)}" type="text" class="input" placeholder="เช่น หลังช่วยชีวิตกันในศึกประตูเหนือ" value="${editRelMs ? esc(editRelMs.trigger || "") : ""}" />
                    </div>
                    <div class="btn-row end">
                      ${editRelMs ? `<button type="button" class="btn ghost mini-submit" data-cancel-rel-ms="1">ยกเลิก</button>` : ""}
                      <button type="button" class="btn primary mini-submit" data-save-rel-ms="${esc(d.id)}">${editRelMs ? "✓ อัปเดตจุดเปลี่ยน" : "💾 บันทึกค่าคู่นี้เป็นจุดเปลี่ยนตั้งแต่ตอนที่เลือก"}</button>
                    </div>
                  </div>
                </details>
              </article>
            `;
          })
          .join("")}</div>`;

  return `
    ${renderToastBanner(state)}

    <div class="tag-studio-bar">
      <div class="btn-row" style="flex-wrap:wrap;gap:8px;">
        <button type="button" class="btn" data-close-dlg-studio="1">← กลับหน้าแปล</button>
        <div class="provider-switch compare-switch" role="tablist" aria-label="สลับมุมมองคู่สนทนา ไทม์ไลน์ และคลังคำ">
          <button type="button" class="mode-switch-btn ${dlgStudioTab === "cards" ? "active" : ""}" data-dlg-tab="cards" role="tab" aria-selected="${dlgStudioTab === "cards"}">💬 คู่สนทนาตอนนี้ (${list.length})</button>
          <button type="button" class="mode-switch-btn ${dlgStudioTab === "timeline" ? "active" : ""}" data-dlg-tab="timeline" role="tab" aria-selected="${dlgStudioTab === "timeline"}">📈 ไทม์ไลน์ทั้งเรื่อง (${tlTotalCount})</button>
          <button type="button" class="mode-switch-btn ${dlgStudioTab === "presets" ? "active" : ""}" data-dlg-tab="presets" role="tab" aria-selected="${dlgStudioTab === "presets"}">🗂️ คลังความสัมพันธ์ &amp; แม่สี (${relPresets.length + stylePresets.length})</button>
        </div>
      </div>
      <div class="btn-row" style="flex-wrap:wrap;gap:6px;">
        <input id="dlgStudioSearchInput" type="search" class="input studio-bar-search" placeholder="${dlgStudioTab === "presets" ? "ค้นหาในคลัง..." : dlgStudioTab === "timeline" ? "ค้นหาชื่อตัวละคร / จุดเปลี่ยน..." : "ค้นหาคู่สนทนา..."}" value="${esc(dlgStudioSearch)}" />
        ${
          dlgStudioTab === "presets"
            ? `<button type="button" class="btn ghost" data-reset-dlg-presets="1" title="คืนค่า Preset เริ่มต้นที่ถูกลบไป (ไม่ลบคำที่เพิ่มเอง)">↺ คืนค่าเริ่มต้น</button>`
            : dlgStudioTab === "timeline"
              ? ""
              : `<button type="button" class="btn" data-open-trash="dialogue">🗑️ ถังขยะ (${dlgTrashCount})</button>
                 <button type="button" class="btn primary" data-add-dlg="1">+ เพิ่มบทพูดใหม่</button>`
        }
      </div>
    </div>

    ${dlgStudioTab === "presets" ? renderDialoguePresetsManager(state) : dlgStudioTab === "timeline" ? renderTimelineManager(state, activeItemId) : cardsHtml}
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

  attachTraitMixerHandlers(popoverEl, () => latestContext?.itemId || "", { onEditPreset: true });

  popoverEl.addEventListener("mousedown", (event) => {
    if (popoverState?.mode === "mini_select") {
      event.preventDefault();
      return;
    }
    const ctx = latestContext;
    if (!ctx || !ctx.itemId) return;

    const editPresetBtn = event.target.closest("[data-combo-edit-preset]");
    if (editPresetBtn) {
      event.preventDefault();
      event.stopPropagation();
      const kind = editPresetBtn.dataset.comboKind;
      const presetId = editPresetBtn.dataset.comboEditPreset;
      activeCombo = null;
      closeQuickPopover();
      dlgStudioTab = "presets";
      if (kind === "style") {
        editingStylePresetId = presetId;
        styleFormOpen = true;
      } else {
        editingRelPresetId = presetId;
        relFormOpen = true;
      }
      updateTranslateUI({ showDialogueStudio: true, showTagStudio: false });
      return;
    }

    const delPresetBtn = event.target.closest("[data-combo-del-preset]");
    if (delPresetBtn) {
      if (delPresetBtn.dataset.mixerKey) return;
      event.preventDefault();
      event.stopPropagation();
      const kind = delPresetBtn.dataset.comboKind;
      const presetId = delPresetBtn.dataset.comboDelPreset;
      const key = delPresetBtn.dataset.comboKey;
      if (kind === "style") deleteSpeechStylePreset(presetId, { silent: true });
      else deleteRelationPreset(presetId, { silent: true });
      const wrap = popoverEl.querySelector(`[data-combo-wrap="${CSS.escape(key)}"]`);
      const dd = wrap?.querySelector(".combo-dropdown");
      if (dd) {
        const items = getComboItemsByKind(getState(), ctx.itemId, kind);
        dd.innerHTML = renderComboDropdownHtml(items, activeCombo?.filter || "", { comboKey: key, comboKind: kind });
        dd.hidden = false;
      }
      return;
    }

    const createBtn = event.target.closest("[data-combo-create]");
    if (createBtn) {
      event.preventDefault();
      const kind = createBtn.dataset.comboKind;
      const key = createBtn.dataset.comboKey;
      const newVal = createBtn.dataset.comboCreate;
      const wrap = popoverEl.querySelector(`[data-combo-wrap="${CSS.escape(key)}"]`);
      const inputEl = wrap?.querySelector("input");
      if (inputEl) inputEl.value = newVal;
      if (kind === "relation") upsertRelationPreset({ label: newVal });
      else if (kind === "style") upsertSpeechStylePreset({ label: newVal });
      activeCombo = null;
      const dd = wrap?.querySelector(".combo-dropdown");
      if (dd) dd.hidden = true;
      return;
    }

    const pickBtn = event.target.closest("[data-combo-pick]");
    if (pickBtn) {
      event.preventDefault();
      const kind = pickBtn.dataset.comboKind;
      const key = pickBtn.dataset.comboKey;
      const pickedVal = pickBtn.dataset.comboPick;
      const wrap = popoverEl.querySelector(`[data-combo-wrap="${CSS.escape(key)}"]`);
      const inputEl = wrap?.querySelector("input");
      if (inputEl) inputEl.value = pickedVal;
      activeCombo = null;
      const dd = wrap?.querySelector(".combo-dropdown");
      if (dd) dd.hidden = true;

      if (kind === "character" && (key === "pop_edit_sp" || key === "pop_new_sp" || key === "pop_edit_li" || key === "pop_new_li")) {
        const isEdit = key === "pop_edit_sp" || key === "pop_edit_li";
        const isSp = key === "pop_edit_sp" || key === "pop_new_sp";
        if (isSp) {
          const charEnt = findCharacterEntity(getState(), ctx.itemId, pickedVal);
          const genderEl = popoverEl.querySelector(isEdit ? "#popEditDlgGender" : "#popDlgGender");
          const styleInputEl = popoverEl.querySelector(
            `[data-mixer-input="${isEdit ? "pop_edit_style" : "pop_new_style"}"]`
          );
          const selfEl = popoverEl.querySelector(isEdit ? "#popEditDlgSelf" : "#popDlgSelf");
          const partEl = popoverEl.querySelector(isEdit ? "#popEditDlgPart" : "#popDlgPart");
          if (genderEl && charEnt?.gender && charEnt.gender !== "ไม่ระบุ") genderEl.value = charEnt.gender;
          const resolved = charEnt
            ? resolveCharacterAtChapter(getState(), ctx.itemId, charEnt)?.formattedStyle || charEnt.defaultStyle || ""
            : "";
          if (styleInputEl) styleInputEl.placeholder = resolved ? `เสริมแก่น: ${resolved}` : "เช่น +ขี้อ้อน -ทางการ";
          if (selfEl) selfEl.placeholder = charEnt?.defaultSelfPronoun ? `จาก Tag: ${charEnt.defaultSelfPronoun}` : "ว่าง = อัตโนมัติตามนิสัย";
          if (partEl) partEl.placeholder = charEnt?.defaultParticle ? `จาก Tag: ${charEnt.defaultParticle}` : "ว่าง = อัตโนมัติตามนิสัย";
        }
        syncPopoverPairProfile(isEdit, ctx);
      } else if (kind === "relation") {
        const isEdit = key === "pop_edit_rel";
        const preset = getRelationPresets(getState()).find((p) => p.label.toLowerCase() === pickedVal.toLowerCase());
        const spName = popoverEl.querySelector(isEdit ? "#popEditDlgSpeaker" : "#popDlgSpeaker")?.value?.trim() || "";
        const charEnt = findCharacterEntity(getState(), ctx.itemId, spName);
        if (preset) {
          const selfEl = popoverEl.querySelector(isEdit ? "#popEditDlgSelf" : "#popDlgSelf");
          const addrEl = popoverEl.querySelector(isEdit ? "#popEditDlgAddr" : "#popDlgAddr");
          const partEl = popoverEl.querySelector(isEdit ? "#popEditDlgPart" : "#popDlgPart");
          const styleWrap = popoverEl.querySelector(`[data-trait-mixer="${isEdit ? "pop_edit_style" : "pop_new_style"}"]`);
          const styleEl = popoverEl.querySelector(isEdit ? "#popEditDlgStyle" : "#popDlgStyle");
          const genderEl = popoverEl.querySelector(isEdit ? "#popEditDlgGender" : "#popDlgGender");
          let filledPron = false;
          if (selfEl && preset.self && !charEnt?.defaultSelfPronoun) {
            selfEl.value = preset.self;
            filledPron = true;
          }
          if (addrEl && preset.addr) {
            addrEl.value = preset.addr;
            filledPron = true;
          }
          if (partEl && preset.particle && !charEnt?.defaultParticle) {
            partEl.value = preset.particle;
            filledPron = true;
          }
          if (filledPron) {
            const pronDetails = popoverEl.querySelector(".pop-pron-details");
            if (pronDetails) pronDetails.open = true;
          }
          if (styleWrap && preset.style && (isEdit || !styleEl?.value)) {
            const coreNeg = new Set(
              parseTraitTokens(resolveCharacterAtChapter(getState(), ctx.itemId, charEnt)?.formattedStyle || "")
                .filter((t) => t.sign === "-")
                .map((t) => t.label.toLowerCase())
            );
            const filteredHat = parseTraitTokens(preset.style).filter((t) => t.sign !== "+" || !coreNeg.has(t.label.toLowerCase()));
            if (filteredHat.length) setMixerInPopover(styleWrap, filteredHat);
          }
          if (genderEl && preset.gender && preset.gender !== "ไม่ระบุ" && (!charEnt?.gender || charEnt.gender === "ไม่ระบุ")) {
            genderEl.value = preset.gender;
          }
        }
      }
    }
  });

  popoverEl.addEventListener("focusin", (event) => {
    const comboInput = event.target.closest("[data-combo-input]");
    if (!comboInput || !latestContext?.itemId) return;
    const key = comboInput.dataset.comboInput;
    const kind = comboInput.dataset.comboKind;
    activeCombo = { key, filter: "" };
    const dd = comboInput.closest("[data-combo-wrap]")?.querySelector(".combo-dropdown");
    if (dd) {
      dd.innerHTML = renderComboDropdownHtml(getComboItemsByKind(getState(), latestContext.itemId, kind), "", {
        comboKey: key,
        comboKind: kind,
      });
      dd.hidden = false;
    }
    comboInput.setAttribute("aria-expanded", "true");
  });

  popoverEl.addEventListener("input", (event) => {
    const comboInput = event.target.closest("[data-combo-input]");
    if (!comboInput || !latestContext?.itemId) return;
    const key = comboInput.dataset.comboInput;
    const kind = comboInput.dataset.comboKind;
    activeCombo = { key, filter: comboInput.value };
    const dd = comboInput.closest("[data-combo-wrap]")?.querySelector(".combo-dropdown");
    if (dd) {
      dd.innerHTML = renderComboDropdownHtml(getComboItemsByKind(getState(), latestContext.itemId, kind), comboInput.value, {
        comboKey: key,
        comboKind: kind,
      });
      dd.hidden = false;
    }
    comboInput.setAttribute("aria-expanded", "true");
    if (kind === "character" && (key === "pop_edit_sp" || key === "pop_new_sp" || key === "pop_edit_li" || key === "pop_new_li")) {
      const isEdit = key === "pop_edit_sp" || key === "pop_edit_li";
      const isSp = key === "pop_edit_sp" || key === "pop_new_sp";
      if (isSp) {
        const charEnt = findCharacterEntity(getState(), latestContext.itemId, comboInput.value);
        const genderEl = popoverEl.querySelector(isEdit ? "#popEditDlgGender" : "#popDlgGender");
        const styleInputEl = popoverEl.querySelector(
          `[data-mixer-input="${isEdit ? "pop_edit_style" : "pop_new_style"}"]`
        );
        const selfEl = popoverEl.querySelector(isEdit ? "#popEditDlgSelf" : "#popDlgSelf");
        const partEl = popoverEl.querySelector(isEdit ? "#popEditDlgPart" : "#popDlgPart");
        if (genderEl && charEnt?.gender && charEnt.gender !== "ไม่ระบุ") genderEl.value = charEnt.gender;
        const resolved = charEnt
          ? resolveCharacterAtChapter(getState(), latestContext.itemId, charEnt)?.formattedStyle || charEnt.defaultStyle || ""
          : "";
        if (styleInputEl) styleInputEl.placeholder = resolved ? `เสริมแก่น: ${resolved}` : "เช่น +ขี้อ้อน -ทางการ";
        if (selfEl) selfEl.placeholder = charEnt?.defaultSelfPronoun ? `จาก Tag: ${charEnt.defaultSelfPronoun}` : "ว่าง = อัตโนมัติตามนิสัย";
        if (partEl) partEl.placeholder = charEnt?.defaultParticle ? `จาก Tag: ${charEnt.defaultParticle}` : "ว่าง = อัตโนมัติตามนิสัย";
      }
      syncPopoverPairProfile(isEdit, latestContext);
    }
  });

  popoverEl.addEventListener("focusout", (event) => {
    const comboInput = event.target.closest("[data-combo-input]");
    if (!comboInput) return;
    const key = comboInput.dataset.comboInput;
    setTimeout(() => {
      if (activeCombo?.key === key) {
        activeCombo = null;
        const dd = comboInput.closest("[data-combo-wrap]")?.querySelector(".combo-dropdown");
        if (dd) dd.hidden = true;
        comboInput.setAttribute("aria-expanded", "false");
      }
    }, 120);
  });

  popoverEl.addEventListener("change", (event) => {
    if (event.target.id === "popTagCat") {
      const row = popoverEl.querySelector("#popTagCharRow");
      if (row) row.hidden = event.target.value !== "char";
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
      tagStudioTab = "list";
      if (popoverState.mode === "edit_entity") {
        editingEntityId = popoverState.entityId;
        tagDrawerOpen = true;
      } else {
        editingEntityId = "";
        tagDrawerOpen = false;
      }
      closeQuickPopover();
      updateTranslateUI({ showTagStudio: true, showDialogueStudio: false });
      return;
    }

    if (event.target.closest("[data-pop-open-dlg-studio]")) {
      const targetDlgId = popoverState.mode === "edit_dlg" ? popoverState.dlgId : "";
      if (targetDlgId) selectedDlgId = targetDlgId;
      closeQuickPopover();
      updateTranslateUI({ showDialogueStudio: true, showTagStudio: false });
      if (targetDlgId) {
        requestAnimationFrame(() => {
          const card = initializedForContainer?.querySelector(`.dialogue-card[data-dlg-id="${CSS.escape(targetDlgId)}"]`);
          if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
        });
      }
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
    if (
      (event.target.id === "popEditDlgPreset" && popoverState.mode === "edit_dlg") ||
      (event.target.id === "popDlgPreset" && popoverState.mode === "select" && popoverState.tab === "dialogue")
    ) {
      const isEdit = event.target.id === "popEditDlgPreset";
      const preset = getRelationPresets(ctx.state).find((p) => p.label.toLowerCase() === event.target.value.trim().toLowerCase());
      if (preset) {
        const spName = popoverEl.querySelector(isEdit ? "#popEditDlgSpeaker" : "#popDlgSpeaker")?.value?.trim() || "";
        const charEnt = findCharacterEntity(getState(), ctx.itemId, spName);
        const selfEl = document.getElementById(isEdit ? "popEditDlgSelf" : "popDlgSelf");
        const addrEl = document.getElementById(isEdit ? "popEditDlgAddr" : "popDlgAddr");
        const partEl = document.getElementById(isEdit ? "popEditDlgPart" : "popDlgPart");
        const styleWrap = popoverEl.querySelector(`[data-trait-mixer="${isEdit ? "pop_edit_style" : "pop_new_style"}"]`);
        const genderEl = document.getElementById(isEdit ? "popEditDlgGender" : "popDlgGender");
        let filledPron = false;
        if (selfEl && preset.self && !charEnt?.defaultSelfPronoun) {
          selfEl.value = preset.self;
          filledPron = true;
        }
        if (addrEl && preset.addr) {
          addrEl.value = preset.addr;
          filledPron = true;
        }
        if (partEl && preset.particle && !charEnt?.defaultParticle) {
          partEl.value = preset.particle;
          filledPron = true;
        }
        if (filledPron) {
          const pronDetails = popoverEl.querySelector(".pop-pron-details");
          if (pronDetails) pronDetails.open = true;
        }
        if (styleWrap && preset.style) setMixerInPopover(styleWrap, preset.style);
        if (genderEl && preset.gender && preset.gender !== "ไม่ระบุ" && (!charEnt?.gender || charEnt.gender === "ไม่ระบุ")) {
          genderEl.value = preset.gender;
        }
      }
    }
  });

  popoverEl.addEventListener("submit", (event) => {
    event.preventDefault();
    const ctx = latestContext;
    if (!ctx || !ctx.itemId || !popoverState) return;

    if (event.target.id === "popQuickTagForm") {
      popoverEl.querySelectorAll("[data-trait-mixer]").forEach((w) => {
        const inp = w.querySelector(".trait-mixer-input");
        if (inp?.value?.trim()) commitTraitMixerInput(w, inp, ctx.itemId);
      });
      const source = document.getElementById("popTagSource").value.trim();
      const target = document.getElementById("popTagTarget").value.trim();
      const categoryId = document.getElementById("popTagCat").value;
      const note = document.getElementById("popTagNote").value.trim();
      const gender = categoryId === "char" ? document.getElementById("popTagGender")?.value || "ไม่ระบุ" : "";
      const defaultSelfPronoun = categoryId === "char" ? document.getElementById("popTagDefSelf")?.value?.trim() || "" : "";
      const defaultParticle = categoryId === "char" ? document.getElementById("popTagDefPart")?.value?.trim() || "" : "";
      const defaultStyle = categoryId === "char" ? document.getElementById("popTagDefStyle")?.value?.trim() || "" : "";
      if (!source || !target) return;
      const existingId = popoverState.mode === "edit_entity" ? popoverState.entityId : undefined;
      const existing = existingId ? (ctx.itemData.entities || []).find((e) => e.id === existingId) : null;
      const amendBase = Boolean(document.getElementById("popTagAmendBase")?.checked);
      const refQuote = popoverState.mode === "select" ? popoverState.text || source : source;
      closeQuickPopover();
      toastMsg = existing
        ? `✅ อัปเดต Tag "${source} → ${target}" แล้ว`
        : `✅ ติด Tag "${source} → ${target}" ลงเนื้อหาเรียบร้อย`;
      upsertEntityTag(
        ctx.itemId,
        {
          ...(existing || {}),
          id: existingId,
          source,
          target,
          categoryId,
          note,
          gender,
          defaultSelfPronoun,
          defaultParticle,
          defaultStyle,
          scope: existing ? existing.scope : "group",
        },
        { amendBase, refParaIdx: ctx.state.translateState?.activeParaIdx ?? null, refQuote }
      );
      return;
    }

    if (event.target.id === "popEditDlgForm" && popoverState.mode === "edit_dlg") {
      popoverEl.querySelectorAll("[data-trait-mixer]").forEach((w) => {
        const inp = w.querySelector(".trait-mixer-input");
        if (inp?.value?.trim()) commitTraitMixerInput(w, inp, ctx.itemId);
      });
      const dlgId = popoverState.dlgId;
      const quote = document.getElementById("popEditDlgQuote")?.value?.trim() || "";
      const speaker = document.getElementById("popEditDlgSpeaker").value.trim();
      const listener = document.getElementById("popEditDlgListener").value.trim();
      const gender = document.getElementById("popEditDlgGender")?.value || "ไม่ระบุ";
      const relation = document.getElementById("popEditDlgPreset").value.trim();
      const speechStyle = document.getElementById("popEditDlgStyle")?.value?.trim() || "";
      const selfPronoun = document.getElementById("popEditDlgSelf").value.trim();
      const addressTerm = document.getElementById("popEditDlgAddr").value.trim();
      const particle = document.getElementById("popEditDlgPart").value.trim();
      const amendHead = Boolean(document.getElementById("popEditAmendHead")?.checked);
      closeQuickPopover();
      toastMsg = `✅ อัปเดตคู่สนทนา "${speaker || "ตัวละคร A"} → ${listener || "ตัวละคร B"}" แล้ว`;
      updateDialogueCard(
        ctx.itemId,
        dlgId,
        {
          ...(quote ? { quote } : {}),
          speaker: speaker || "ตัวละคร A",
          listener: listener || "ตัวละคร B",
          gender,
          relation: relation || "คู่สนทนา",
          speechStyle,
          selfPronoun,
          addressTerm,
          particle,
        },
        { amendHead, refParaIdx: ctx.state.translateState?.activeParaIdx ?? null }
      );
      return;
    }

    if (event.target.id === "popQuickDlgForm") {
      popoverEl.querySelectorAll("[data-trait-mixer]").forEach((w) => {
        const inp = w.querySelector(".trait-mixer-input");
        if (inp?.value?.trim()) commitTraitMixerInput(w, inp, ctx.itemId);
      });
      const quote = document.getElementById("popDlgQuote").value.trim();
      const speaker = document.getElementById("popDlgSpeaker").value.trim();
      const listener = document.getElementById("popDlgListener").value.trim();
      const gender = document.getElementById("popDlgGender")?.value || "ไม่ระบุ";
      const relVal = document.getElementById("popDlgPreset").value.trim();
      const speechStyle = document.getElementById("popDlgStyle")?.value?.trim() || "";
      const selfPronoun = document.getElementById("popDlgSelf")?.value?.trim() || "";
      const addressTerm = document.getElementById("popDlgAddr")?.value?.trim() || "";
      const particle = document.getElementById("popDlgPart")?.value?.trim() || "";
      const amendHead = Boolean(document.getElementById("popNewAmendHead")?.checked);
      if (!quote) return;
      closeQuickPopover();
      toastMsg = `💬 ติดคู่สนทนา "${speaker || "ตัวละคร A"} → ${listener || "ตัวละคร B"}" เรียบร้อยแล้ว`;
      addDialogueCard(
        ctx.itemId,
        {
          quote,
          speaker: speaker || "ตัวละคร A",
          listener: listener || "ตัวละคร B",
          gender,
          relation: relVal || "คู่สนทนา",
          speechStyle,
          selfPronoun,
          addressTerm,
          particle,
        },
        { amendHead, refParaIdx: ctx.state.translateState?.activeParaIdx ?? null }
      );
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

function syncPopoverPairProfile(isEdit, ctx) {
  if (!popoverEl || !ctx?.itemId) return;
  const sp = popoverEl.querySelector(isEdit ? "#popEditDlgSpeaker" : "#popDlgSpeaker")?.value?.trim() || "";
  const li = popoverEl.querySelector(isEdit ? "#popEditDlgListener" : "#popDlgListener")?.value?.trim() || "";
  const bannerEl = popoverEl.querySelector("#popPairGitBanner");
  if (!sp || !li) {
    if (bannerEl) bannerEl.innerHTML = "";
    return;
  }
  const saved = findBookDialogueProfile(getState(), sp, li, ctx.itemId);
  if (saved) {
    if (!isEdit) {
      const relEl = popoverEl.querySelector("#popDlgPreset");
      const genEl = popoverEl.querySelector("#popDlgGender");
      const selfEl = popoverEl.querySelector("#popDlgSelf");
      const addrEl = popoverEl.querySelector("#popDlgAddr");
      const partEl = popoverEl.querySelector("#popDlgPart");
      const styleWrap = popoverEl.querySelector('[data-trait-mixer="pop_new_style"]');
      if (relEl && saved.relation) relEl.value = saved.relation;
      if (genEl && saved.gender && saved.gender !== "ไม่ระบุ") genEl.value = saved.gender;
      let filled = false;
      if (selfEl && saved.selfPronoun) { selfEl.value = saved.selfPronoun; filled = true; }
      if (addrEl && saved.addressTerm) { addrEl.value = saved.addressTerm; filled = true; }
      if (partEl && saved.particle) { partEl.value = saved.particle; filled = true; }
      if (filled) {
        const det = popoverEl.querySelector(".pop-pron-details");
        if (det) det.open = true;
      }
      if (styleWrap && saved.speechStyle) setMixerInPopover(styleWrap, saved.speechStyle);
    }
    const amendId = isEdit ? "popEditAmendHead" : "popNewAmendHead";
    const showAmend = Boolean(saved.fromMilestone && saved.fromItemId && saved.fromItemId !== ctx.itemId);
    if (bannerEl) {
      bannerEl.innerHTML = `<div class="git-commit-hint">
        <small>🔀 ดึงค่าล่าสุดของ <strong>${esc(sp)} → ${esc(li)}</strong> (จาก <code>${esc(saved.chapterCode || "เรื่องนี้")}</code>) · ถ้าไม่แก้จะไม่บันทึกซ้ำ · ถ้าแก้จะ Commit จุดเปลี่ยนที่ตอนนี้</small>
        ${showAmend ? `<label class="git-amend-chk"><input id="${amendId}" type="checkbox" /> แก้ทับต้นทาง (<code>${esc(saved.chapterCode)}</code>) แทน</label>` : ""}
      </div>`;
    }
  } else if (bannerEl) {
    bannerEl.innerHTML = `<div class="git-commit-hint"><small>🌱 คู่สนทนาใหม่ — บันทึกแล้วจะจำค่าไว้ใช้ต่อทุกตอนอัตโนมัติ</small></div>`;
  }
}

function renderDialoguePopoverBody({ mode, ctx, dlg = null, selectedText = "" }) {
  const isEdit = mode === "edit_dlg";
  const formId = isEdit ? "popEditDlgForm" : "popQuickDlgForm";
  const quoteId = isEdit ? "popEditDlgQuote" : "popDlgQuote";
  const spId = isEdit ? "popEditDlgSpeaker" : "popDlgSpeaker";
  const liId = isEdit ? "popEditDlgListener" : "popDlgListener";
  const genderId = isEdit ? "popEditDlgGender" : "popDlgGender";
  const relId = isEdit ? "popEditDlgPreset" : "popDlgPreset";
  const styleId = isEdit ? "popEditDlgStyle" : "popDlgStyle";
  const selfId = isEdit ? "popEditDlgSelf" : "popDlgSelf";
  const addrId = isEdit ? "popEditDlgAddr" : "popDlgAddr";
  const partId = isEdit ? "popEditDlgPart" : "popDlgPart";
  const keyPrefix = isEdit ? "pop_edit" : "pop_new";

  const speakerVal = isEdit ? dlg?.speaker || "" : "";
  const listenerVal = isEdit ? dlg?.listener || "" : "";
  const quoteVal = isEdit ? dlg?.quote || "" : selectedText;
  const relVal = isEdit ? dlg?.relation || "" : "";
  const styleVal = isEdit ? dlg?.speechStyle || "" : "";
  const normalizeEmpty = (v) => {
    const s = String(v ?? "").trim();
    return s === "-" ? "" : s;
  };
  const selfVal = isEdit ? normalizeEmpty(dlg?.selfPronoun) : "";
  const addrVal = isEdit ? normalizeEmpty(dlg?.addressTerm) : "";
  const partVal = isEdit ? normalizeEmpty(dlg?.particle) : "";
  const explicitPronCount = [selfVal, addrVal, partVal].filter(Boolean).length;

  const charItems = buildCharacterComboItems(ctx.state, ctx.itemId);
  const relItems = buildRelationComboItems(ctx.state);
  const spChar = speakerVal ? findCharacterEntity(ctx.state, ctx.itemId, speakerVal) : null;
  const curGender = (isEdit && dlg?.gender && dlg.gender !== "ไม่ระบุ") ? dlg.gender : spChar?.gender || "ไม่ระบุ";
  const baseStyle = spChar
    ? resolveCharacterAtChapter(ctx.state, ctx.itemId, spChar)?.formattedStyle || spChar.defaultStyle || ""
    : "";

  return `
    <form id="${formId}" class="stack-col" style="gap:8px;">
      <div class="field-compact">
        <label for="${quoteId}">ประโยคบทพูดที่เลือก</label>
        <textarea id="${quoteId}" class="dialogue-quote" rows="2" required>${esc(quoteVal)}</textarea>
      </div>
      <div class="form-row-2">
        <div class="field-compact">
          <label for="${spId}">ผู้พูด</label>
          ${renderSmartCombobox({ comboKey: `${keyPrefix}_sp`, comboKind: "character", value: speakerVal, placeholder: "พิมพ์หรือเลือกตัวละคร...", inputId: spId, items: charItems })}
        </div>
        <div class="field-compact">
          <label for="${liId}">ผู้ฟัง</label>
          ${renderSmartCombobox({ comboKey: `${keyPrefix}_li`, comboKind: "character", value: listenerVal, placeholder: "พิมพ์หรือเลือกตัวละคร...", inputId: liId, items: charItems })}
        </div>
      </div>
      <div class="form-row-2">
        <div class="field-compact">
          <label for="${genderId}">เพศผู้พูด</label>
          <select id="${genderId}" class="select">
            ${GENDER_OPTIONS.map((g) => `<option value="${esc(g)}" ${curGender === g ? "selected" : ""}>${esc(g)}</option>`).join("")}
          </select>
        </div>
        <div class="field-compact">
          <label for="${relId}">ความสัมพันธ์ / บริบท</label>
          ${renderSmartCombobox({ comboKey: `${keyPrefix}_rel`, comboKind: "relation", value: relVal, placeholder: "พิมพ์หรือเลือกบริบท...", inputId: relId, items: relItems })}
        </div>
      </div>
      <div class="field-compact">
        <label>🎩 หมวก / ท่าที (+ปรับ / -ปิดชั่วคราว)</label>
        ${renderTraitMixer({ mixerKey: `${keyPrefix}_style`, inputId: styleId, value: styleVal, placeholder: baseStyle ? `เสริมแก่น: ${baseStyle}` : "เช่น +ขี้อ้อน -ทางการ", mode: "trait" })}
      </div>
      <details class="pop-pron-details" ${explicitPronCount > 0 ? "open" : ""}>
        <summary>▸ กำหนดสรรพนาม / คำเรียกคู่นี้${explicitPronCount > 0 ? ` <span class="chip ok">${explicitPronCount}</span>` : ""}</summary>
        <div class="pop-pron-body stack-col">
          <div class="form-row-2">
            <div class="field-compact">
              <label for="${selfId}">คำแทนตัวเอง</label>
              <input id="${selfId}" type="text" class="input" value="${esc(selfVal)}" placeholder="${spChar?.defaultSelfPronoun ? `จาก Tag: ${esc(spChar.defaultSelfPronoun)}` : "ว่าง = อัตโนมัติตามนิสัย"}" />
            </div>
            <div class="field-compact">
              <label for="${addrId}">คำเรียกอีกฝ่าย</label>
              <input id="${addrId}" type="text" class="input" value="${esc(addrVal)}" placeholder="ว่าง = อัตโนมัติตามนิสัย" />
            </div>
          </div>
          <div class="field-compact">
            <label for="${partId}">หางเสียง</label>
            <input id="${partId}" type="text" class="input" value="${esc(partVal)}" placeholder="${spChar?.defaultParticle ? `จาก Tag: ${esc(spChar.defaultParticle)}` : "ว่าง = อัตโนมัติตามนิสัย"}" />
          </div>
        </div>
      </details>
      <div id="popPairGitBanner">${(() => {
        if (!speakerVal || !listenerVal) return "";
        const saved = findBookDialogueProfile(ctx.state, speakerVal, listenerVal, ctx.itemId);
        if (!saved) return `<div class="git-commit-hint"><small>🌱 คู่สนทนาใหม่ — บันทึกแล้วจะจำค่าไว้ใช้ต่อทุกตอนอัตโนมัติ</small></div>`;
        const amendId = isEdit ? "popEditAmendHead" : "popNewAmendHead";
        const showAmend = Boolean(saved.fromMilestone && saved.fromItemId && saved.fromItemId !== ctx.itemId);
        return `<div class="git-commit-hint">
          <small>🔀 อิงค่าล่าสุดจาก <code>${esc(saved.chapterCode || "เรื่องนี้")}</code> · ไม่แก้ = ไม่บันทึกซ้ำ · แก้ = Commit จุดเปลี่ยนที่ตอนนี้</small>
          ${showAmend ? `<label class="git-amend-chk"><input id="${amendId}" type="checkbox" /> แก้ทับต้นทาง (<code>${esc(saved.chapterCode)}</code>) แทน</label>` : ""}
        </div>`;
      })()}</div>
      <div class="pop-actions">
        ${isEdit ? `<button type="button" class="mini-text-btn danger-text" data-pop-del-dlg="1">🗑️ ถอดออก</button>` : ""}
        <button type="button" class="mini-text-btn" data-pop-open-dlg-studio="1">⚙️ หน้าคู่สนทนา</button>
        <button type="submit" class="btn primary mini-submit" style="flex:0 0 auto;">${isEdit ? "บันทึก" : "✓ บันทึกคู่สนทนา"}</button>
      </div>
    </form>
  `;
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
      ${renderDialoguePopoverBody({ mode: "edit_dlg", ctx, dlg })}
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
          <label for="popTagNote">บริบท / โทนการแปล (ส่งให้ AI อ่าน)</label>
          <input id="popTagNote" type="text" class="input" value="${esc(ent.note || "")}" placeholder="เช่น เมืองหลวง ขุนนางเยอะ / น้องสาวอาร์เธอร์" />
        </div>
        <div id="popTagCharRow" class="stack-col" style="gap:6px;" ${ent.categoryId === "char" ? "" : "hidden"}>
          <div class="field-compact">
            <label for="popTagGender">เพศ</label>
            <select id="popTagGender" class="select">
              ${GENDER_OPTIONS.map((g) => `<option value="${esc(g)}" ${(ent.gender || "ไม่ระบุ") === g ? "selected" : ""}>${esc(g)}</option>`).join("")}
            </select>
          </div>
          <div class="field-compact">
            <label>แก่นนิสัย (+มี / -ห้ามมี)</label>
            ${(() => {
              const gOrder = getGroupOrderedItems(ctx.state, ctx.itemId);
              const chCode = gOrder.items.find((it) => it.id === ctx.itemId)?.code || ctx.itemId;
              const effStyle = ent.categoryId === "char" ? resolveCharacterAtChapter(ctx.state, ctx.itemId, ent)?.formattedStyle || ent.defaultStyle || "" : "";
              return `${renderTraitMixer({ mixerKey: "pop_tag_style", inputId: "popTagDefStyle", value: effStyle, placeholder: "เช่น +สุขุม -พูดหยาบ", mode: "trait" })}
                ${gOrder.currentIndex > 0 ? `<div class="git-commit-hint">
                  <small>🔀 แก้นิสัยใน ${esc(chCode)} = Commit จุดเปลี่ยนตั้งแต่ตอนนี้</small>
                  <label class="git-amend-chk"><input id="popTagAmendBase" type="checkbox" /> แก้ทับแก่นตั้งต้นแทน</label>
                </div>` : ""}`;
            })()}
          </div>
          <div class="form-row-2">
            <div class="field-compact">
              <label for="popTagDefSelf">คำแทนตัวประจำ</label>
              <input id="popTagDefSelf" type="text" class="input" value="${esc(ent.defaultSelfPronoun || "")}" placeholder="ว่าง = ตามนิสัย" />
            </div>
            <div class="field-compact">
              <label for="popTagDefPart">หางเสียงประจำ</label>
              <input id="popTagDefPart" type="text" class="input" value="${esc(ent.defaultParticle || "")}" placeholder="ว่าง = ตามนิสัย" />
            </div>
          </div>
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
          <label for="popTagNote">บริบท / โทนการแปล (ไม่บังคับ)</label>
          <input id="popTagNote" type="text" class="input" value="${existingMatch ? esc(existingMatch.note || "") : ""}" placeholder="เช่น เมืองหลวง ขุนนางเยอะ / น้องสาวอาร์เธอร์" />
        </div>
        <div id="popTagCharRow" class="stack-col" style="gap:6px;" ${(existingMatch?.categoryId || cats[0]?.id) === "char" ? "" : "hidden"}>
          <div class="field-compact">
            <label for="popTagGender">เพศ</label>
            <select id="popTagGender" class="select">
              ${GENDER_OPTIONS.map((g) => `<option value="${esc(g)}" ${(existingMatch?.gender || "ไม่ระบุ") === g ? "selected" : ""}>${esc(g)}</option>`).join("")}
            </select>
          </div>
          <div class="field-compact">
            <label>แก่นนิสัย (+มี / -ห้ามมี)</label>
            ${renderTraitMixer({ mixerKey: "pop_new_tag_style", inputId: "popTagDefStyle", value: existingMatch?.defaultStyle || "", placeholder: "เช่น +สุขุม -พูดหยาบ", mode: "trait" })}
          </div>
          <div class="form-row-2">
            <div class="field-compact">
              <label for="popTagDefSelf">คำแทนตัวประจำ</label>
              <input id="popTagDefSelf" type="text" class="input" value="${esc(existingMatch?.defaultSelfPronoun || "")}" placeholder="ว่าง = ตามนิสัย" />
            </div>
            <div class="field-compact">
              <label for="popTagDefPart">หางเสียงประจำ</label>
              <input id="popTagDefPart" type="text" class="input" value="${esc(existingMatch?.defaultParticle || "")}" placeholder="ว่าง = ตามนิสัย" />
            </div>
          </div>
        </div>
        <div class="pop-actions">
          <button type="button" class="mini-text-btn" data-pop-open-studio="1">⚙️ หน้า Tag เต็มจอ</button>
          <button type="submit" class="btn primary mini-submit" style="flex:0 0 auto;">✓ ติด Tag</button>
        </div>
      </form>
    `
        : renderDialoguePopoverBody({ mode: "new_dlg", ctx, selectedText })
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
  if (!skipDialogBound) {
    const skipDlg = document.getElementById("skipChapterDialog");
    const confirmBtn = document.getElementById("skipChapterConfirmBtn");
    const cancelBtn = document.getElementById("skipChapterCancelBtn");
    if (skipDlg && confirmBtn && cancelBtn) {
      skipDialogBound = true;
      confirmBtn.addEventListener("click", () => {
        const muteEl = document.getElementById("skipNoticeMuteToday");
        if (muteEl?.checked) {
          try {
            localStorage.setItem(SKIP_MUTE_KEY, getLocalDateKey());
          } catch {
            // ignore storage errors
          }
        }
        const jump = pendingSkipJump;
        pendingSkipJump = null;
        skipDlg.close();
        if (jump) performJumpToDoneChapter(jump.groupId, jump.targetId);
      });
      cancelBtn.addEventListener("click", () => {
        pendingSkipJump = null;
        skipDlg.close();
      });
      skipDlg.addEventListener("close", () => {
        pendingSkipJump = null;
      });
    }
  }

  if (initializedForContainer === container) return;
  initializedForContainer = container;

  attachTraitMixerHandlers(container, () => getCurrentContext()?.itemId || "", { onEditPreset: true });

  window.addEventListener("pagehide", () => {
    const editor = document.getElementById("fullSourceEditor");
    if (sourceInputTimer && editor && latestContext?.itemId) {
      clearTimeout(sourceInputTimer);
      sourceInputTimer = null;
      updateChapterSource(latestContext.itemId, editor.value);
    }
    const activeEl = document.activeElement;
    if (activeEl?.matches?.("textarea[data-para-edit-final], textarea[data-para-edit-source]")) {
      activeEl.dispatchEvent(new Event("change", { bubbles: true }));
    }
    flushPendingPersistence();
  });

  function handleContextualTranslateSearch() {
    if (getState().activeView !== "translate") return;
    const s = getState();
    if (s.translateState.showTagStudio) {
      if (tagStudioTab !== "list") {
        tagStudioTab = "list";
        rerender();
      }
      const input = document.getElementById("tagStudioSearchInput");
      if (input) {
        input.scrollIntoView({ behavior: "smooth", block: "center" });
        input.focus({ preventScroll: true });
        input.select();
      }
      return;
    }
    if (s.translateState.showDialogueStudio) {
      const input = document.getElementById("dlgStudioSearchInput");
      if (input) {
        input.focus({ preventScroll: true });
        input.select();
      }
      return;
    }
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
  }

  window.addEventListener("toggle-stage-search", handleContextualTranslateSearch);

  document.addEventListener("keydown", (event) => {
    const curState = getState();
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && curState.activeView === "translate" && !curState.showBookshelf) {
      event.preventDefault();
      handleContextualTranslateSearch();
      return;
    }
    if (
      (event.key === "ArrowLeft" || event.key === "ArrowRight") &&
      !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey &&
      curState.activeView === "translate" &&
      !curState.showBookshelf &&
      !curState.translateState.showTagStudio &&
      !curState.translateState.showDialogueStudio &&
      curState.translateState.activeStep === 4 &&
      !document.querySelector("dialog[open]")
    ) {
      const tag = document.activeElement?.tagName;
      if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
        event.preventDefault();
        navigateDoneChapter(getCurrentContext(), event.key === "ArrowLeft" ? -1 : 1);
        return;
      }
    }
    if (event.key === "Escape") {
      if (activeCombo) {
        activeCombo = null;
        rerender();
        return;
      }
      if (curState.translateState.showTagStudio && (tagDrawerOpen || editingEntityId)) {
        tagDrawerOpen = false;
        editingEntityId = "";
        editingMilestoneId = "";
        milestonePanelOpen = false;
        activeMixerKey = "";
        rerender();
        return;
      }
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
    if ((activeCombo || activeMixerKey) && !event.target.closest(".combo-wrap")) {
      activeCombo = null;
      activeMixerKey = "";
      document.querySelectorAll(".combo-dropdown").forEach((dd) => {
        dd.hidden = true;
      });
      document.querySelectorAll("[data-combo-input]").forEach((inp) => {
        inp.setAttribute("aria-expanded", "false");
      });
    }
  });

  container.addEventListener("mousedown", (event) => {
    const editPresetBtn = event.target.closest("[data-combo-edit-preset]");
    if (editPresetBtn) {
      event.preventDefault();
      event.stopPropagation();
      const kind = editPresetBtn.dataset.comboKind;
      const presetId = editPresetBtn.dataset.comboEditPreset;
      activeCombo = null;
      activeMixerKey = "";
      dlgStudioTab = "presets";
      if (kind === "style") {
        editingStylePresetId = presetId;
        styleFormOpen = true;
      } else {
        editingRelPresetId = presetId;
        relFormOpen = true;
      }
      if (!getState().translateState.showDialogueStudio) {
        updateTranslateUI({ showDialogueStudio: true, showTagStudio: false });
      } else {
        rerender();
      }
      return;
    }

    const delPresetBtn = event.target.closest("[data-combo-del-preset]");
    if (delPresetBtn) {
      if (delPresetBtn.dataset.mixerKey) return;
      event.preventDefault();
      event.stopPropagation();
      const kind = delPresetBtn.dataset.comboKind;
      const presetId = delPresetBtn.dataset.comboDelPreset;
      const key = delPresetBtn.dataset.comboKey;
      const dlgId = delPresetBtn.dataset.dlgId || "";
      if (kind === "style") deleteSpeechStylePreset(presetId, { silent: true });
      else deleteRelationPreset(presetId, { silent: true });
      activeCombo = { key, filter: activeCombo?.filter || "" };
      toastMsg = "🗑️ ลบคำออกจากคลังแล้ว";
      const wrap = container.querySelector(`[data-combo-wrap="${CSS.escape(key)}"]`);
      const dd = wrap?.querySelector(".combo-dropdown");
      if (dd) {
        const items = getComboItemsByKind(getState(), getCurrentContext()?.itemId, kind);
        dd.innerHTML = renderComboDropdownHtml(items, activeCombo.filter, { comboKey: key, comboKind: kind, dlgId });
        dd.hidden = false;
      }
      return;
    }

    const createBtn = event.target.closest("[data-combo-create]");
    if (createBtn) {
      event.preventDefault();
      const ctx = getCurrentContext();
      if (!ctx || !ctx.itemId) return;
      const dlgId = createBtn.dataset.dlgId;
      const comboKey = createBtn.dataset.comboKey || "";
      const comboKind = createBtn.dataset.comboKind;
      const newVal = createBtn.dataset.comboCreate;
      const curDlg = dlgId ? (ctx.itemData.dialogues || []).find((d) => d.id === dlgId) : null;
      activeCombo = null;
      if (!dlgId) {
        const inputEl = container.querySelector(`[data-combo-input="${CSS.escape(comboKey)}"]`);
        if (inputEl) inputEl.value = newVal;
        const dd = inputEl?.closest("[data-combo-wrap]")?.querySelector(".combo-dropdown");
        if (dd) dd.hidden = true;
        if (comboKind === "relation") {
          upsertRelationPreset({ label: newVal }, { silent: true });
          toastMsg = `✅ เพิ่ม "${newVal}" เข้าคลังความสัมพันธ์แล้ว`;
        } else {
          upsertSpeechStylePreset({ label: newVal, desc: "" }, { silent: true });
          toastMsg = `✅ เพิ่ม "${newVal}" เข้าคลังนิสัยการพูดแล้ว`;
        }
        return;
      }
      if (comboKind === "relation") {
        upsertRelationPreset({
          label: newVal,
          self: curDlg?.selfPronoun || "",
          addr: curDlg?.addressTerm || "",
          particle: curDlg?.particle || "",
          gender: curDlg?.gender || "ไม่ระบุ",
          style: curDlg?.speechStyle || "",
        });
        toastMsg = `✅ เพิ่ม "${newVal}" เข้าคลังความสัมพันธ์แล้ว (แก้ไข/ลบได้ในแท็บ 🗂️ คลังความสัมพันธ์ & นิสัย)`;
        updateDialogueCard(ctx.itemId, dlgId, { relation: newVal });
      } else {
        upsertSpeechStylePreset({ label: newVal, desc: "" });
        toastMsg = `✅ เพิ่ม "${newVal}" เข้าคลังนิสัยการพูดแล้ว (แก้ไข/ลบได้ในแท็บ 🗂️ คลังความสัมพันธ์ & นิสัย)`;
        updateDialogueCard(ctx.itemId, dlgId, { speechStyle: newVal });
      }
      return;
    }

    const pickBtn = event.target.closest("[data-combo-pick]");
    if (!pickBtn) return;
    event.preventDefault();
    const ctx = getCurrentContext();
    if (!ctx || !ctx.itemId) return;
    const dlgId = pickBtn.dataset.dlgId;
    const comboKey = pickBtn.dataset.comboKey || "";
    const comboKind = pickBtn.dataset.comboKind;
    const pickedVal = pickBtn.dataset.comboPick;
    activeCombo = null;

    if (!dlgId) {
      const inputEl = container.querySelector(`[data-combo-input="${CSS.escape(comboKey)}"]`);
      if (inputEl) inputEl.value = pickedVal;
      const dd = inputEl?.closest("[data-combo-wrap]")?.querySelector(".combo-dropdown");
      if (dd) dd.hidden = true;
      if (comboKey === "tl_rel_sp" && comboKind === "character") {
        const charEnt = findCharacterEntity(getState(), ctx.itemId, pickedVal);
        const genderEl = document.getElementById("tlRelGender");
        if (genderEl && charEnt?.gender && charEnt.gender !== "ไม่ระบุ") genderEl.value = charEnt.gender;
      } else if (comboKey === "tl_rel_preset" && comboKind === "relation") {
        const preset = getRelationPresets(getState()).find((p) => p.label.toLowerCase() === pickedVal.toLowerCase());
        if (preset) {
          const spName = document.getElementById("tlRelSpeaker")?.value?.trim() || "";
          const charEnt = findCharacterEntity(getState(), ctx.itemId, spName);
          const selfEl = document.getElementById("tlRelSelf");
          const addrEl = document.getElementById("tlRelAddr");
          const partEl = document.getElementById("tlRelPart");
          const genderEl = document.getElementById("tlRelGender");
          const styleWrap = container.querySelector('[data-trait-mixer="tl_rel_style"]');
          if (selfEl && preset.self && !charEnt?.defaultSelfPronoun) selfEl.value = preset.self;
          if (addrEl && preset.addr) addrEl.value = preset.addr;
          if (partEl && preset.particle && !charEnt?.defaultParticle) partEl.value = preset.particle;
          if (genderEl && preset.gender && preset.gender !== "ไม่ระบุ" && (!charEnt?.gender || charEnt.gender === "ไม่ระบุ")) {
            genderEl.value = preset.gender;
          }
          if (styleWrap && preset.style) {
            const coreNeg = new Set(
              parseTraitTokens(resolveCharacterAtChapter(getState(), ctx.itemId, charEnt)?.formattedStyle || "")
                .filter((t) => t.sign === "-")
                .map((t) => t.label.toLowerCase())
            );
            const filteredHat = parseTraitTokens(preset.style).filter((t) => t.sign !== "+" || !coreNeg.has(t.label.toLowerCase()));
            if (filteredHat.length) setMixerInPopover(styleWrap, filteredHat);
          }
        }
      }
      return;
    }

    if (comboKind === "character") {
      const field = comboKey.startsWith("li:") ? "listener" : "speaker";
      const cur = (ctx.itemData.dialogues || []).find((d) => d.id === dlgId);
      const nextSpeaker = field === "speaker" ? pickedVal : cur?.speaker;
      const nextListener = field === "listener" ? pickedVal : cur?.listener;
      const patch = { [field]: pickedVal };
      if (field === "speaker") {
        const charEnt = findCharacterEntity(getState(), ctx.itemId, pickedVal);
        if (charEnt?.gender && charEnt.gender !== "ไม่ระบุ") patch.gender = charEnt.gender;
      }
      const saved = findBookDialogueProfile(getState(), nextSpeaker, nextListener, ctx.itemId);
      if (saved?.fromMilestone) {
        patch.relation = saved.relation || "";
        patch.selfPronoun = saved.selfPronoun || "";
        patch.addressTerm = saved.addressTerm || "";
        patch.particle = saved.particle || "";
        patch.speechStyle = saved.speechStyle || "";
        if (!patch.gender && saved.gender && saved.gender !== "ไม่ระบุ") patch.gender = saved.gender;
      }
      updateDialogueCard(ctx.itemId, dlgId, patch);
    } else if (comboKind === "relation") {
      const preset = getRelationPresets(getState()).find((p) => p.label.toLowerCase() === pickedVal.toLowerCase());
      if (preset) {
        const cur = (ctx.itemData.dialogues || []).find((d) => d.id === dlgId);
        const charEnt = findCharacterEntity(getState(), ctx.itemId, cur?.speaker);
        const coreNeg = new Set(
          parseTraitTokens(resolveCharacterAtChapter(getState(), ctx.itemId, charEnt)?.formattedStyle || "")
            .filter((t) => t.sign === "-")
            .map((t) => t.label.toLowerCase())
        );
        const patch = { relation: preset.label };
        if (preset.self && !charEnt?.defaultSelfPronoun) patch.selfPronoun = preset.self;
        if (preset.addr) patch.addressTerm = preset.addr;
        if (preset.particle && !charEnt?.defaultParticle) patch.particle = preset.particle;
        if (preset.style) {
          const filteredHat = parseTraitTokens(preset.style).filter((t) => t.sign !== "+" || !coreNeg.has(t.label.toLowerCase()));
          if (filteredHat.length) patch.speechStyle = formatTraitTokens(filteredHat);
        }
        if (preset.gender && preset.gender !== "ไม่ระบุ" && (!charEnt?.gender || charEnt.gender === "ไม่ระบุ")) {
          patch.gender = preset.gender;
        }
        updateDialogueCard(ctx.itemId, dlgId, patch);
      } else {
        updateDialogueCard(ctx.itemId, dlgId, { relation: pickedVal });
      }
    } else if (comboKind === "style") {
      updateDialogueCard(ctx.itemId, dlgId, { speechStyle: pickedVal });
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
      return;
    }
    const comboInput = event.target.closest("[data-combo-input]");
    if (comboInput) {
      const key = comboInput.dataset.comboInput;
      if (activeCombo?.key !== key) {
        activeCombo = { key, filter: "" };
        const wrap = comboInput.closest("[data-combo-wrap]");
        const dd = wrap?.querySelector(".combo-dropdown");
        if (dd) {
          const kind = comboInput.dataset.comboKind;
          const items = getComboItemsByKind(getState(), getCurrentContext()?.itemId, kind);
          dd.innerHTML = renderComboDropdownHtml(items, "", {
            comboKey: key,
            comboKind: kind,
            dlgId: comboInput.dataset.dlgId || "",
          });
          dd.hidden = false;
        }
        comboInput.setAttribute("aria-expanded", "true");
      }
    }
  });

  container.addEventListener("focusout", (event) => {
    const comboInput = event.target.closest("[data-combo-input]");
    if (!comboInput) return;
    const key = comboInput.dataset.comboInput;
    setTimeout(() => {
      if (activeCombo?.key === key) {
        activeCombo = null;
        const wrap = comboInput.closest("[data-combo-wrap]");
        const dd = wrap?.querySelector(".combo-dropdown");
        if (dd) dd.hidden = true;
        comboInput.setAttribute("aria-expanded", "false");
      }
    }, 120);
  });

  container.addEventListener("keydown", (event) => {
    if (getState().activeView !== "translate") return;
    const comboInput = event.target.closest("[data-combo-input]");
    if (comboInput && event.key === "Enter") {
      event.preventDefault();
      activeCombo = null;
      const dd = comboInput.closest("[data-combo-wrap]")?.querySelector(".combo-dropdown");
      if (dd) dd.hidden = true;
      comboInput.setAttribute("aria-expanded", "false");
      comboInput.blur();
      return;
    }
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

    const selectParaBtn = event.target.closest("[data-select-para]");
    if (selectParaBtn) {
      const idx = Number(selectParaBtn.dataset.selectPara);
      if (Number.isInteger(idx) && idx >= 0) {
        if (event.shiftKey && lastSelectedParaAnchor !== null) {
          const from = Math.min(lastSelectedParaAnchor, idx);
          const to = Math.max(lastSelectedParaAnchor, idx);
          for (let i = from; i <= to; i++) selectedParas.add(i);
          window.getSelection?.()?.removeAllRanges?.();
        } else if (selectedParas.has(idx)) {
          selectedParas.delete(idx);
          lastSelectedParaAnchor = idx;
        } else {
          selectedParas.add(idx);
          lastSelectedParaAnchor = idx;
        }
        preserveAnchorAndRun(idx, () => {
          updateTranslateUI({ activeParaIdx: idx });
        });
      }
      return;
    }

    if (event.target.closest("[data-clear-para-select]")) {
      selectedParas.clear();
      lastSelectedParaAnchor = null;
      rerender();
      return;
    }

    if (event.target.closest("[data-select-next5]")) {
      const total = Math.max(
        splitParagraphs(itemData.sourceText).length,
        splitParagraphs(itemData.finalText || itemData.aiRawText).length,
        1
      );
      const start = Math.min(ts.activeParaIdx || 0, Math.max(total - 1, 0));
      const end = Math.min(total - 1, start + 4);
      selectedParas.clear();
      for (let i = start; i <= end; i++) selectedParas.add(i);
      lastSelectedParaAnchor = start;
      rerender();
      return;
    }

    const paraEl = event.target.closest("[data-para]");
    if (paraEl && !event.target.closest("button, textarea, input, select")) {
      const nextIdx = Number(paraEl.dataset.para);
      if (nextIdx !== ts.activeParaIdx) {
        if (!showPolishBar && ts.viewLayout !== "single") {
          container.querySelectorAll(".para-row.active").forEach((el) => el.classList.remove("active"));
          paraEl.classList.add("active");
          updateTranslateUI({ activeParaIdx: nextIdx }, { silent: true });
        } else {
          updateTranslateUI({ activeParaIdx: nextIdx });
        }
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

    const navDoneBtn = event.target.closest("[data-nav-done-chapter]");
    if (navDoneBtn) {
      navigateDoneChapter(ctx, Number(navDoneBtn.dataset.navDoneChapter));
      return;
    }

    const stepBtn = event.target.closest("[data-step]");
    if (stepBtn) {
      toastMsg = "";
      polishPending = null;
      selectedParas.clear();
      lastSelectedParaAnchor = null;
      const nextStep = Number(stepBtn.dataset.step);
      if (nextStep === 2) {
        updateTranslateUI({ activeStep: 2, leftLayer: "source", rightLayer: "tagged", singleLayer: "tagged", prevSingleLayer: "source" });
      } else if (nextStep === 3) {
        updateTranslateUI({ activeStep: 3, leftLayer: "tagged", rightLayer: "final", singleLayer: "final", prevSingleLayer: "tagged" });
      } else {
        setTranslateStep(nextStep);
      }
      return;
    }

    if (event.target.closest("[data-clear-source]")) {
      if (!(itemData.sourceText || "").trim()) return;
      if (!window.confirm("ต้องการล้างข้อความต้นฉบับทั้งหมดของตอนนี้หรือไม่? (สามารถกดกู้คืนได้ทันทีจากแถบแจ้งเตือน)")) {
        return;
      }
      lastClearedSource = { itemId, text: itemData.sourceText };
      toastMsg = "🗑️ ล้างข้อความต้นฉบับแล้ว";
      updateChapterSource(itemId, "");
      return;
    }

    if (event.target.closest("[data-undo-clear-source]")) {
      if (lastClearedSource && lastClearedSource.itemId === itemId) {
        const restored = lastClearedSource.text;
        lastClearedSource = null;
        toastMsg = "↩️ กู้คืนข้อความต้นฉบับเรียบร้อยแล้ว";
        updateChapterSource(itemId, restored);
      }
      return;
    }

    if (event.target.closest("[data-toggle-chapter-done]")) {
      const nextStatus = toggleChapterDoneStatus(itemId);
      toastMsg =
        nextStatus === "done"
          ? "✅ ทำเครื่องหมายตอนนี้ว่าเสร็จแล้ว — ครั้งหน้ากดเข้ามาจะเปิดที่ขั้น 4 อัตโนมัติ"
          : "📝 เปลี่ยนสถานะตอนนี้เป็นแบบร่างแล้ว";
      rerender();
      return;
    }

    if (event.target.closest("[data-toggle-polish]")) {
      showPolishBar = !showPolishBar;
      rerender();
      return;
    }

    if (event.target.closest("[data-dismiss-demo-banner]")) {
      demoBannerDismissed = true;
      rerender();
      return;
    }

    if (event.target.closest("[data-copy-formatted]")) {
      const expPrefs = getExportPrefs(state);
      const formatted = formatNovelForExport(itemData.finalText || itemData.aiRawText || "", {
        preset: expPrefs.preset,
        splitDialogue: expPrefs.splitDialogue,
        splitAfterDialogue: expPrefs.splitAfterDialogue,
        skipShortQuotes: expPrefs.skipShortQuotes,
      });
      if (navigator.clipboard?.writeText) {
        navigator.clipboard
          .writeText(formatted.plainText)
          .then(() => {
            if (getActiveItem(getState())?.id !== itemId) return;
            toastMsg = `📋 คัดลอกนิยายจัดหน้าแล้ว (${formatted.blocks.length} บล็อก) พร้อมวางลงเว็บนิยาย!`;
            rerender();
          })
          .catch(() => {
            if (getActiveItem(getState())?.id !== itemId) return;
            toastMsg = "⚠️ คัดลอกอัตโนมัติไม่สำเร็จ — กรุณากด Cmd+C จากหน้าอ่าน";
            rerender();
          });
      } else {
        toastMsg = "⚠️ เบราว์เซอร์ไม่อนุญาตคัดลอกอัตโนมัติ — กรุณากด Cmd+C จากหน้าอ่าน";
        rerender();
      }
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
      tagStudioTab = "list";
      tagDrawerOpen = false;
      editingEntityId = "";
      editingCatId = "";
      catFormOpen = false;
      updateTranslateUI({ showTagStudio: true, showDialogueStudio: false });
      return;
    }

    if (event.target.closest("[data-close-tag-studio]")) {
      editingEntityId = "";
      editingCatId = "";
      editingMilestoneId = "";
      milestonePanelOpen = false;
      tagDrawerOpen = false;
      catFormOpen = false;
      tagStudioTab = "list";
      tagCommitSourceFilter = "";
      updateTranslateUI({ showTagStudio: false });
      return;
    }

    const viewTagCommitsBtn = event.target.closest("[data-view-tag-commits]");
    if (viewTagCommitsBtn) {
      tagCommitSourceFilter = viewTagCommitsBtn.dataset.viewTagCommits || "";
      tagStudioCatFilter = "all";
      tagStudioTab = "commits";
      rerender();
      return;
    }

    if (event.target.closest("[data-clear-tag-commit-source]")) {
      tagCommitSourceFilter = "";
      rerender();
      return;
    }

    const revertCommitBtn = event.target.closest("[data-revert-tag-commit]");
    if (revertCommitBtn) {
      const cid = revertCommitBtn.dataset.revertTagCommit;
      const res = revertTagCommit(itemId, cid);
      if (res?.ok) {
        toastMsg = `↩️ ย้อนค่า Tag "${res.source} → ${res.target}" เรียบร้อยแล้ว`;
      } else {
        toastMsg = res?.message || "⚠️ ไม่สามารถย้อนค่า Commit นี้ได้";
      }
      rerender();
      return;
    }

    const delCommitBtn = event.target.closest("[data-del-tag-commit]");
    if (delCommitBtn) {
      toastMsg = "🗑️ ลบรายการประวัติ Commit แล้ว";
      deleteTagCommit(itemId, delCommitBtn.dataset.delTagCommit);
      return;
    }

    const toggleScopeBtn = event.target.closest("[data-toggle-entity-scope]");
    if (toggleScopeBtn) {
      const nextScope = toggleEntityScope(itemId, toggleScopeBtn.dataset.toggleEntityScope);
      toastMsg =
        nextScope === "group"
          ? "🌐 ขยายขอบเขต Tag นี้ให้ใช้ตรงกันทั้งเรื่องแล้ว"
          : "📄 เปลี่ยนขอบเขต Tag นี้เป็นเฉพาะตอนนี้แล้ว";
      rerender();
      return;
    }

    const tagSubBtn = event.target.closest("[data-tag-sub]");
    if (tagSubBtn) {
      tagStudioTab = tagSubBtn.dataset.tagSub;
      rerender();
      return;
    }

    if (event.target.closest("[data-open-new-tag]")) {
      editingEntityId = "";
      editingMilestoneId = "";
      milestonePanelOpen = false;
      tagDrawerOpen = true;
      rerender();
      requestAnimationFrame(() => document.getElementById("entSource")?.focus());
      return;
    }

    if (event.target.closest("[data-close-tag-drawer]")) {
      tagDrawerOpen = false;
      editingEntityId = "";
      editingMilestoneId = "";
      milestonePanelOpen = false;
      activeCombo = null;
      activeMixerKey = "";
      rerender();
      return;
    }

    if (event.target.closest("[data-open-dlg-studio]")) {
      closeQuickPopover();
      dlgStudioTab = "cards";
      updateTranslateUI({ showDialogueStudio: true, showTagStudio: false });
      return;
    }

    if (event.target.closest("[data-open-timeline-studio]")) {
      closeQuickPopover();
      dlgStudioTab = "timeline";
      updateTranslateUI({ showDialogueStudio: true, showTagStudio: false });
      return;
    }

    if (event.target.closest("[data-close-dlg-studio]")) {
      selectedDlgId = "";
      editingDlgId = "";
      editingRelPresetId = "";
      editingStylePresetId = "";
      relFormOpen = false;
      styleFormOpen = false;
      tlRelFormOpen = false;
      editingTlRelId = "";
      tlCharFormOpen = false;
      editingTlCharTarget = null;
      dlgStudioTab = "cards";
      activeCombo = null;
      updateTranslateUI({ showDialogueStudio: false });
      return;
    }

    const dlgTabBtn = event.target.closest("[data-dlg-tab]");
    if (dlgTabBtn) {
      dlgStudioTab = dlgTabBtn.dataset.dlgTab;
      activeCombo = null;
      rerender();
      return;
    }

    const tlSubBtn = event.target.closest("[data-tl-sub]");
    if (tlSubBtn) {
      timelineSubTab = tlSubBtn.dataset.tlSub;
      activeCombo = null;
      rerender();
      return;
    }

    if (event.target.closest("[data-toggle-tl-rel-form]")) {
      if (editingTlRelId) {
        editingTlRelId = "";
        tlRelFormOpen = true;
      } else {
        tlRelFormOpen = !tlRelFormOpen;
      }
      rerender();
      return;
    }

    if (event.target.closest("[data-cancel-tl-rel]")) {
      editingTlRelId = "";
      tlRelFormOpen = false;
      rerender();
      return;
    }

    const editTlRelBtn = event.target.closest("[data-edit-tl-rel]");
    if (editTlRelBtn) {
      editingTlRelId = editTlRelBtn.dataset.editTlRel;
      tlRelFormOpen = true;
      rerender();
      return;
    }

    const jumpEditTlRelBtn = event.target.closest("[data-jump-edit-tl-rel]");
    if (jumpEditTlRelBtn) {
      dlgStudioTab = "timeline";
      timelineSubTab = "relations";
      editingTlRelId = jumpEditTlRelBtn.dataset.jumpEditTlRel;
      tlRelFormOpen = true;
      rerender();
      return;
    }

    const delTlRelBtn = event.target.closest("[data-del-tl-rel]");
    if (delTlRelBtn) {
      const msId = delTlRelBtn.dataset.delTlRel;
      if (editingTlRelId === msId) editingTlRelId = "";
      toastMsg = "🗑️ ลบกฎความสัมพันธ์ออกจากไทม์ไลน์แล้ว";
      deleteRelationMilestone(itemId, msId);
      return;
    }

    if (event.target.closest("[data-toggle-tl-char-form]")) {
      if (editingTlCharTarget) {
        editingTlCharTarget = null;
        tlCharFormOpen = true;
      } else {
        tlCharFormOpen = !tlCharFormOpen;
      }
      rerender();
      return;
    }

    if (event.target.closest("[data-cancel-tl-char]")) {
      editingTlCharTarget = null;
      tlCharFormOpen = false;
      rerender();
      return;
    }

    const editTlCharBtn = event.target.closest("[data-edit-tl-char]");
    if (editTlCharBtn) {
      editingTlCharTarget = {
        milestoneId: editTlCharBtn.dataset.editTlChar,
        entityId: editTlCharBtn.dataset.tlCharEnt,
        ownerItemId: editTlCharBtn.dataset.tlCharOwner || itemId,
      };
      tlCharFormOpen = true;
      rerender();
      return;
    }

    const delTlCharBtn = event.target.closest("[data-del-tl-char]");
    if (delTlCharBtn) {
      const msId = delTlCharBtn.dataset.delTlChar;
      const entId = delTlCharBtn.dataset.tlCharEnt;
      const ownerId = delTlCharBtn.dataset.tlCharOwner || itemId;
      if (editingTlCharTarget?.milestoneId === msId) editingTlCharTarget = null;
      toastMsg = "🗑️ ลบจุดเปลี่ยนพัฒนาการตัวละครแล้ว";
      deleteEntityMilestone(ownerId, entId, msId);
      return;
    }

    const toggleEditDlgBtn = event.target.closest("[data-toggle-edit-dlg]");
    if (toggleEditDlgBtn) {
      const id = toggleEditDlgBtn.dataset.toggleEditDlg;
      editingDlgId = editingDlgId === id ? "" : id;
      selectedDlgId = id;
      activeCombo = null;
      rerender();
      return;
    }

    if (event.target.closest("[data-toggle-rel-form]")) {
      if (editingRelPresetId) {
        editingRelPresetId = "";
        relFormOpen = true;
      } else {
        relFormOpen = !relFormOpen;
      }
      rerender();
      return;
    }

    const editRelBtn = event.target.closest("[data-edit-rel-preset]");
    if (editRelBtn) {
      editingRelPresetId = editRelBtn.dataset.editRelPreset;
      relFormOpen = true;
      rerender();
      return;
    }

    if (event.target.closest("[data-cancel-rel-preset]")) {
      editingRelPresetId = "";
      relFormOpen = false;
      rerender();
      return;
    }

    const delRelBtn = event.target.closest("[data-del-rel-preset]");
    if (delRelBtn) {
      if (editingRelPresetId === delRelBtn.dataset.delRelPreset) editingRelPresetId = "";
      toastMsg = "🗑️ ลบความสัมพันธ์ออกจากคลังแล้ว";
      deleteRelationPreset(delRelBtn.dataset.delRelPreset);
      return;
    }

    if (event.target.closest("[data-toggle-style-form]")) {
      if (editingStylePresetId) {
        editingStylePresetId = "";
        styleFormOpen = true;
      } else {
        styleFormOpen = !styleFormOpen;
      }
      rerender();
      return;
    }

    const editStyleBtn = event.target.closest("[data-edit-style-preset]");
    if (editStyleBtn) {
      editingStylePresetId = editStyleBtn.dataset.editStylePreset;
      styleFormOpen = true;
      rerender();
      return;
    }

    if (event.target.closest("[data-cancel-style-preset]")) {
      editingStylePresetId = "";
      styleFormOpen = false;
      rerender();
      return;
    }

    const delStyleBtn = event.target.closest("[data-del-style-preset]");
    if (delStyleBtn) {
      if (editingStylePresetId === delStyleBtn.dataset.delStylePreset) editingStylePresetId = "";
      toastMsg = "🗑️ ลบนิสัยการพูดออกจากคลังแล้ว";
      deleteSpeechStylePreset(delStyleBtn.dataset.delStylePreset);
      return;
    }

    if (event.target.closest("[data-reset-dlg-presets]")) {
      toastMsg = "↺ คืนค่า Preset เริ่มต้นเรียบร้อยแล้ว (คำที่เพิ่มเองยังอยู่ครบ)";
      resetDefaultDialoguePresets();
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

    if (event.target.closest("[data-toggle-cat-form]")) {
      if (editingCatId) {
        editingCatId = "";
        catFormOpen = true;
      } else {
        catFormOpen = !catFormOpen;
      }
      rerender();
      return;
    }

    const editCatBtn = event.target.closest("[data-edit-cat]");
    if (editCatBtn) {
      editingCatId = editCatBtn.dataset.editCat;
      catFormOpen = true;
      rerender();
      return;
    }

    if (event.target.closest("[data-cancel-edit-cat]")) {
      editingCatId = "";
      catFormOpen = false;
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

    if (event.target.closest("[data-cancel-edit-ent]")) {
      tagDrawerOpen = false;
      editingEntityId = "";
      editingMilestoneId = "";
      milestonePanelOpen = false;
      activeCombo = null;
      activeMixerKey = "";
      rerender();
      return;
    }

    if (event.target.closest("[data-toggle-ms-panel]")) {
      milestonePanelOpen = !milestonePanelOpen;
      if (!milestonePanelOpen) editingMilestoneId = "";
      rerender();
      return;
    }

    const editMsBtn = event.target.closest("[data-edit-milestone]");
    if (editMsBtn) {
      editingMilestoneId = editMsBtn.dataset.editMilestone;
      milestonePanelOpen = true;
      rerender();
      return;
    }

    if (event.target.closest("[data-cancel-milestone]")) {
      editingMilestoneId = "";
      rerender();
      return;
    }

    const delMsBtn = event.target.closest("[data-del-milestone]");
    if (delMsBtn) {
      const msId = delMsBtn.dataset.delMilestone;
      const entId = delMsBtn.dataset.msEntity;
      if (editingMilestoneId === msId) editingMilestoneId = "";
      toastMsg = "🗑️ ลบจุดเปลี่ยนพัฒนาการแล้ว";
      deleteEntityMilestone(itemId, entId, msId);
      return;
    }

    const saveMsBtn = event.target.closest("[data-save-milestone]");
    if (saveMsBtn) {
      const entId = saveMsBtn.dataset.saveMilestone;
      container.querySelectorAll(".milestone-editor-box [data-trait-mixer]").forEach((w) => {
        const inp = w.querySelector(".trait-mixer-input");
        if (inp?.value?.trim()) commitTraitMixerInput(w, inp, itemId);
      });
      const fromItemId = document.getElementById("msFromItem")?.value || itemId;
      const direction = document.getElementById("msDirection")?.value || "growth";
      const domain = document.getElementById("msDomain")?.value || "trait";
      const traitDelta = document.getElementById("msTraitDelta")?.value?.trim() || "";
      const skillDelta = document.getElementById("msSkillDelta")?.value?.trim() || "";
      const trigger = document.getElementById("msTrigger")?.value?.trim() || "";
      if (!traitDelta && !skillDelta && !trigger) {
        toastMsg = "⚠️ กรุณาระบุนิสัยที่เปลี่ยน ทักษะ หรือเหตุกระตุ้นอย่างน้อย 1 ช่อง";
        rerender();
        return;
      }
      const wasEditing = editingMilestoneId;
      editingMilestoneId = "";
      milestonePanelOpen = true;
      toastMsg = wasEditing ? "✅ อัปเดตจุดเปลี่ยนพัฒนาการแล้ว" : "✅ เพิ่มจุดเปลี่ยนพัฒนาการแล้ว";
      upsertEntityMilestone(itemId, entId, {
        id: wasEditing || undefined,
        fromItemId,
        direction,
        domain,
        traitDelta,
        skillDelta,
        trigger,
      });
      return;
    }

    const editRelMsBtn = event.target.closest("[data-edit-rel-ms]");
    if (editRelMsBtn) {
      editingRelMilestoneId = editRelMsBtn.dataset.editRelMs;
      rerender();
      return;
    }

    if (event.target.closest("[data-cancel-rel-ms]")) {
      editingRelMilestoneId = "";
      rerender();
      return;
    }

    const delRelMsBtn = event.target.closest("[data-del-rel-ms]");
    if (delRelMsBtn) {
      const msId = delRelMsBtn.dataset.delRelMs;
      if (editingRelMilestoneId === msId) editingRelMilestoneId = "";
      toastMsg = "🗑️ ลบจุดเปลี่ยนความสัมพันธ์แล้ว";
      deleteRelationMilestone(itemId, msId);
      return;
    }

    const saveRelMsBtn = event.target.closest("[data-save-rel-ms]");
    if (saveRelMsBtn) {
      const dlgId = saveRelMsBtn.dataset.saveRelMs;
      const cardEl = container.querySelector(`.dialogue-card[data-dlg-id="${CSS.escape(dlgId)}"]`);
      cardEl?.querySelectorAll("[data-trait-mixer]").forEach((w) => {
        const inp = w.querySelector(".trait-mixer-input");
        if (inp?.value?.trim()) commitTraitMixerInput(w, inp, itemId);
      });
      const freshData = getTranslateItemData(getState(), itemId);
      const dlg = (freshData.dialogues || []).find((d) => d.id === dlgId);
      if (!dlg) return;
      const fromItemId = document.getElementById(`relMsFrom_${dlgId}`)?.value || itemId;
      const direction = document.getElementById(`relMsDir_${dlgId}`)?.value || "shift";
      const trigger = document.getElementById(`relMsTrigger_${dlgId}`)?.value?.trim() || "";
      const wasEditing = editingRelMilestoneId;
      editingRelMilestoneId = "";
      toastMsg = `✅ บันทึกกฎความสัมพันธ์ "${dlg.speaker} → ${dlg.listener}" ลง Timeline แล้ว`;
      upsertRelationMilestone(itemId, {
        id: wasEditing || undefined,
        speaker: dlg.speaker,
        listener: dlg.listener,
        gender: dlg.gender || "ไม่ระบุ",
        fromItemId,
        direction,
        relation: dlg.relation || "",
        selfPronoun: dlg.selfPronoun || "",
        addressTerm: dlg.addressTerm || "",
        particle: dlg.particle || "",
        speechStyle: dlg.speechStyle || "",
        trigger,
      });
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
      editingMilestoneId = "";
      milestonePanelOpen = false;
      tagDrawerOpen = true;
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
      const count = globalRenameEntity(ent.source, targetToUse, itemId);
      toastMsg =
        count > 0
          ? `🔁 Global Rename สำเร็จ: อัปเดต "${ent.source} → ${targetToUse}" ใน ${count} ตอนทั่วทั้งกลุ่ม`
          : `🔁 "${ent.source} → ${targetToUse}" ตรงกันทุกตอนในกลุ่มนี้แล้ว`;
      rerender();
      return;
    }

    if (event.target.closest("[data-cancel-scan]")) {
      cancelScanStream();
      toastMsg = "⏹️ กำลังหยุดสแกนชั่วคราว...";
      rerender();
      return;
    }

    if (event.target.closest("[data-dismiss-scan-job]")) {
      clearScanJob();
      return;
    }

    if (event.target.closest("[data-resume-scan]")) {
      if (getState().aiBusy || getState().scanningPara) return;
      toastMsg = "";
      runAutoScan(itemId, { resume: true }).then((res) => {
        if (getActiveItem(getState())?.id !== itemId) return;
        toastMsg = res.message || "";
        rerender();
      });
      return;
    }

    if (event.target.closest("[data-scan-selected]")) {
      if (getState().aiBusy || getState().scanningPara) return;
      const srcCount = splitParagraphs(itemData.sourceText).length;
      const selList = [...selectedParas].filter((n) => n >= 0 && n < srcCount).sort((a, b) => a - b);
      if (selList.length === 0) {
        toastMsg = "⚠️ กรุณาเลือกย่อหน้าที่ต้องการสแกนก่อนครับ";
        rerender();
        return;
      }
      toastMsg = "";
      selectedParas.clear();
      lastSelectedParaAnchor = null;
      runAutoScan(itemId, { paraIndices: selList, resume: false }).then((res) => {
        if (getActiveItem(getState())?.id !== itemId) return;
        toastMsg = res.message || "";
        rerender();
      });
      return;
    }

    const scanParaBtn = event.target.closest("[data-scan-para]");
    if (scanParaBtn) {
      if (getState().aiBusy || getState().scanningPara) return;
      const paraIdx = Number(scanParaBtn.dataset.scanPara);
      if (!Number.isFinite(paraIdx) || paraIdx < 0) return;
      toastMsg = `⏳ กำลังสแกน Tag & คู่สนทนาย่อหน้า ¶${paraIdx + 1}...`;
      preserveAnchorAndRun(paraIdx, () => {
        updateTranslateUI({ activeParaIdx: paraIdx });
      });
      runScanSingleParagraph(itemId, paraIdx).then((res) => {
        if (getActiveItem(getState())?.id !== itemId) return;
        toastMsg = res.message || "";
        preserveAnchorAndRun(paraIdx, () => rerender());
      });
      return;
    }

    if (event.target.closest("[data-run-auto]")) {
      if (getState().aiBusy || getState().scanningPara) return;
      toastMsg = "";
      runAutoScan(itemId, { resume: false }).then((res) => {
        if (getActiveItem(getState())?.id !== itemId) return;
        toastMsg = res.ok ? "" : res.message || "";
        rerender();
      });
      return;
    }

    if (event.target.closest("[data-add-dlg]")) {
      dlgStudioTab = "cards";
      const newId = addDialogueCard(itemId);
      if (newId) {
        editingDlgId = newId;
        selectedDlgId = newId;
      }
      return;
    }

    const jumpCommitBtn = event.target.closest("[data-jump-commit-ref]");
    if (jumpCommitBtn) {
      const refItem = jumpCommitBtn.dataset.refItem || itemId;
      const refPara = Math.max(0, Number(jumpCommitBtn.dataset.refPara) || 0);
      if (refItem && refItem !== itemId) {
        setActiveGroupItem(ctx.groupId, refItem);
      }
      const refData = getTranslateItemData(getState(), refItem);
      const targetStep = (refData.finalText || refData.aiRawText || "").trim() ? 3 : 2;
      updateTranslateUI({
        showDialogueStudio: false,
        showTagStudio: false,
        activeStep: targetStep,
        activeParaIdx: refPara,
      });
      requestAnimationFrame(() => {
        const row = container.querySelector(`[data-para="${refPara}"]`);
        if (row) {
          row.scrollIntoView({ behavior: "smooth", block: "center" });
          row.classList.add("is-ref-flash");
          setTimeout(() => row.classList.remove("is-ref-flash"), 1800);
        }
      });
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
        activeStep: ts.activeStep === 1 || ts.activeStep === 4 ? 2 : ts.activeStep,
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

    if (event.target.closest("[data-cancel-translate]")) {
      cancelTranslateStream();
      toastMsg = "⏹️ กำลังหยุดแปลชั่วคราว...";
      rerender();
      return;
    }

    if (event.target.closest("[data-dismiss-job]")) {
      clearTranslateJob();
      return;
    }

    if (event.target.closest("[data-resume-translate]")) {
      if (getState().aiBusy) return;
      toastMsg = "";
      updateTranslateUI({ leftLayer: "tagged", rightLayer: "final", singleLayer: "final", prevSingleLayer: "tagged" });
      runTranslate(itemId, { resume: true }).then((res) => {
        if (getActiveItem(getState())?.id !== itemId) return;
        toastMsg = res.message || "";
        rerender();
      });
      return;
    }

    if (event.target.closest("[data-run-translate]")) {
      if (getState().aiBusy) return;
      toastMsg = "";
      updateTranslateUI({ leftLayer: "tagged", rightLayer: "final", singleLayer: "final", prevSingleLayer: "tagged" });
      runTranslate(itemId, { resume: false }).then((res) => {
        if (getActiveItem(getState())?.id !== itemId) return;
        toastMsg = res.hadPreviousFinal
          ? `${res.message || "✅ แปลเสร็จแล้ว"} · เก็บฉบับก่อนหน้าไว้ใน Undo`
          : res.message || "";
        rerender();
      });
      return;
    }

    const retransBtn = event.target.closest("[data-retrans-para]");
    if (retransBtn) {
      if (getState().aiBusy || getState().retranslatingPara) return;
      const paraIdx = Number(retransBtn.dataset.retransPara);
      if (!Number.isFinite(paraIdx) || paraIdx < 0) return;
      toastMsg = `⏳ กำลังแปลใหม่ย่อหน้า ¶${paraIdx + 1}...`;
      const ensureLayer =
        ts.viewLayout === "single"
          ? ts.singleLayer !== "final" && ts.singleLayer !== "ai_raw"
            ? { singleLayer: "final" }
            : {}
          : ts.rightLayer !== "final" && ts.rightLayer !== "ai_raw"
            ? { rightLayer: "final" }
            : {};
      preserveAnchorAndRun(paraIdx, () => {
        if (Object.keys(ensureLayer).length) {
          updateTranslateUI({ activeParaIdx: paraIdx, ...ensureLayer });
        } else {
          updateTranslateUI({ activeParaIdx: paraIdx });
        }
      });
      runRetranslateParagraph(itemId, paraIdx).then((res) => {
        if (getActiveItem(getState())?.id !== itemId) return;
        toastMsg = res.message || "";
        preserveAnchorAndRun(paraIdx, () => rerender());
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
      const pid = presetBtn.dataset.polishPreset;
      if (selectedPolishPresets.has(pid)) {
        selectedPolishPresets.delete(pid);
      } else {
        selectedPolishPresets.add(pid);
      }
      rerender();
      return;
    }

    if (event.target.closest("[data-cancel-batch-para]")) {
      cancelBatchParaJob();
      toastMsg = "⏹️ กำลังยกเลิกงานชุดย่อหน้า...";
      rerender();
      return;
    }

    if (event.target.closest("[data-retrans-selected]")) {
      if (getState().aiBusy || getState().retranslatingPara) return;
      const srcCount = splitParagraphs(itemData.sourceText).length;
      const totalCount = Math.max(srcCount, splitParagraphs(itemData.finalText || itemData.aiRawText).length, 1);
      const targetIndices = getSelectedTargetIndices(getState(), totalCount).filter((i) => i < srcCount);
      if (targetIndices.length === 0) {
        toastMsg = "⚠️ ไม่พบข้อความต้นฉบับในย่อหน้าที่เลือก";
        rerender();
        return;
      }
      const ensureLayer =
        ts.viewLayout === "single"
          ? ts.singleLayer !== "final" && ts.singleLayer !== "ai_raw"
            ? { singleLayer: "final" }
            : {}
          : ts.rightLayer !== "final" && ts.rightLayer !== "ai_raw"
            ? { rightLayer: "final" }
            : {};
      if (Object.keys(ensureLayer).length) updateTranslateUI(ensureLayer);
      const combinedInstruction = buildCombinedPolishInstruction();
      if (targetIndices.length === 1) {
        const idx = targetIndices[0];
        toastMsg = `⏳ กำลังแปลใหม่ย่อหน้า ¶${idx + 1}...`;
        rerender();
        runRetranslateParagraph(itemId, idx, { instruction: combinedInstruction }).then((res) => {
          if (getActiveItem(getState())?.id !== itemId) return;
          toastMsg = res.message || "";
          preserveAnchorAndRun(idx, () => rerender());
        });
      } else {
        toastMsg = isGeminiReady(getState())
          ? `⏳ กำลังแปลใหม่ ${targetIndices.length} ย่อหน้าด้วย ${getState().gemini.model}...`
          : `⏳ กำลังแปลใหม่ ${targetIndices.length} ย่อหน้า (Demo Mode)...`;
        rerender();
        runRetranslateParagraphs(itemId, targetIndices, { instruction: combinedInstruction }).then((res) => {
          if (getActiveItem(getState())?.id !== itemId) return;
          if (res.ok && res.pending) {
            toastMsg = res.message || "";
            polishPending = res.pending;
          } else {
            toastMsg = res.message || "";
          }
          rerender();
        });
      }
      return;
    }

    if (event.target.closest("[data-run-polish]")) {
      if (getState().aiBusy || getState().retranslatingPara) return;
      const totalCount = Math.max(
        splitParagraphs(itemData.finalText || itemData.aiRawText).length,
        splitParagraphs(itemData.sourceText).length,
        1
      );
      const targetIndices = getSelectedTargetIndices(getState(), totalCount);
      const targetLabel = formatParaIndices(targetIndices);
      const combinedInstruction = buildCombinedPolishInstruction();
      const pModel = getState().gemini.polishModel || getState().gemini.model || "gemini-2.5-flash";
      toastMsg = isGeminiReady(getState())
        ? `⏳ กำลังเกลาสำนวน ${targetLabel} ด้วย ${pModel}...`
        : `⏳ กำลังปรับจูนจำลอง ${targetLabel} (Demo Mode)...`;
      rerender();
      runPolishParagraphs(itemId, targetIndices, {
        tightness: polishTight,
        mood: polishMood,
        customInstruction: combinedInstruction,
      }).then((res) => {
        if (getActiveItem(getState())?.id !== itemId) return;
        if (res.ok && res.pending) {
          toastMsg = res.message || "";
          polishPending = res.pending;
        } else {
          toastMsg = res.message || "";
        }
        rerender();
      });
      return;
    }

    const diffCheckAllBtn = event.target.closest("[data-diff-check-all]");
    if (diffCheckAllBtn && polishPending?.items) {
      const checked = diffCheckAllBtn.dataset.diffCheckAll === "1";
      for (const it of polishPending.items) it.checked = checked;
      rerender();
      return;
    }

    if (event.target.closest("[data-cancel-polish]")) {
      polishPending = null;
      rerender();
      return;
    }

    if (event.target.closest("[data-accept-polish]")) {
      if (polishPending?.items?.length) {
        const chosen = polishPending.items.filter((it) => it.checked);
        if (chosen.length === 0) return;
        const isRetrans = polishPending.mode === "retranslate";
        const updates = chosen.map((it) => ({ paraIdx: it.paraIdx, text: it.after }));
        polishPending = null;
        selectedParas.clear();
        lastSelectedParaAnchor = null;
        toastMsg = `✅ นำผลลัพธ์${isRetrans ? "แปลใหม่" : "เกลาสำนวน"}ไปใช้ ${updates.length} ย่อหน้าแล้ว (กด Undo 1 ทีคืนทั้งชุด)`;
        applyFinalParagraphsBatch(itemId, updates, { updateRaw: isRetrans });
      }
      return;
    }

    if (event.target.closest("[data-toggle-export-panel]")) {
      showExportPanel = !showExportPanel;
      rerender();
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
      const expPrefs = getExportPrefs(state);
      const formatted = formatNovelForExport(itemData.finalText || itemData.aiRawText || "", {
        preset: expPrefs.preset,
        splitDialogue: expPrefs.splitDialogue,
        splitAfterDialogue: expPrefs.splitAfterDialogue,
        skipShortQuotes: expPrefs.skipShortQuotes,
      });
      const indentCss = expPrefs.preset === "book" ? "text-indent:2em;margin:0 0 0.7em" : "text-indent:0;margin:0 0 1.25em";
      const body = formatted.blocks.map((p) => `<p>${esc(p)}</p>`).join("\n");
      const html = `<!DOCTYPE html><html lang="th"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title><style>body{max-width:720px;margin:0 auto;padding:24px 20px;font-family:'Noto Sans Thai','Sarabun',sans-serif;font-size:19px;line-height:1.95;background:#f8f6f1;color:#222}p{${indentCss}}@media(prefers-color-scheme:dark){body{background:#14161c;color:#e6e8ee}}</style></head><body><h1>${esc(title)}</h1>${body}</body></html>`;
      downloadTextFile(`${itemId}.html`, html, "text/html;charset=utf-8");
      toastMsg = `📱 ดาวน์โหลด ${itemId}.html (${formatted.blocks.length} บล็อกอ่าน) เรียบร้อยแล้ว`;
      rerender();
      return;
    }

    if (event.target.closest("[data-export-md]")) {
      const expPrefs = getExportPrefs(state);
      const formatted = formatNovelForExport(itemData.finalText || itemData.aiRawText || "", {
        preset: expPrefs.preset,
        splitDialogue: expPrefs.splitDialogue,
        splitAfterDialogue: expPrefs.splitAfterDialogue,
        skipShortQuotes: expPrefs.skipShortQuotes,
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

    if (event.target.id === "tlRelForm") {
      event.preventDefault();
      event.target.querySelectorAll("[data-trait-mixer]").forEach((w) => {
        const inp = w.querySelector(".trait-mixer-input");
        if (inp?.value?.trim()) commitTraitMixerInput(w, inp, itemId);
      });
      const speaker = document.getElementById("tlRelSpeaker")?.value?.trim() || "";
      const listener = document.getElementById("tlRelListener")?.value?.trim() || "";
      if (!speaker || !listener) {
        toastMsg = "⚠️ กรุณาระบุชื่อผู้พูดและผู้ฟัง";
        rerender();
        return;
      }
      const wasEditing = editingTlRelId;
      editingTlRelId = "";
      tlRelFormOpen = false;
      toastMsg = wasEditing
        ? `✅ อัปเดตกฎความสัมพันธ์ "${speaker} → ${listener}" แล้ว`
        : `✅ เพิ่มกฎความสัมพันธ์ "${speaker} → ${listener}" ลงไทม์ไลน์แล้ว`;
      upsertRelationMilestone(itemId, {
        id: wasEditing || undefined,
        speaker,
        listener,
        fromItemId: document.getElementById("tlRelFromItem")?.value || itemId,
        direction: document.getElementById("tlRelDir")?.value || "shift",
        gender: document.getElementById("tlRelGender")?.value || "ไม่ระบุ",
        relation: document.getElementById("tlRelPreset")?.value?.trim() || "",
        selfPronoun: document.getElementById("tlRelSelf")?.value?.trim() || "",
        addressTerm: document.getElementById("tlRelAddr")?.value?.trim() || "",
        particle: document.getElementById("tlRelPart")?.value?.trim() || "",
        speechStyle: document.getElementById("tlRelStyle")?.value?.trim() || "",
        trigger: document.getElementById("tlRelTrigger")?.value?.trim() || "",
      });
      return;
    }

    if (event.target.id === "tlCharMsForm") {
      event.preventDefault();
      event.target.querySelectorAll("[data-trait-mixer]").forEach((w) => {
        const inp = w.querySelector(".trait-mixer-input");
        if (inp?.value?.trim()) commitTraitMixerInput(w, inp, itemId);
      });
      const rawVal = document.getElementById("tlCharEntId")?.value || "";
      const [selEntId, selOwnerId] = rawVal.split("|");
      const entId = editingTlCharTarget?.entityId || selEntId;
      const ownerId = editingTlCharTarget?.ownerItemId || selOwnerId || itemId;
      const traitDelta = document.getElementById("tlCharTraitDelta")?.value?.trim() || "";
      const skillDelta = document.getElementById("tlCharSkillDelta")?.value?.trim() || "";
      const trigger = document.getElementById("tlCharTrigger")?.value?.trim() || "";
      if (!entId || (!traitDelta && !skillDelta && !trigger)) {
        toastMsg = "⚠️ กรุณาระบุนิสัย ทักษะ หรือเหตุกระตุ้นอย่างน้อย 1 ช่อง";
        rerender();
        return;
      }
      const wasEditingId = editingTlCharTarget?.milestoneId || "";
      editingTlCharTarget = null;
      tlCharFormOpen = false;
      toastMsg = wasEditingId ? "✅ อัปเดตจุดเปลี่ยนตัวละครแล้ว" : "✅ เพิ่มจุดเปลี่ยนตัวละครลงไทม์ไลน์แล้ว";
      upsertEntityMilestone(ownerId, entId, {
        id: wasEditingId || undefined,
        fromItemId: document.getElementById("tlCharFromItem")?.value || itemId,
        direction: document.getElementById("tlCharDir")?.value || "growth",
        domain: document.getElementById("tlCharDomain")?.value || "trait",
        traitDelta,
        skillDelta,
        trigger,
      });
      return;
    }

    if (event.target.id === "relPresetForm") {
      event.preventDefault();
      event.target.querySelectorAll("[data-trait-mixer]").forEach((w) => {
        const inp = w.querySelector(".trait-mixer-input");
        if (inp?.value?.trim()) commitTraitMixerInput(w, inp, itemId);
      });
      const label = document.getElementById("relPresetLabel").value.trim();
      if (!label) return;
      const wasEditing = editingRelPresetId;
      editingRelPresetId = "";
      relFormOpen = false;
      toastMsg = wasEditing
        ? `✅ อัปเดตความสัมพันธ์ "${label}" ในคลังแล้ว`
        : `✅ เพิ่มความสัมพันธ์ "${label}" เข้าคลังแล้ว`;
      upsertRelationPreset({
        id: wasEditing || undefined,
        label,
        gender: document.getElementById("relPresetGender").value,
        self: document.getElementById("relPresetSelf").value.trim(),
        addr: document.getElementById("relPresetAddr").value.trim(),
        particle: document.getElementById("relPresetPart").value.trim(),
        style: document.getElementById("relPresetStyle").value.trim(),
      });
      return;
    }

    if (event.target.id === "stylePresetForm") {
      event.preventDefault();
      const label = document.getElementById("stylePresetLabel").value.trim();
      if (!label) return;
      const wasEditing = editingStylePresetId;
      editingStylePresetId = "";
      styleFormOpen = false;
      toastMsg = wasEditing
        ? `✅ อัปเดตนิสัย "${label}" ในคลังแล้ว`
        : `✅ เพิ่มนิสัย "${label}" เข้าคลังแล้ว`;
      upsertSpeechStylePreset({
        id: wasEditing || undefined,
        label,
        desc: document.getElementById("stylePresetDesc").value.trim(),
      });
      return;
    }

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
        catFormOpen = false;
        toastMsg = `✅ บันทึกการแก้ไขหมวด "${emoji} ${label}" แล้ว`;
        updateTagCategory(targetId, { label, emoji, color, rule });
      } else {
        catFormOpen = false;
        toastMsg = `✅ เพิ่มหมวด Tag ใหม่ "${emoji} ${label}" แล้ว`;
        addTagCategory({ label, emoji, color, rule });
      }
      return;
    }

    if (event.target.id === "entityForm") {
      event.preventDefault();
      event.target.querySelectorAll("[data-trait-mixer]").forEach((w) => {
        const inp = w.querySelector(".trait-mixer-input");
        if (inp?.value?.trim()) commitTraitMixerInput(w, inp, itemId);
      });
      const source = document.getElementById("entSource").value.trim();
      const target = document.getElementById("entTarget").value.trim();
      const categoryId = document.getElementById("entCat").value;
      const note = document.getElementById("entNote").value.trim();
      const gender = categoryId === "char" ? document.getElementById("entGender")?.value || "ไม่ระบุ" : "";
      const defaultSelfPronoun = categoryId === "char" ? document.getElementById("entDefSelf")?.value?.trim() || "" : "";
      const defaultParticle = categoryId === "char" ? document.getElementById("entDefPart")?.value?.trim() || "" : "";
      const defaultStyle = categoryId === "char" ? document.getElementById("entDefaultStyle")?.value?.trim() || "" : "";
      const preferences = categoryId === "char" ? document.getElementById("entPreferences")?.value?.trim() || "" : "";
      const aliases = document.getElementById("entAliases")?.value?.trim() || "";
      const scope = document.getElementById("entScope")?.value || "group";
      const caseSensitive = Boolean(document.getElementById("entCaseSensitive")?.checked);
      if (!source || !target) return;
      const wasEditing = editingEntityId;
      editingEntityId = "";
      editingMilestoneId = "";
      milestonePanelOpen = false;
      tagDrawerOpen = false;
      toastMsg = wasEditing
        ? `✅ อัปเดต Tag "${source} → ${target}" แล้ว`
        : `✅ เพิ่ม Tag "${source} → ${target}"${scope === "group" ? " (ทั้งกลุ่ม)" : ""} แล้ว`;
      const amendBase = Boolean(document.getElementById("entAmendBase")?.checked);
      upsertEntityTag(
        itemId,
        {
          id: wasEditing || undefined,
          source,
          target,
          categoryId,
          note,
          gender,
          defaultSelfPronoun,
          defaultParticle,
          defaultStyle,
          preferences,
          aliases,
          scope,
          caseSensitive,
        },
        { amendBase, refParaIdx: getState().translateState?.activeParaIdx ?? null }
      );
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

    if (event.target.id === "entCat") {
      const isChar = event.target.value === "char";
      const charRow = document.getElementById("entCharFieldsRow");
      const charAdv = document.getElementById("entCharAdvFields");
      if (charRow) charRow.hidden = !isChar;
      if (charAdv) charAdv.hidden = !isChar;
      return;
    }

    if (event.target.id === "fullSourceEditor") {
      const nextCount = splitParagraphs(event.target.value).length;
      for (const n of [...selectedParas]) {
        if (n >= nextCount) selectedParas.delete(n);
      }
      updateChapterSource(itemId, event.target.value);
      return;
    }

    if (event.target.id === "exportPresetSelect") {
      exportPreset = event.target.value;
      updatePreferences({ defaultExportPreset: exportPreset });
      return;
    }

    if (event.target.id === "expSplitDlg") {
      exportSplitDialogue = event.target.checked;
      updatePreferences({ exportSplitDialogue });
      return;
    }

    if (event.target.id === "expSplitAfter") {
      exportSplitAfterDialogue = event.target.checked;
      updatePreferences({ exportSplitAfterDialogue });
      return;
    }

    if (event.target.id === "expSkipShort") {
      exportSkipShortQuotes = event.target.checked;
      updatePreferences({ exportSkipShortQuotes });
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
      const preset = getRelationPresets(state).find((p) => p.label === presetSel.value);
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
      const field = dlgField.dataset.dlgField;
      const dlgId = dlgField.dataset.dlgId;
      const nextVal = dlgField.value;
      const patch = { [field]: nextVal };
      if (field === "speaker" || field === "listener") {
        const cur = (itemData.dialogues || []).find((d) => d.id === dlgId);
        const nextSpeaker = field === "speaker" ? nextVal : cur?.speaker;
        const nextListener = field === "listener" ? nextVal : cur?.listener;
        const charEnt = findCharacterEntity(state, itemId, nextSpeaker);
        if (field === "speaker" && charEnt?.gender && charEnt.gender !== "ไม่ระบุ") {
          patch.gender = charEnt.gender;
        }
        const saved = findBookDialogueProfile(state, nextSpeaker, nextListener, itemId);
        if (saved) {
          if (saved.fromMilestone) {
            patch.relation = saved.relation || "";
            patch.selfPronoun = saved.selfPronoun || "";
            patch.addressTerm = saved.addressTerm || "";
            patch.particle = saved.particle || "";
            patch.speechStyle = saved.speechStyle || "";
          } else if (!cur?.speechStyle && saved.speechStyle) {
            patch.speechStyle = saved.speechStyle;
          }
          if (!patch.gender && (!cur?.gender || cur.gender === "ไม่ระบุ") && saved.gender && saved.gender !== "ไม่ระบุ") patch.gender = saved.gender;
        }
      }
      updateDialogueCard(itemId, dlgId, patch);
      return;
    }

    if (event.target.dataset.diffToggle !== undefined) {
      const idx = Number(event.target.dataset.diffToggle);
      if (polishPending?.items?.[idx]) {
        polishPending.items[idx].checked = event.target.checked;
        rerender();
      }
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
      const filteredParas = paras.filter(Boolean);
      for (const n of [...selectedParas]) {
        if (n >= filteredParas.length) selectedParas.delete(n);
      }
      updateChapterSource(itemId, filteredParas.join("\n\n"));
    }
  });

  container.addEventListener("input", (event) => {
    if (getState().activeView !== "translate") return;
    if (event.target.id === "entCat") {
      const isChar = event.target.value === "char";
      const charRow = document.getElementById("entCharFieldsRow");
      const charAdv = document.getElementById("entCharAdvFields");
      if (charRow) charRow.hidden = !isChar;
      if (charAdv) charAdv.hidden = !isChar;
      return;
    }

    if (event.target.id === "fullSourceEditor") {
      const ctx = getCurrentContext();
      if (!ctx || !ctx.itemId) return;
      const text = event.target.value;
      const paraCount = splitParagraphs(text).length;
      const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
      const charCount = text.trim().length;
      const pChip = document.getElementById("srcParaChip");
      const wChip = document.getElementById("srcWordChip");
      if (pChip) pChip.textContent = `${paraCount} ย่อหน้า`;
      if (wChip) wChip.textContent = `${wordCount.toLocaleString()} คำ · ${charCount.toLocaleString()} ตัวอักษร`;
      const targetItemId = ctx.itemId;
      clearTimeout(sourceInputTimer);
      sourceInputTimer = setTimeout(() => {
        updateChapterSource(targetItemId, text);
      }, 400);
      return;
    }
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
    const comboInput = event.target.closest("[data-combo-input]");
    if (comboInput) {
      const key = comboInput.dataset.comboInput;
      const kind = comboInput.dataset.comboKind;
      activeCombo = { key, filter: comboInput.value };
      const dd = comboInput.closest("[data-combo-wrap]")?.querySelector(".combo-dropdown");
      if (dd) {
        const items = getComboItemsByKind(getState(), getCurrentContext()?.itemId, kind);
        dd.innerHTML = renderComboDropdownHtml(items, comboInput.value, {
          comboKey: key,
          comboKind: kind,
          dlgId: comboInput.dataset.dlgId || "",
        });
        dd.hidden = false;
      }
      comboInput.setAttribute("aria-expanded", "true");
      return;
    }
    if (event.target.id === "dlgStudioSearchInput") {
      dlgStudioSearch = event.target.value;
      const pos = event.target.selectionStart;
      rerender();
      const input = document.getElementById("dlgStudioSearchInput");
      if (input) {
        input.focus();
        if (typeof pos === "number") input.setSelectionRange(pos, pos);
      }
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

function patchRunningProgressCard(cardEl, nextCardHtml) {
  if (!cardEl || !nextCardHtml) return;
  const tpl = document.createElement("template");
  tpl.innerHTML = nextCardHtml.trim();
  const nextEl = tpl.content.firstElementChild;
  if (!nextEl) return;
  if (cardEl.classList.contains("is-running") && nextEl.classList.contains("is-running")) {
    const curTitle = cardEl.querySelector(".progress-title-row");
    const nextTitle = nextEl.querySelector(".progress-title-row");
    if (curTitle && nextTitle) curTitle.innerHTML = nextTitle.innerHTML;
    const curFill = cardEl.querySelector(".progress-bar-fill");
    const nextFill = nextEl.querySelector(".progress-bar-fill");
    if (curFill && nextFill) curFill.style.width = nextFill.style.width;
    return;
  }
  cardEl.replaceWith(nextEl);
}

function tryPatchStreamingDOM(container, state, itemId, itemData, activeStep, meta) {
  if (!meta || (meta.reason !== "stream-translate" && meta.reason !== "stream-scan")) return false;
  if (meta.itemId !== itemId || itemId !== lastRenderedItemId) return false;
  if (state.showBookshelf || state.translateState.showTagStudio || state.translateState.showDialogueStudio) return false;
  if (activeStep !== 2 && activeStep !== 3) return false;

  const gridBody = container.querySelector(".para-grid-body");
  if (!gridBody) return false;

  const ts = state.translateState;
  const isSplit = ts.viewLayout !== "single";
  const leftParas = isSplit ? getLayerParagraphs(itemData, ts.leftLayer) : null;
  const rightParas = isSplit ? getLayerParagraphs(itemData, ts.rightLayer) : null;
  const singleParas = !isSplit ? getLayerParagraphs(itemData, ts.singleLayer) : null;
  const maxLen = isSplit
    ? Math.max(leftParas.length, rightParas.length, 1)
    : Math.max(singleParas.length, 1);

  if (gridBody.children.length !== maxLen) return false;

  if (meta.reason === "stream-translate") {
    const cardEl = container.querySelector(".translate-progress-card.is-translate-progress");
    if (!cardEl) return false;
    patchRunningProgressCard(cardEl, renderTranslateProgressCard(state, itemId));
  } else {
    const cardEl = container.querySelector(".translate-progress-card.is-scan-progress");
    if (!cardEl) return false;
    patchRunningProgressCard(cardEl, renderScanProgressCard(state, itemId));
  }

  const toolbar = container.querySelector(".studio-toolbar");
  if (toolbar) {
    const tagBtn = toolbar.querySelector("[data-open-tag-studio]");
    if (tagBtn) tagBtn.textContent = `🏷️ Tag (${(itemData.entities || []).length})`;
    const dlgBtn = toolbar.querySelector("[data-open-dlg-studio]");
    if (dlgBtn) dlgBtn.textContent = `💬 คู่สนทนา (${(itemData.dialogues || []).length})`;
    if (meta.reason === "stream-translate" && state.translateJob?.status === "running") {
      const runBtn = toolbar.querySelector("[data-run-translate]");
      if (runBtn) runBtn.textContent = `⏳ ${state.translateJob.completedParas}/${state.translateJob.totalParas}`;
    }
    if (meta.reason === "stream-scan" && state.scanJob?.status === "running") {
      const scanBtn = toolbar.querySelector("[data-run-auto]");
      if (scanBtn) scanBtn.textContent = `⏳ ${state.scanJob.completedCount}/${state.scanJob.totalTarget}`;
    }
  }

  if (!meta.progressOnly) {
    if (meta.reason === "stream-translate") {
      const fromIdx = Math.max(0, Number(meta.fromPara ?? 0));
      const toIdx = Math.min(maxLen - 1, Number(meta.toPara ?? (maxLen - 1)));
      const minTagCtx = { searchObj: parseStageSearch(stageSearchQuery) };
      for (let idx = fromIdx; idx <= toIdx; idx++) {
        const row = gridBody.querySelector(`.para-row[data-para="${idx}"]`);
        if (!row) continue;
        if (isSplit) {
          if (ts.leftLayer === "ai_raw" || ts.leftLayer === "final") {
            const cell = row.querySelector(".pane-left");
            if (cell && !cell.contains(document.activeElement)) {
              cell.innerHTML = renderCellContent(ts.leftLayer, leftParas[idx] || "", minTagCtx, idx, ts.leftLayer === "final");
              autoSizeTextareas(cell);
            }
          }
          if (ts.rightLayer === "ai_raw" || ts.rightLayer === "final") {
            const cell = row.querySelector(".pane-right");
            if (cell && !cell.contains(document.activeElement)) {
              cell.innerHTML = renderCellContent(ts.rightLayer, rightParas[idx] || "", minTagCtx, idx, ts.rightLayer === "final");
              autoSizeTextareas(cell);
            }
          }
        } else if (ts.singleLayer === "ai_raw" || ts.singleLayer === "final") {
          const cell = row.querySelector(".para-cell");
          if (cell && !cell.contains(document.activeElement)) {
            cell.innerHTML = renderCellContent(ts.singleLayer, singleParas[idx] || "", minTagCtx, idx, ts.singleLayer === "final");
            autoSizeTextareas(cell);
          }
        }
      }
    } else {
      const hasTaggedLeft = isSplit && ts.leftLayer === "tagged";
      const hasTaggedRight = isSplit && ts.rightLayer === "tagged";
      const hasTaggedSingle = !isSplit && ts.singleLayer === "tagged";
      const needles = Array.isArray(meta.changedNeedles) ? meta.changedNeedles : [];
      if ((hasTaggedLeft || hasTaggedRight || hasTaggedSingle) && needles.length > 0) {
        const tagCtx = createTagRenderContext(itemData, ts.tagCategories, ts.compactTags);
        const taggedParas = getLayerParagraphs(itemData, "tagged");
        for (let idx = 0; idx < maxLen; idx++) {
          const pText = taggedParas[idx] || "";
          const pLow = pText.toLowerCase();
          if (!needles.some((n) => pLow.includes(n))) continue;
          const row = gridBody.querySelector(`.para-row[data-para="${idx}"]`);
          if (!row) continue;
          if (hasTaggedLeft) {
            const cell = row.querySelector(".pane-left");
            if (cell) cell.innerHTML = renderCellContent("tagged", pText, tagCtx, idx, false);
          }
          if (hasTaggedRight) {
            const cell = row.querySelector(".pane-right");
            if (cell) cell.innerHTML = renderCellContent("tagged", pText, tagCtx, idx, false);
          }
          if (hasTaggedSingle) {
            const cell = row.querySelector(".para-cell");
            if (cell) cell.innerHTML = renderCellContent("tagged", pText, tagCtx, idx, false);
          }
        }
      }
    }
  }

  if (stageSearchBarVisible && stageSearchQuery.trim()) {
    syncSearchHighlightsAndJump(container, false);
  }
  return true;
}

export function renderTranslateView(container, state, meta = {}) {
  const group = getActiveGroup(state);
  const item = getActiveItem(state);
  const itemId = item?.id || "";
  const activeStep = Math.min(4, state.translateState.activeStep || 1);

  if (itemId !== lastRenderedItemId) {
    lastRenderedItemId = itemId;
    editingEntityId = "";
    editingCatId = "";
    editingMilestoneId = "";
    milestonePanelOpen = false;
    editingRelMilestoneId = "";
    selectedDlgId = "";
    editingDlgId = "";
    editingRelPresetId = "";
    editingStylePresetId = "";
    tagStudioTab = "list";
    tagCommitSourceFilter = "";
    tagDrawerOpen = false;
    catFormOpen = false;
    relFormOpen = false;
    styleFormOpen = false;
    tlRelFormOpen = false;
    editingTlRelId = "";
    tlCharFormOpen = false;
    editingTlCharTarget = null;
    if (!state.translateState.showDialogueStudio) {
      dlgStudioTab = "cards";
    }
    activeCombo = null;
    activeMixerKey = "";
    selectedParas.clear();
    lastSelectedParaAnchor = null;
    polishPending = null;
    showExportPanel = false;
    lastClearedSource = null;
    clearTimeout(sourceInputTimer);
    toastMsg = "";
    closeQuickPopover();
  } else if (document.activeElement?.id === "fullSourceEditor") {
    const text = document.activeElement.value;
    const pChip = document.getElementById("srcParaChip");
    const wChip = document.getElementById("srcWordChip");
    if (pChip) pChip.textContent = `${splitParagraphs(text).length} ย่อหน้า`;
    if (wChip) {
      const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
      wChip.textContent = `${wordCount.toLocaleString()} คำ · ${text.trim().length.toLocaleString()} ตัวอักษร`;
    }
    return;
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

  if (tryPatchStreamingDOM(container, state, itemId, itemData, activeStep, meta)) {
    return;
  }

  syncActiveSearchClass(container);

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

  const showFab = activeStep === 3;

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
