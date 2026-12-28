import {
  getState,
  setState,
  subscribe,
  syncBackendHealth,
  isGeminiReady,
  testGeminiConnection,
  getModeConfig,
  getModeGroups,
  getActiveGroup,
  MODE_META,
  setActiveGroupItem,
  openBook,
  openBookshelf,
  addModeGroup,
  addModeItem,
  renameModeGroup,
  renameModeItem,
  trashModeGroup,
  trashModeItem,
  restoreFromTrash,
  checkTrashRestoreConflict,
  deleteFromTrashPermanently,
  emptyTrash,
  getDaysRemaining,
  SIDEBAR_MIN_W,
  SIDEBAR_MAX_W,
  setSidebarWidth,
  initStore,
  getVaultStats,
  exportFullVaultBackup,
  validateBackupPayload,
  importFullVaultBackup,
  estimateStorageUsage,
  updatePreferences,
  clearDemoBooks,
  resetEntireVault,
} from "./store.js?v=27";
import { esc, downloadTextFile } from "./utils.js?v=27";
import { renderBookshelfView } from "./views/bookshelf.js?v=27";
import { renderTranslateView, closeTranslateFloatingUI } from "./views/translate.js?v=27";

const appShell = document.getElementById("appShell");
const mainContent = document.getElementById("mainContent");
const sidebarListTitle = document.getElementById("sidebarListTitle");
const sidebarItemCount = document.getElementById("sidebarItemCount");
const toggleNewGroupBtn = document.getElementById("toggleNewGroupBtn");
const backToShelfBtn = document.getElementById("backToShelfBtn");
const newGroupForm = document.getElementById("newGroupForm");
const newGroupNameInput = document.getElementById("newGroupNameInput");
const newGroupTagSelect = document.getElementById("newGroupTagSelect");
const cancelNewGroupBtn = document.getElementById("cancelNewGroupBtn");
const sidebarSearchInput = document.getElementById("sidebarSearchInput");
const sidebarItemList = document.getElementById("sidebarItemList");
const trashBtn = document.getElementById("trashBtn");
const trashCountEl = document.getElementById("trashCount");
const autosaveBadge = document.getElementById("autosaveBadge");
const autosaveText = document.getElementById("autosaveText");
const topLogoHomeBtn = document.getElementById("topLogoHomeBtn");
const topBrandTitleBtn = document.getElementById("topBrandTitleBtn");
const geminiStatusBtn = document.getElementById("geminiStatusBtn");
const geminiDot = document.getElementById("geminiDot");
const geminiLabel = document.getElementById("geminiLabel");
const geminiDialog = document.getElementById("geminiDialog");
const geminiApiKeyInput = document.getElementById("geminiApiKeyInput");
const geminiModelSelect = document.getElementById("geminiModelSelect");
const geminiDialogDot = document.getElementById("geminiDialogDot");
const geminiDialogStatusText = document.getElementById("geminiDialogStatusText");
const geminiTestResult = document.getElementById("geminiTestResult");
const geminiTestBtn = document.getElementById("geminiTestBtn");
const geminiSaveBtn = document.getElementById("geminiSaveBtn");
const themeToggleBtn = document.getElementById("themeToggleBtn");
const topSearchBtn = document.getElementById("topSearchBtn");
const settingsBtn = document.getElementById("settingsBtn");
const settingsDialog = document.getElementById("settingsDialog");
const sidebarStorageBtn = document.getElementById("sidebarStorageBtn");
const storageBackendLabel = document.getElementById("storageBackendLabel");
const storageStatsLine = document.getElementById("storageStatsLine");
const backupIncludeHistory = document.getElementById("backupIncludeHistory");
const backupExportBtn = document.getElementById("backupExportBtn");
const backupImportInput = document.getElementById("backupImportInput");
const backupPreviewBox = document.getElementById("backupPreviewBox");
const backupPreviewStats = document.getElementById("backupPreviewStats");
const backupCancelImportBtn = document.getElementById("backupCancelImportBtn");
const backupConfirmImportBtn = document.getElementById("backupConfirmImportBtn");
const backupStatusMsg = document.getElementById("backupStatusMsg");
const themePresetGrid = document.getElementById("themePresetGrid");
let pendingBackupPayload = null;
const settingsTabBtns = settingsDialog ? Array.from(settingsDialog.querySelectorAll("[data-settings-tab]")) : [];
const settingsPanelMap = {
  appearance: document.getElementById("settingsTabAppearance"),
  ai: document.getElementById("settingsTabAi"),
  data: document.getElementById("settingsTabData"),
};
const settingsApiKeyInput = document.getElementById("settingsApiKeyInput");
const settingsGeminiBadge = document.getElementById("settingsGeminiBadge");
const settingsTestKeyBtn = document.getElementById("settingsTestKeyBtn");
const settingsSaveKeyBtn = document.getElementById("settingsSaveKeyBtn");
const settingsKeyStatus = document.getElementById("settingsKeyStatus");
const settingsMainModelSelect = document.getElementById("settingsMainModelSelect");
const settingsPolishModelSelect = document.getElementById("settingsPolishModelSelect");
const settingsGlobalStyleRule = document.getElementById("settingsGlobalStyleRule");
const settingsBatchSizeSelect = document.getElementById("settingsBatchSizeSelect");
const settingsBatchDelaySelect = document.getElementById("settingsBatchDelaySelect");
const settingsExportPresetSelect = document.getElementById("settingsExportPresetSelect");
const settingsExpSplitDlg = document.getElementById("settingsExpSplitDlg");
const settingsExpSplitAfter = document.getElementById("settingsExpSplitAfter");
const settingsExpSkipShort = document.getElementById("settingsExpSkipShort");
const settingsWarnSkipChk = document.getElementById("settingsWarnSkipChk");
const clearDemoBooksBtn = document.getElementById("clearDemoBooksBtn");
const resetVaultBtn = document.getElementById("resetVaultBtn");
const dataActionStatus = document.getElementById("dataActionStatus");
let activeSettingsTab = "appearance";
let styleRuleTimer = null;
let resetConfirmArmed = false;
let resetConfirmTimer = null;
const menuToggleBtn = document.getElementById("menuToggleBtn");
const sidebarScrim = document.getElementById("sidebarScrim");
const sidebarPinBtn = document.getElementById("sidebarPinBtn");
const sidebarResizer = document.getElementById("sidebarResizer");

const contextMenu = document.getElementById("contextMenu");
const ctxRenameBtn = document.getElementById("ctxRenameBtn");
const ctxDeleteBtn = document.getElementById("ctxDeleteBtn");
const renameDialog = document.getElementById("renameDialog");
const renameForm = document.getElementById("renameForm");
const renameDialogTitle = document.getElementById("renameDialogTitle");
const renameLabel = document.getElementById("renameLabel");
const renameInput = document.getElementById("renameInput");
const renameCloseBtn = document.getElementById("renameCloseBtn");
const renameCancelBtn = document.getElementById("renameCancelBtn");
const trashDialog = document.getElementById("trashDialog");
const trashNoticeEl = document.getElementById("trashNotice");
const trashListEl = document.getElementById("trashList");
const emptyTrashBtn = document.getElementById("emptyTrashBtn");
const trashFilterBar = document.getElementById("trashFilterBar");
const trashFilterAllCount = document.getElementById("trashFilterAllCount");
const trashFilterGroupCount = document.getElementById("trashFilterGroupCount");
const trashFilterItemCount = document.getElementById("trashFilterItemCount");
const trashFilterTagCount = document.getElementById("trashFilterTagCount");
const trashFilterDlgCount = document.getElementById("trashFilterDlgCount");
const trashConflictDialog = document.getElementById("trashConflictDialog");
const trashConflictTitle = document.getElementById("trashConflictTitle");
const trashConflictDesc = document.getElementById("trashConflictDesc");
const trashConflictCompare = document.getElementById("trashConflictCompare");
const trashConflictActions = document.getElementById("trashConflictActions");

let menuTarget = null;
let trashFilter = "all";
let activeConflictTrashId = "";
let prevSidebarRefs = null;
let prevTrashRef = null;
let prevMainRefs = null;

function closeContextMenu() {
  contextMenu.hidden = true;
}

function openContextMenu(anchorBtn, target) {
  menuTarget = target;
  contextMenu.hidden = false;
  const rect = anchorBtn.getBoundingClientRect();
  const menuW = 176;
  const left = Math.min(window.innerWidth - menuW - 8, Math.max(8, rect.left));
  const top = Math.min(window.innerHeight - 104, rect.bottom + 4);
  contextMenu.style.left = `${left}px`;
  contextMenu.style.top = `${top}px`;
}

function renderSidebarGroups(state) {
  const { meta, data } = getModeConfig(state);
  const groups = getModeGroups(state);
  const activeGroup = getActiveGroup(state);
  const onShelf = Boolean(state.showBookshelf);

  if (backToShelfBtn) backToShelfBtn.hidden = onShelf;

  const query = (state.sidebarSearch || "").trim().toLowerCase();
  if (document.activeElement !== sidebarSearchInput && sidebarSearchInput.value !== (state.sidebarSearch || "")) {
    sidebarSearchInput.value = state.sidebarSearch || "";
  }

  if (onShelf) {
    sidebarListTitle.textContent = "ชั้นหนังสือ";
    sidebarListTitle.title = "ชั้นหนังสือ";
    sidebarItemCount.textContent = String(groups.length);
    sidebarSearchInput.placeholder = "ค้นหาชื่อเรื่อง...";
    newGroupNameInput.placeholder = meta.newGroupPlaceholder;
    toggleNewGroupBtn.textContent = "+ เรื่อง";

    const filteredBooks = query
      ? groups.filter((g) => (g.name || "").toLowerCase().includes(query) || (g.tag || "").toLowerCase().includes(query))
      : groups;

    sidebarItemList.innerHTML =
      filteredBooks.length > 0
        ? filteredBooks
            .map(
              (g) => `
          <div class="chapter-row ${g.id === data.activeGroupId ? "active" : ""}">
            <button type="button" class="chapter-item" data-open-shelf-book="${esc(g.id)}">
              <span class="chapter-item-top">
                <span class="chapter-code">${esc(g.tag || "AUTO")}</span>
                <span class="chapter-status">${(g.items || []).length} ตอน</span>
              </span>
              <span class="chapter-title">📖 ${esc(g.name)}</span>
            </button>
            <button type="button" class="more-btn" data-menu-kind="group" data-group-id="${esc(g.id)}" data-current-name="${esc(g.name)}" title="ตัวเลือกเรื่อง" aria-label="ตัวเลือกของ ${esc(g.name)}">⋮</button>
          </div>
        `
            )
            .join("")
        : `<div class="chapter-empty">ไม่พบเรื่องที่ค้นหา</div>`;
    return;
  }

  const items = activeGroup?.items || [];
  const bookTitle = activeGroup ? activeGroup.name : meta.listTitle;
  sidebarListTitle.textContent = bookTitle;
  sidebarListTitle.title = bookTitle;
  sidebarItemCount.textContent = String(items.length);
  sidebarSearchInput.placeholder = "ค้นหาตอนในเรื่องนี้...";
  toggleNewGroupBtn.textContent = "+ ตอน";

  const filteredItems = query
    ? items.filter(
        (item) =>
          (item.code || "").toLowerCase().includes(query) ||
          (item.title || "").toLowerCase().includes(query) ||
          (item.meta || "").toLowerCase().includes(query)
      )
    : items;

  sidebarItemList.innerHTML =
    filteredItems.length > 0
      ? filteredItems
          .map((item) => {
            const active = item.id === data.activeItemId;
            const statusCls = item.status === "done" ? "done" : item.status === "draft" ? "draft" : "";
            return `
              <div class="chapter-row ${active ? "active" : ""}">
                <button type="button" class="chapter-item" data-group-id="${esc(activeGroup.id)}" data-item-id="${esc(item.id)}" role="option" aria-selected="${active}">
                  <span class="chapter-item-top">
                    <span class="chapter-code">${esc(item.code || item.id)}</span>
                    <span class="chapter-status ${statusCls}">${esc(item.meta || "")}</span>
                  </span>
                  <span class="chapter-title">${esc(item.title)}</span>
                </button>
                <button type="button" class="more-btn" data-menu-kind="item" data-group-id="${esc(activeGroup.id)}" data-item-id="${esc(item.id)}" data-current-name="${esc(item.title)}" title="ตัวเลือกตอน" aria-label="ตัวเลือกของ ${esc(item.title)}">⋮</button>
              </div>
            `;
          })
          .join("")
      : `<div class="chapter-empty">${items.length === 0 ? "ยังไม่มีตอนในเรื่องนี้ — กด + ตอน เพื่อสร้าง" : "ไม่พบตอนที่ค้นหา"}</div>`;
}

function showTrashNotice(msg) {
  if (!trashNoticeEl) return;
  if (!msg) {
    trashNoticeEl.hidden = true;
    trashNoticeEl.textContent = "";
    return;
  }
  trashNoticeEl.textContent = msg;
  trashNoticeEl.hidden = false;
}

function renderTrashCard(entry) {
  const modeLabel = MODE_META.translate.label;
  const days = getDaysRemaining(entry.expiresAt);
  let itemClass = "kind-item";
  let badgeClass = "item";
  let badgeText = "📄 ตอน";
  let title = "";
  let detail = "";

  if (entry.kind === "group") {
    itemClass = "kind-group";
    badgeClass = "group";
    badgeText = "📁 เรื่อง";
    title = entry.payload?.name || "";
    detail = `${esc(modeLabel)} · ${entry.payload?.items?.length || 0} ตอน · เหลืออีก <strong>${days} วัน</strong>`;
  } else if (entry.kind === "entity") {
    itemClass = "kind-tag";
    badgeClass = "tag";
    badgeText = "🏷️ Tag";
    title = `${entry.payload?.source || ""} → ${entry.payload?.target || ""}`;
    detail = `ตอน ${esc(entry.itemCode || entry.itemId || "-")} (${esc(entry.groupName || "-")}) · เหลืออีก <strong>${days} วัน</strong>`;
  } else if (entry.kind === "tag_category") {
    itemClass = "kind-tag";
    badgeClass = "tag";
    badgeText = "📂 หมวด Tag";
    title = `${entry.payload?.emoji || "🏷️"} ${entry.payload?.label || ""}`;
    detail = `กฎ: ${esc(entry.payload?.rule || "แปลตามบริบท")} · เหลืออีก <strong>${days} วัน</strong>`;
  } else if (entry.kind === "dialogue") {
    itemClass = "kind-dialogue";
    badgeClass = "dialogue";
    badgeText = "💬 คู่สนทนา";
    const quotePreview = (entry.payload?.quote || "").trim();
    const shortQuote = quotePreview.length > 48 ? `${quotePreview.slice(0, 48)}…` : quotePreview;
    title = `${entry.payload?.speaker || "?"} → ${entry.payload?.listener || "?"}${shortQuote ? ` · "${shortQuote}"` : ""}`;
    detail = `ตอน ${esc(entry.itemCode || entry.itemId || "-")} (${esc(entry.groupName || "-")}) · เหลืออีก <strong>${days} วัน</strong>`;
  } else {
    title = entry.payload?.title || "";
    detail = `${esc(modeLabel)} · จากเรื่อง ${esc(entry.groupName || "-")} · เหลืออีก <strong>${days} วัน</strong>`;
  }

  return `
    <div class="trash-item ${itemClass}">
      <div class="trash-item-info">
        <div class="trash-title-row">
          <span class="trash-badge ${badgeClass}">${badgeText}</span>
          <span class="trash-item-title">${esc(title)}</span>
        </div>
        <span class="trash-item-meta">${detail}</span>
      </div>
      <div class="trash-item-actions">
        <button type="button" class="btn" data-restore-id="${esc(entry.trashId)}">↩️ กู้คืน</button>
        <button type="button" class="btn danger-btn" data-purge-id="${esc(entry.trashId)}">ลบถาวร</button>
      </div>
    </div>
  `;
}

function renderTrashList(state) {
  const allItems = state.trash || [];
  const groupItems = allItems.filter((e) => e.kind === "group");
  const singleItems = allItems.filter((e) => !e.kind || e.kind === "item");
  const tagItems = allItems.filter((e) => e.kind === "entity" || e.kind === "tag_category");
  const dlgItems = allItems.filter((e) => e.kind === "dialogue");

  trashCountEl.textContent = String(allItems.length);
  trashFilterAllCount.textContent = String(allItems.length);
  trashFilterGroupCount.textContent = String(groupItems.length);
  trashFilterItemCount.textContent = String(singleItems.length);
  trashFilterTagCount.textContent = String(tagItems.length);
  trashFilterDlgCount.textContent = String(dlgItems.length);

  trashFilterBar.querySelectorAll(".trash-filter-btn").forEach((btn) => {
    const active = btn.dataset.trashFilter === trashFilter;
    btn.classList.toggle("active", active);
    btn.setAttribute("aria-selected", String(active));
  });

  emptyTrashBtn.disabled = allItems.length === 0;

  let filtered = allItems;
  if (trashFilter === "group") filtered = groupItems;
  else if (trashFilter === "item") filtered = singleItems;
  else if (trashFilter === "tag") filtered = tagItems;
  else if (trashFilter === "dialogue") filtered = dlgItems;

  trashListEl.innerHTML =
    filtered.length > 0
      ? filtered.map(renderTrashCard).join("")
      : `<div class="trash-empty">${allItems.length === 0 ? "ถังขยะว่างอยู่ครับ" : "ไม่มีรายการในหมวดนี้"}</div>`;
}

function openConflictDialog(conflict) {
  activeConflictTrashId = conflict.trashEntry.trashId;
  const e = conflict.trashEntry;

  if (conflict.kind === "entity") {
    trashConflictTitle.textContent = `พบ Tag "${e.payload.source}" ซ้ำกับของที่ใช้อยู่`;
    trashConflictDesc.textContent = `ในตอน ${e.itemCode || e.itemId} มีคำนี้ใช้อยู่แล้ว กรุณาเลือกวิธีจัดการ:`;
    trashConflictCompare.innerHTML = `
      <div class="conflict-box">
        <strong>ของที่ใช้อยู่ตอนนี้</strong>
        <div>คำแปล: <b>${esc(conflict.existing.target)}</b></div>
        <div>Aliases: ${esc(conflict.existing.aliases || "-")}</div>
        <div>หมายเหตุ: ${esc(conflict.existing.note || "-")}</div>
      </div>
      <div class="conflict-box">
        <strong>ของที่อยู่ในถังขยะ</strong>
        <div>คำแปล: <b>${esc(e.payload.target)}</b></div>
        <div>Aliases: ${esc(e.payload.aliases || "-")}</div>
        <div>หมายเหตุ: ${esc(e.payload.note || "-")}</div>
      </div>
    `;
    trashConflictActions.innerHTML = `
      <button type="button" class="btn ghost" data-resolve="cancel">ยกเลิก</button>
      <button type="button" class="btn" data-resolve="merge">🔀 รวม Aliases/หมายเหตุ</button>
      <button type="button" class="btn primary" data-resolve="replace">แทนที่ด้วยของในถังขยะ</button>
    `;
  } else if (conflict.kind === "tag_category") {
    trashConflictTitle.textContent = `พบหมวด "${e.payload.label}" ซ้ำ`;
    trashConflictDesc.textContent = "มีหมวด Tag ชื่อนี้อยู่แล้ว กรุณาเลือกวิธีจัดการ:";
    trashConflictCompare.innerHTML = `
      <div class="conflict-box"><strong>ของที่ใช้อยู่</strong><div>${esc(conflict.existing.emoji)} ${esc(conflict.existing.label)}</div><div>${esc(conflict.existing.rule || "-")}</div></div>
      <div class="conflict-box"><strong>ในถังขยะ</strong><div>${esc(e.payload.emoji)} ${esc(e.payload.label)}</div><div>${esc(e.payload.rule || "-")}</div></div>
    `;
    trashConflictActions.innerHTML = `
      <button type="button" class="btn ghost" data-resolve="cancel">ยกเลิก</button>
      <button type="button" class="btn" data-resolve="keep_both">กู้เป็นหมวดใหม่</button>
      <button type="button" class="btn primary" data-resolve="replace">แทนที่ของเดิม</button>
    `;
  } else {
    trashConflictTitle.textContent = "พบบทสนทนาซ้ำกับของที่ใช้อยู่";
    trashConflictDesc.textContent = "มีประโยคคำพูดนี้ในรายการคู่สนทนาแล้ว กรุณาเลือกวิธีจัดการ:";
    trashConflictCompare.innerHTML = `
      <div class="conflict-box"><strong>ของที่ใช้อยู่</strong><div>${esc(conflict.existing.speaker)} → ${esc(conflict.existing.listener)}</div><div>คำแทนตัวเอง: ${esc(conflict.existing.selfPronoun || "-")}</div></div>
      <div class="conflict-box"><strong>ในถังขยะ</strong><div>${esc(e.payload.speaker)} → ${esc(e.payload.listener)}</div><div>คำแทนตัวเอง: ${esc(e.payload.selfPronoun || "-")}</div></div>
    `;
    trashConflictActions.innerHTML = `
      <button type="button" class="btn ghost" data-resolve="cancel">ยกเลิก</button>
      <button type="button" class="btn" data-resolve="keep_both">เก็บทั้งคู่</button>
      <button type="button" class="btn primary" data-resolve="replace">แทนที่ของเดิม</button>
    `;
  }

  trashConflictDialog.showModal();
}

function renderGeminiStatus(state) {
  const ready = isGeminiReady(state);
  const modelShort = state.gemini.model === "gemini-2.5-pro" ? "Pro" : "Flash";

  geminiDot.className = `dot ${ready ? "online" : "offline"}`;
  geminiLabel.textContent = ready
    ? `Gemini ${modelShort} · Ready`
    : state.backendOnline
      ? "Gemini · Demo Mode"
      : "Offline · Demo Mode";

  geminiDialogDot.className = `dot ${ready ? "online" : "offline"}`;
  if (ready) {
    const source = state.gemini.serverConfigured && !state.gemini.apiKey ? "จากไฟล์ .env" : "จากเบราว์เซอร์";
    geminiDialogStatusText.textContent = `พร้อมใช้งาน ${state.gemini.model} (${source})`;
  } else if (state.backendOnline) {
    geminiDialogStatusText.textContent = "Backend ออนไลน์แล้ว — กรุณาใส่ Gemini API Key เพื่อแปลจริง";
  } else {
    geminiDialogStatusText.textContent = "ไม่พบ Backend FastAPI — กำลังทำงานในโหมดสาธิต (Demo Mode)";
  }
}

function renderShell(state, meta = { reason: "state" }) {
  const prefs = state.preferences || {};
  document.documentElement.dataset.theme = state.themePreset || "editorial";
  document.documentElement.dataset.fontSize = prefs.fontSize || "md";
  document.documentElement.dataset.lineSpacing = prefs.lineSpacing || "relaxed";
  document.documentElement.dataset.novelFont = prefs.novelFont || "sans";

  if (themePresetGrid) {
    themePresetGrid.querySelectorAll("[data-theme-preset]").forEach((btn) => {
      const active = btn.dataset.themePreset === (state.themePreset || "editorial");
      btn.classList.toggle("active", active);
      btn.setAttribute("aria-checked", String(active));
    });
  }
  syncSettingsControlsUI(state);

  appShell.classList.toggle("sidebar-pinned", Boolean(state.sidebarPinned));
  sidebarPinBtn.setAttribute("aria-pressed", String(Boolean(state.sidebarPinned)));
  sidebarPinBtn.title = state.sidebarPinned ? "คลิกเพื่อยกเลิกการตรึงแถบเมนู" : "คลิกเพื่อตรึงแถบเมนูค้างไว้";

  if (!appShell.classList.contains("is-resizing")) {
    appShell.style.setProperty("--sidebar-w", `${state.sidebarWidth || 264}px`);
  }

  const onShelf = Boolean(state.showBookshelf);
  topLogoHomeBtn?.classList.toggle("on-home", onShelf);
  topBrandTitleBtn?.classList.toggle("active", !onShelf);
  if (topLogoHomeBtn) {
    if (onShelf) topLogoHomeBtn.setAttribute("aria-current", "page");
    else topLogoHomeBtn.removeAttribute("aria-current");
  }
  if (topBrandTitleBtn) {
    if (!onShelf) topBrandTitleBtn.setAttribute("aria-current", "page");
    else topBrandTitleBtn.removeAttribute("aria-current");
  }

  if (topSearchBtn) {
    const label = onShelf
      ? "ค้นหาชื่อเรื่องในชั้นหนังสือ (⌘K / Ctrl+K)"
      : state.translateState?.showTagStudio
        ? "ค้นหาคำเฉพาะในพจนานุกรม Tag (⌘K / Ctrl+K)"
        : state.translateState?.showDialogueStudio
          ? "ค้นหาคู่สนทนา / นิสัยการพูด (⌘K / Ctrl+K)"
          : "ค้นหาข้อความหรือ Tag ในตอนนี้ (⌘K / Ctrl+K)";
    topSearchBtn.title = label;
    topSearchBtn.setAttribute("aria-label", label);
  }

  autosaveBadge.classList.toggle("saving", state.saveStatus === "saving");
  autosaveBadge.classList.toggle("error", state.saveStatus === "error");
  autosaveText.textContent =
    state.saveStatus === "error"
      ? state.storageWarning || "บันทึกไม่สำเร็จ (พื้นที่เต็ม)"
      : state.saveStatus === "saving"
        ? "กำลังบันทึก..."
        : "บันทึกอัตโนมัติแล้ว";

  if (storageBackendLabel) {
    storageBackendLabel.textContent =
      state.storageBackend === "indexeddb" ? "IndexedDB + FastAPI" : "LocalStorage + FastAPI";
  }

  renderGeminiStatus(state);

  const sidebarRefs = [state.showBookshelf, state.sidebarSearch, state.modes.translate];
  const sidebarDirty = !prevSidebarRefs || sidebarRefs.some((r, i) => r !== prevSidebarRefs[i]);
  if (sidebarDirty) {
    renderSidebarGroups(state);
    prevSidebarRefs = sidebarRefs;
  }

  if (state.trash !== prevTrashRef) {
    renderTrashList(state);
    prevTrashRef = state.trash;
  }

  if (meta.reason === "autosave") return;

  const mainRefs = [
    state.showBookshelf,
    state.modes.translate,
    state.translateState,
    state.gemini,
    state.preferences,
    state.aiBusy,
    state.translateJob,
    state.scanJob,
    state.scanningPara,
    state.retranslatingPara,
    state.batchParaJob,
    state.storageBackend,
    state.backendOnline,
    state.trash,
  ];
  const mainDirty = !prevMainRefs || mainRefs.some((r, i) => r !== prevMainRefs[i]);
  if (mainDirty) {
    if (onShelf) {
      closeTranslateFloatingUI();
      renderBookshelfView(mainContent, state);
    } else {
      renderTranslateView(mainContent, state, meta);
    }
    prevMainRefs = mainRefs;
  }
}

/* ===== Top Bar Actions ===== */
topLogoHomeBtn?.addEventListener("click", () => {
  closeContextMenu();
  openBookshelf();
  appShell.classList.remove("sidebar-open");
  topLogoHomeBtn.blur();
});

topBrandTitleBtn?.addEventListener("click", () => {
  closeContextMenu();
  if (getState().showBookshelf) {
    const first = getActiveGroup(getState());
    if (first) openBook(first.id);
  }
  appShell.classList.remove("sidebar-open");
});

/* ===== Sidebar Controls ===== */
if (backToShelfBtn) {
  backToShelfBtn.addEventListener("click", () => {
    closeContextMenu();
    openBookshelf();
    backToShelfBtn.blur();
  });
}

toggleNewGroupBtn.addEventListener("click", () => {
  const s = getState();
  if (!s.showBookshelf) {
    const activeGroup = getActiveGroup(s);
    if (activeGroup) {
      addModeItem(activeGroup.id);
      toggleNewGroupBtn.blur();
      return;
    }
  }
  const willShow = newGroupForm.hidden;
  newGroupForm.hidden = !willShow;
  toggleNewGroupBtn.setAttribute("aria-expanded", String(willShow));
  if (willShow) {
    newGroupNameInput.value = "";
    newGroupNameInput.focus();
  }
});

cancelNewGroupBtn.addEventListener("click", () => {
  newGroupForm.hidden = true;
  toggleNewGroupBtn.setAttribute("aria-expanded", "false");
  cancelNewGroupBtn.blur();
});

newGroupForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const name = newGroupNameInput.value.trim();
  if (!name) return;
  addModeGroup(name, newGroupTagSelect.value);
  newGroupNameInput.value = "";
  newGroupForm.hidden = true;
  toggleNewGroupBtn.setAttribute("aria-expanded", "false");
});

sidebarSearchInput.addEventListener("input", () => {
  setState({ sidebarSearch: sidebarSearchInput.value }, { persist: false });
});

menuToggleBtn.addEventListener("click", () => {
  appShell.classList.toggle("sidebar-open");
});

sidebarScrim.addEventListener("click", () => {
  appShell.classList.remove("sidebar-open");
});

sidebarPinBtn.addEventListener("click", () => {
  setState({ sidebarPinned: !getState().sidebarPinned });
  sidebarPinBtn.blur();
});

/* ===== Resizable Sidebar ===== */
let resizeActive = false;
let resizePointerId = null;

function finishResize(event) {
  if (!resizeActive) return;
  resizeActive = false;
  appShell.classList.remove("is-resizing");
  const pid = event?.pointerId ?? resizePointerId;
  resizePointerId = null;
  if (pid !== null && pid !== undefined) {
    try {
      if (sidebarResizer.hasPointerCapture(pid)) {
        sidebarResizer.releasePointerCapture(pid);
      }
    } catch {
      // ignore
    }
  }
  const current = parseInt(getComputedStyle(appShell).getPropertyValue("--sidebar-w"), 10);
  setSidebarWidth(current);
}

sidebarResizer.addEventListener("pointerdown", (event) => {
  if (window.innerWidth <= 960 || event.button !== 0) return;
  event.preventDefault();
  resizeActive = true;
  resizePointerId = event.pointerId;
  appShell.classList.add("is-resizing");
  try {
    sidebarResizer.setPointerCapture(event.pointerId);
  } catch {
    // ignore
  }
});

window.addEventListener("pointermove", (event) => {
  if (!resizeActive) return;
  if ((event.buttons & 1) === 0) {
    finishResize(event);
    return;
  }
  const clamped = Math.round(Math.min(SIDEBAR_MAX_W, Math.max(SIDEBAR_MIN_W, event.clientX)));
  appShell.style.setProperty("--sidebar-w", `${clamped}px`);
});

window.addEventListener("pointerup", finishResize);
window.addEventListener("pointercancel", finishResize);
window.addEventListener("blur", () => finishResize());
sidebarResizer.addEventListener("lostpointercapture", finishResize);
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && resizeActive) finishResize();
});

/* ===== Context Menu & Rename ===== */
document.addEventListener("click", (event) => {
  if (!contextMenu.hidden && !contextMenu.contains(event.target)) {
    closeContextMenu();
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape" && !contextMenu.hidden) {
    closeContextMenu();
  }
});

ctxRenameBtn.addEventListener("click", () => {
  closeContextMenu();
  if (!menuTarget) return;
  const isGroup = menuTarget.kind === "group";
  renameDialogTitle.textContent = isGroup ? "เปลี่ยนชื่อเรื่อง" : "เปลี่ยนชื่อตอน";
  renameLabel.textContent = isGroup ? "ชื่อเรื่องใหม่" : "ชื่อตอนใหม่";
  renameInput.value = menuTarget.currentName;
  renameDialog.showModal();
  renameInput.focus();
  renameInput.select();
});

ctxDeleteBtn.addEventListener("click", () => {
  closeContextMenu();
  if (!menuTarget) return;
  if (menuTarget.kind === "group") trashModeGroup(menuTarget.groupId);
  else trashModeItem(menuTarget.groupId, menuTarget.itemId);
});

renameForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!menuTarget) return;
  const nextName = renameInput.value.trim();
  if (!nextName) return;
  if (menuTarget.kind === "group") renameModeGroup(menuTarget.groupId, nextName);
  else renameModeItem(menuTarget.groupId, menuTarget.itemId, nextName);
  renameDialog.close();
});

renameCloseBtn.addEventListener("click", () => renameDialog.close());
renameCancelBtn.addEventListener("click", () => renameDialog.close());

/* ===== Trash Dialog ===== */
trashBtn.addEventListener("click", () => {
  closeContextMenu();
  showTrashNotice("");
  renderTrashList(getState());
  trashDialog.showModal();
  trashBtn.blur();
});

window.addEventListener("open-trash-bin", (event) => {
  closeContextMenu();
  showTrashNotice("");
  trashFilter = event.detail?.filter || "all";
  renderTrashList(getState());
  if (!trashDialog.open) trashDialog.showModal();
});

if (trashConflictActions) {
  trashConflictActions.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-resolve]");
    if (!btn) return;
    const action = btn.dataset.resolve;
    if (action !== "cancel" && activeConflictTrashId) {
      restoreFromTrash(activeConflictTrashId, action);
      const label =
        action === "replace"
          ? "✅ แทนที่ด้วยรายการจากถังขยะแล้ว"
          : action === "merge"
            ? "🔀 รวม Aliases & หมายเหตุเข้ากับของปัจจุบันแล้ว"
            : "➕ กู้คืนรายการแยกไว้เรียบร้อยแล้ว";
      showTrashNotice(label);
    }
    activeConflictTrashId = "";
    trashConflictDialog.close();
  });
}

trashFilterBar.addEventListener("click", (event) => {
  const btn = event.target.closest(".trash-filter-btn[data-trash-filter]");
  if (!btn) return;
  trashFilter = btn.dataset.trashFilter;
  renderTrashList(getState());
});

emptyTrashBtn.addEventListener("click", () => {
  emptyTrash();
});

/* ===== Gemini Settings Dialog ===== */
function openGeminiDialog() {
  const s = getState();
  geminiApiKeyInput.value = s.gemini.apiKey || "";
  geminiModelSelect.value = s.gemini.model || "gemini-2.5-flash";
  geminiTestResult.hidden = true;
  geminiTestResult.textContent = "";
  geminiDialog.showModal();
}

window.addEventListener("open-gemini-settings", openGeminiDialog);
geminiStatusBtn.addEventListener("click", openGeminiDialog);

geminiTestBtn.addEventListener("click", async () => {
  geminiTestResult.hidden = false;
  geminiTestResult.textContent = "⏳ กำลังทดสอบการเชื่อมต่อ Gemini API...";
  geminiTestBtn.disabled = true;
  try {
    const res = await testGeminiConnection(geminiApiKeyInput.value.trim(), geminiModelSelect.value);
    geminiTestResult.textContent = `✅ เชื่อมต่อสำเร็จ! โมเดลพร้อมใช้งาน: ${res.model}`;
  } catch (err) {
    geminiTestResult.textContent = `❌ เชื่อมต่อไม่สำเร็จ: ${err.message}`;
  } finally {
    geminiTestBtn.disabled = false;
  }
});

geminiSaveBtn.addEventListener("click", () => {
  setState({
    gemini: {
      apiKey: geminiApiKeyInput.value.trim(),
      model: geminiModelSelect.value,
    },
  });
  geminiDialog.close();
});

// Fallback for browsers without <dialog closedby="any">
if (!("closedBy" in HTMLDialogElement.prototype)) {
  [geminiDialog, renameDialog, trashDialog, trashConflictDialog, settingsDialog, document.getElementById("skipChapterDialog")].forEach((dlg) => {
    if (!dlg) return;
    dlg.addEventListener("click", (event) => {
      if (event.target !== dlg) return;
      const rect = dlg.getBoundingClientRect();
      const isInside =
        rect.top <= event.clientY &&
        event.clientY <= rect.top + rect.height &&
        rect.left <= event.clientX &&
        event.clientX <= rect.left + rect.width;
      if (!isInside) dlg.close();
    });
  });
}

/* ===== Search & Settings ===== */
function triggerContextualSearch() {
  if (getState().showBookshelf) {
    const input = document.getElementById("shelfSearchInput");
    if (input) {
      input.focus({ preventScroll: true });
      input.select();
    }
    return;
  }
  window.dispatchEvent(new CustomEvent("toggle-stage-search"));
}

if (topSearchBtn) {
  topSearchBtn.addEventListener("click", triggerContextualSearch);
}

document.addEventListener("keydown", (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k" && getState().showBookshelf) {
    event.preventDefault();
    triggerContextualSearch();
  }
});

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return "0 KB";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function refreshStorageStats() {
  if (!storageStatsLine) return;
  const stats = getVaultStats(getState());
  const backendLabel = stats.storageBackend === "indexeddb" ? "IndexedDB" : "localStorage";
  const usage = await estimateStorageUsage();
  const usageText = usage.supported
    ? ` · พื้นที่ใช้ไป ${formatBytes(usage.usageBytes)}${usage.quotaBytes ? ` / ${formatBytes(usage.quotaBytes)}` : ""}`
    : "";
  storageStatsLine.textContent = `${backendLabel} · ${stats.groups} เรื่อง · ${stats.chapters} ตอน · ${stats.traits} แม่สี · ${stats.relations} ความสัมพันธ์${usageText}`;
}

function showBackupStatus(msg, kind = "ok") {
  if (!backupStatusMsg) return;
  if (!msg) {
    backupStatusMsg.hidden = true;
    return;
  }
  backupStatusMsg.hidden = false;
  backupStatusMsg.className = `inline-toast ${kind}`;
  backupStatusMsg.textContent = msg;
}

function getSchemePreference() {
  try {
    const saved = localStorage.getItem("color-scheme");
    if (saved === "light" || saved === "dark") return saved;
  } catch {}
  return "system";
}

function setSettingsTab(tab) {
  activeSettingsTab = settingsPanelMap[tab] ? tab : "appearance";
  settingsTabBtns.forEach((btn) => {
    const isAct = btn.dataset.settingsTab === activeSettingsTab;
    btn.classList.toggle("active", isAct);
    btn.setAttribute("aria-selected", String(isAct));
  });
  Object.entries(settingsPanelMap).forEach(([k, el]) => {
    if (el) el.hidden = k !== activeSettingsTab;
  });
  if (activeSettingsTab === "data") refreshStorageStats();
}

function syncSettingsControlsUI(s = getState()) {
  if (!settingsDialog) return;
  const prefs = s.preferences || {};
  const schemePref = getSchemePreference();
  settingsDialog.querySelectorAll("[data-color-mode]").forEach((b) => {
    const act = b.dataset.colorMode === schemePref;
    b.classList.toggle("active", act);
    b.setAttribute("aria-checked", String(act));
  });
  settingsDialog.querySelectorAll("[data-pref-fontsize]").forEach((b) => {
    const act = b.dataset.prefFontsize === (prefs.fontSize || "md");
    b.classList.toggle("active", act);
    b.setAttribute("aria-checked", String(act));
  });
  settingsDialog.querySelectorAll("[data-pref-spacing]").forEach((b) => {
    const act = b.dataset.prefSpacing === (prefs.lineSpacing || "relaxed");
    b.classList.toggle("active", act);
    b.setAttribute("aria-checked", String(act));
  });
  settingsDialog.querySelectorAll("[data-pref-font]").forEach((b) => {
    const act = b.dataset.prefFont === (prefs.novelFont || "sans");
    b.classList.toggle("active", act);
    b.setAttribute("aria-checked", String(act));
  });
  if (settingsGeminiBadge) {
    const ready = isGeminiReady(s);
    settingsGeminiBadge.textContent = ready ? "🟢 พร้อมใช้งาน" : "🧪 Demo Mode";
    settingsGeminiBadge.className = `chip ${ready ? "ok" : "warn"}`;
  }
  if (settingsMainModelSelect && document.activeElement !== settingsMainModelSelect) {
    settingsMainModelSelect.value = s.gemini?.model || "gemini-2.5-flash";
  }
  if (settingsPolishModelSelect && document.activeElement !== settingsPolishModelSelect) {
    settingsPolishModelSelect.value = s.gemini?.polishModel || s.gemini?.model || "gemini-2.5-flash";
  }
  if (settingsGlobalStyleRule && document.activeElement !== settingsGlobalStyleRule) {
    settingsGlobalStyleRule.value = prefs.globalStyleRule || "";
  }
  if (settingsBatchSizeSelect && document.activeElement !== settingsBatchSizeSelect) {
    settingsBatchSizeSelect.value = String(prefs.translateBatchSize || 10);
  }
  if (settingsBatchDelaySelect && document.activeElement !== settingsBatchDelaySelect) {
    settingsBatchDelaySelect.value = String(prefs.batchDelayMs || 0);
  }
  if (settingsExportPresetSelect && document.activeElement !== settingsExportPresetSelect) {
    settingsExportPresetSelect.value = prefs.defaultExportPreset || "web_novel";
  }
  if (settingsExpSplitDlg) settingsExpSplitDlg.checked = prefs.exportSplitDialogue !== false;
  if (settingsExpSplitAfter) settingsExpSplitAfter.checked = Boolean(prefs.exportSplitAfterDialogue);
  if (settingsExpSkipShort) settingsExpSkipShort.checked = prefs.exportSkipShortQuotes !== false;
  if (settingsWarnSkipChk) settingsWarnSkipChk.checked = prefs.warnSkipUnfinished !== false;
}

function showDataActionStatus(msg, kind = "ok") {
  if (!dataActionStatus) return;
  if (!msg) {
    dataActionStatus.hidden = true;
    return;
  }
  dataActionStatus.hidden = false;
  dataActionStatus.className = `inline-toast ${kind}`;
  dataActionStatus.textContent = msg;
}

function showSettingsKeyStatus(msg, kind = "ok") {
  if (!settingsKeyStatus) return;
  if (!msg) {
    settingsKeyStatus.hidden = true;
    return;
  }
  settingsKeyStatus.hidden = false;
  settingsKeyStatus.className = `inline-toast ${kind}`;
  settingsKeyStatus.textContent = msg;
}

function openSettingsWithStats(tab = null) {
  if (!settingsDialog) return;
  showBackupStatus("");
  showDataActionStatus("");
  showSettingsKeyStatus("");
  resetConfirmArmed = false;
  if (resetVaultBtn) resetVaultBtn.textContent = "⚠️ ล้างข้อมูลคลังทั้งหมด";
  const s = getState();
  if (settingsApiKeyInput) settingsApiKeyInput.value = s.gemini?.apiKey || "";
  setSettingsTab(tab || activeSettingsTab || "appearance");
  syncSettingsControlsUI(s);
  refreshStorageStats();
  settingsDialog.showModal();
}

if (settingsBtn && settingsDialog) {
  settingsBtn.addEventListener("click", () => openSettingsWithStats(null));
}

if (sidebarStorageBtn && settingsDialog) {
  sidebarStorageBtn.addEventListener("click", () => openSettingsWithStats("data"));
}

settingsTabBtns.forEach((btn) => {
  btn.addEventListener("click", () => setSettingsTab(btn.dataset.settingsTab));
});

if (settingsDialog) {
  settingsDialog.addEventListener("click", (event) => {
    const modeBtn = event.target.closest("[data-color-mode]");
    if (modeBtn) {
      const mode = modeBtn.dataset.colorMode;
      try {
        if (mode === "system") {
          localStorage.removeItem("color-scheme");
          applyScheme("light dark");
        } else {
          localStorage.setItem("color-scheme", mode);
          applyScheme(mode);
        }
      } catch {
        applyScheme(mode === "system" ? "light dark" : mode);
      }
      syncSettingsControlsUI();
      return;
    }
    const fsBtn = event.target.closest("[data-pref-fontsize]");
    if (fsBtn) {
      updatePreferences({ fontSize: fsBtn.dataset.prefFontsize });
      return;
    }
    const spBtn = event.target.closest("[data-pref-spacing]");
    if (spBtn) {
      updatePreferences({ lineSpacing: spBtn.dataset.prefSpacing });
      return;
    }
    const fnBtn = event.target.closest("[data-pref-font]");
    if (fnBtn) {
      updatePreferences({ novelFont: fnBtn.dataset.prefFont });
    }
  });
}

if (settingsTestKeyBtn) {
  settingsTestKeyBtn.addEventListener("click", async () => {
    showSettingsKeyStatus("⏳ กำลังทดสอบการเชื่อมต่อ Gemini API...", "ok");
    settingsTestKeyBtn.disabled = true;
    try {
      const res = await testGeminiConnection(settingsApiKeyInput?.value?.trim() || "", settingsMainModelSelect?.value || "gemini-2.5-flash");
      showSettingsKeyStatus(`✅ เชื่อมต่อสำเร็จ! โมเดลพร้อมใช้งาน: ${res.model}`, "ok");
    } catch (err) {
      showSettingsKeyStatus(`❌ เชื่อมต่อไม่สำเร็จ: ${err.message}`, "warn");
    } finally {
      settingsTestKeyBtn.disabled = false;
    }
  });
}

if (settingsSaveKeyBtn) {
  settingsSaveKeyBtn.addEventListener("click", () => {
    setState({
      gemini: {
        apiKey: settingsApiKeyInput?.value?.trim() || "",
        model: settingsMainModelSelect?.value || "gemini-2.5-flash",
        polishModel: settingsPolishModelSelect?.value || "gemini-2.5-flash",
      },
    });
    showSettingsKeyStatus("✅ บันทึก Gemini API Key และโมเดลเรียบร้อยแล้ว", "ok");
  });
}

if (settingsMainModelSelect) {
  settingsMainModelSelect.addEventListener("change", () => {
    setState({ gemini: { model: settingsMainModelSelect.value } });
  });
}

if (settingsPolishModelSelect) {
  settingsPolishModelSelect.addEventListener("change", () => {
    setState({ gemini: { polishModel: settingsPolishModelSelect.value } });
  });
}

if (settingsGlobalStyleRule) {
  settingsGlobalStyleRule.addEventListener("input", () => {
    clearTimeout(styleRuleTimer);
    styleRuleTimer = setTimeout(() => {
      updatePreferences({ globalStyleRule: settingsGlobalStyleRule.value });
    }, 350);
  });
  settingsGlobalStyleRule.addEventListener("change", () => {
    clearTimeout(styleRuleTimer);
    updatePreferences({ globalStyleRule: settingsGlobalStyleRule.value });
  });
}

if (settingsBatchSizeSelect) {
  settingsBatchSizeSelect.addEventListener("change", () => {
    updatePreferences({ translateBatchSize: Number(settingsBatchSizeSelect.value) });
  });
}

if (settingsBatchDelaySelect) {
  settingsBatchDelaySelect.addEventListener("change", () => {
    updatePreferences({ batchDelayMs: Number(settingsBatchDelaySelect.value) });
  });
}

if (settingsExportPresetSelect) {
  settingsExportPresetSelect.addEventListener("change", () => {
    updatePreferences({ defaultExportPreset: settingsExportPresetSelect.value });
  });
}

if (settingsExpSplitDlg) {
  settingsExpSplitDlg.addEventListener("change", () => {
    updatePreferences({ exportSplitDialogue: settingsExpSplitDlg.checked });
  });
}

if (settingsExpSplitAfter) {
  settingsExpSplitAfter.addEventListener("change", () => {
    updatePreferences({ exportSplitAfterDialogue: settingsExpSplitAfter.checked });
  });
}

if (settingsExpSkipShort) {
  settingsExpSkipShort.addEventListener("change", () => {
    updatePreferences({ exportSkipShortQuotes: settingsExpSkipShort.checked });
  });
}

if (settingsWarnSkipChk) {
  settingsWarnSkipChk.addEventListener("change", () => {
    updatePreferences({ warnSkipUnfinished: settingsWarnSkipChk.checked });
  });
}

if (clearDemoBooksBtn) {
  clearDemoBooksBtn.addEventListener("click", () => {
    const res = clearDemoBooks();
    if (res.removedCount > 0) {
      showDataActionStatus(`🧹 ย้ายนิยายตัวอย่าง ${res.removedCount} เรื่องลงถังขยะ 60 วันแล้ว`, "ok");
    } else {
      showDataActionStatus("ℹ️ ไม่มีนิยายตัวอย่างเหลืออยู่ในชั้นหนังสือแล้ว", "ok");
    }
    refreshStorageStats();
  });
}

if (resetVaultBtn) {
  resetVaultBtn.addEventListener("click", async () => {
    if (!resetConfirmArmed) {
      resetConfirmArmed = true;
      resetVaultBtn.textContent = "ยืนยันอีกครั้ง: ล้างทั้งหมด!";
      showDataActionStatus("⚠️ กดปุ่มซ้ำอีกครั้งภายใน 6 วินาทีเพื่อยืนยันการล้างคลังทั้งหมด (คง API Key เดิมไว้)", "warn");
      clearTimeout(resetConfirmTimer);
      resetConfirmTimer = setTimeout(() => {
        resetConfirmArmed = false;
        resetVaultBtn.textContent = "⚠️ ล้างข้อมูลคลังทั้งหมด";
      }, 6000);
      return;
    }
    clearTimeout(resetConfirmTimer);
    resetConfirmArmed = false;
    resetVaultBtn.disabled = true;
    try {
      await resetEntireVault();
      resetVaultBtn.textContent = "⚠️ ล้างข้อมูลคลังทั้งหมด";
      showDataActionStatus("✅ ล้างข้อมูลคลังทั้งหมดเรียบร้อยแล้ว (API Key และค่าตั้งค่ายังอยู่ครบ)", "ok");
      refreshStorageStats();
    } catch (err) {
      showDataActionStatus(`❌ ล้างข้อมูลไม่สำเร็จ: ${err?.message || err}`, "warn");
    } finally {
      resetVaultBtn.disabled = false;
    }
  });
}

if (backupExportBtn) {
  backupExportBtn.addEventListener("click", () => {
    const includeHistory = Boolean(backupIncludeHistory?.checked);
    const payload = exportFullVaultBackup({ includeHistory });
    const datePart = new Date().toISOString().slice(0, 10);
    const filename = `ai-novel-translator-backup-${datePart}.json`;
    downloadTextFile(filename, JSON.stringify(payload, null, 2), "application/json;charset=utf-8");
    showBackupStatus(
      `📤 สำรองข้อมูลสำเร็จ: ${filename} (${payload.stats.groups} เรื่อง · ${payload.stats.chapters} ตอน · ไม่รวม API Key)`,
      "ok"
    );
  });
}

if (backupImportInput) {
  backupImportInput.addEventListener("change", () => {
    const file = backupImportInput.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result || "{}"));
        const check = validateBackupPayload(parsed);
        if (!check.ok) {
          pendingBackupPayload = null;
          if (backupPreviewBox) backupPreviewBox.hidden = true;
          showBackupStatus(`⚠️ ${check.error}`, "warn");
          return;
        }
        pendingBackupPayload = parsed;
        const s = check.summary;
        const when = s.exportedAt ? new Date(s.exportedAt).toLocaleString("th-TH") : "ไม่ระบุเวลา";
        if (backupPreviewStats) {
          backupPreviewStats.textContent = `ไฟล์: ${file.name} · v${s.schemaVersion} · สำรองเมื่อ ${when} · ${s.groups} เรื่อง · ${s.chapters} ตอน · ${s.traits} แม่สี · ${s.relations} ความสัมพันธ์${s.relationMilestones ? ` · ${s.relationMilestones} จุดเปลี่ยนความสัมพันธ์` : ""}`;
        }
        if (backupPreviewBox) backupPreviewBox.hidden = false;
        showBackupStatus("");
      } catch {
        pendingBackupPayload = null;
        if (backupPreviewBox) backupPreviewBox.hidden = true;
        showBackupStatus("⚠️ ไม่สามารถอ่านไฟล์ JSON ได้ กรุณาตรวจสอบไฟล์สำรอง", "warn");
      }
    };
    reader.readAsText(file, "utf-8");
    backupImportInput.value = "";
  });
}

if (backupCancelImportBtn) {
  backupCancelImportBtn.addEventListener("click", () => {
    pendingBackupPayload = null;
    if (backupPreviewBox) backupPreviewBox.hidden = true;
  });
}

if (backupConfirmImportBtn) {
  backupConfirmImportBtn.addEventListener("click", async () => {
    if (!pendingBackupPayload) return;
    const mode = document.querySelector('input[name="backupImportMode"]:checked')?.value || "merge";
    backupConfirmImportBtn.disabled = true;
    try {
      const res = await importFullVaultBackup(pendingBackupPayload, { mode });
      if (!res.ok) {
        showBackupStatus(`⚠️ ${res.error || "นำเข้าไม่สำเร็จ"}`, "warn");
        return;
      }
      pendingBackupPayload = null;
      if (backupPreviewBox) backupPreviewBox.hidden = true;
      const st = res.stats;
      const detail =
        res.mode === "replace"
          ? `กู้คืนทับทั้งหมดสำเร็จ (${st.addedGroups} เรื่อง · ${st.addedChapters} ตอน · คง API Key เดิม)`
          : `รวมข้อมูลสำเร็จ: +${st.addedGroups} เรื่อง · +${st.addedChapters} ตอน${st.copiedChapters ? ` · สร้างสำเนาชนกัน ${st.copiedChapters} ตอน` : ""} · +${st.addedTraits} แม่สี · +${st.addedRelations} ความสัมพันธ์`;
      showBackupStatus(`✅ ${detail}`, "ok");
      refreshStorageStats();
    } catch (err) {
      showBackupStatus(`❌ นำเข้าไม่สำเร็จ: ${err?.message || err}`, "warn");
    } finally {
      backupConfirmImportBtn.disabled = false;
    }
  });
}

if (themePresetGrid) {
  themePresetGrid.addEventListener("click", (event) => {
    const btn = event.target.closest("[data-theme-preset]");
    if (!btn) return;
    setState({ themePreset: btn.dataset.themePreset });
  });
}

/* ===== Theme Toggle ===== */
const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
const systemDarkQuery = window.matchMedia("(prefers-color-scheme: dark)");

function getSystemScheme() {
  return systemDarkQuery.matches ? "dark" : "light";
}

function getRenderedScheme() {
  const content = colorSchemeMeta.getAttribute("content");
  if (content === "light" || content === "dark") return content;
  return getSystemScheme();
}

function applyScheme(value) {
  colorSchemeMeta.setAttribute("content", value || "light dark");
}

themeToggleBtn.addEventListener("click", () => {
  const target = getRenderedScheme() === "dark" ? "light" : "dark";
  try {
    localStorage.setItem("color-scheme", target);
  } catch {
    // ignore storage errors
  }
  applyScheme(target);
  syncSettingsControlsUI();
});

window.addEventListener("storage", (event) => {
  if (event.key === "color-scheme") {
    applyScheme(event.newValue || "light dark");
    syncSettingsControlsUI();
  }
});

/* ===== Delegated Sidebar & Trash Click Handlers ===== */
window.addEventListener("open-group-context-menu", (event) => {
  const { anchor, groupId, currentName } = event.detail || {};
  if (!anchor || !groupId) return;
  openContextMenu(anchor, { kind: "group", groupId, itemId: "", currentName });
});

sidebarItemList.addEventListener("click", (event) => {
  const moreBtn = event.target.closest(".more-btn[data-menu-kind]");
  if (moreBtn) {
    event.stopPropagation();
    openContextMenu(moreBtn, {
      kind: moreBtn.dataset.menuKind,
      groupId: moreBtn.dataset.groupId,
      itemId: moreBtn.dataset.itemId || "",
      currentName: moreBtn.dataset.currentName || "",
    });
    return;
  }

  const openBookBtn = event.target.closest("[data-open-shelf-book]");
  if (openBookBtn) {
    openBook(openBookBtn.dataset.openShelfBook);
    appShell.classList.remove("sidebar-open");
    openBookBtn.blur();
    return;
  }

  const itemBtn = event.target.closest(".chapter-item[data-item-id]");
  if (itemBtn) {
    setActiveGroupItem(itemBtn.dataset.groupId, itemBtn.dataset.itemId);
    appShell.classList.remove("sidebar-open");
    itemBtn.blur();
  }
});

trashListEl.addEventListener("click", (event) => {
  const restoreBtn = event.target.closest("[data-restore-id]");
  if (restoreBtn) {
    const id = restoreBtn.dataset.restoreId;
    const conflict = checkTrashRestoreConflict(id);
    if (!conflict) {
      restoreFromTrash(id);
      showTrashNotice("↩️ กู้คืนรายการกลับมาแล้ว");
    } else if (conflict.identical) {
      restoreFromTrash(id, "discard_duplicate");
      showTrashNotice("ℹ️ มีรายการที่ข้อมูลเหมือนกันอยู่แล้ว จึงไม่สร้างซ้ำ");
    } else {
      openConflictDialog(conflict);
    }
    return;
  }

  const purgeBtn = event.target.closest("[data-purge-id]");
  if (purgeBtn) {
    showTrashNotice("");
    deleteFromTrashPermanently(purgeBtn.dataset.purgeId);
  }
});

/* ===== Boot ===== */
subscribe(renderShell);
renderShell(getState(), { reason: "boot" });
initStore().finally(() => {
  syncBackendHealth();
});
