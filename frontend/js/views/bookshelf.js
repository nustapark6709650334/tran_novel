import {
  getState,
  getModeConfig,
  getModeGroups,
  openBook,
  addModeGroup,
} from "../store.js?v=21";
import { esc } from "../utils.js?v=21";

const COVER_GRADIENTS = [
  "linear-gradient(145deg, #1e3a5f 0%, #0f766e 100%)",
  "linear-gradient(145deg, #4c1d95 0%, #be185d 100%)",
  "linear-gradient(145deg, #334155 0%, #0284c7 100%)",
  "linear-gradient(145deg, #78350f 0%, #b45309 100%)",
  "linear-gradient(145deg, #14532d 0%, #0f766e 100%)",
  "linear-gradient(145deg, #312e81 0%, #6d28d9 100%)",
];

let boundContainer = null;
let shelfSearch = "";
let showCreateBookForm = false;

function getCoverStyle(group, index) {
  return group.coverGradient || COVER_GRADIENTS[index % COVER_GRADIENTS.length];
}

function attachHandlers(container) {
  if (boundContainer === container) return;
  boundContainer = container;

  container.addEventListener("click", (event) => {
    const state = getState();
    if (!state.showBookshelf) return;

    if (event.target.closest("[data-toggle-create-book]")) {
      showCreateBookForm = !showCreateBookForm;
      renderBookshelfView(container, getState());
      if (showCreateBookForm) {
        document.getElementById("shelfNewBookName")?.focus();
      }
      return;
    }

    const menuBtn = event.target.closest("[data-shelf-menu-group]");
    if (menuBtn) {
      event.stopPropagation();
      window.dispatchEvent(
        new CustomEvent("open-group-context-menu", {
          detail: {
            anchor: menuBtn,
            groupId: menuBtn.dataset.shelfMenuGroup,
            currentName: menuBtn.dataset.currentName || "",
          },
        })
      );
      return;
    }

    const openBtn = event.target.closest("[data-open-book]");
    if (openBtn) {
      openBook(openBtn.dataset.openBook);
    }
  });

  container.addEventListener("keydown", (event) => {
    if (!getState().showBookshelf) return;
    if (event.key !== "Enter" && event.key !== " ") return;
    if (event.target.closest("button, input, select, textarea")) return;
    const card = event.target.closest(".book-card[data-open-book]");
    if (!card) return;
    event.preventDefault();
    openBook(card.dataset.openBook);
  });

  container.addEventListener("submit", (event) => {
    if (!getState().showBookshelf) return;
    if (event.target.id === "shelfCreateBookForm") {
      event.preventDefault();
      const name = document.getElementById("shelfNewBookName")?.value?.trim();
      const tag = document.getElementById("shelfNewBookTag")?.value || "AUTO";
      if (!name) return;
      showCreateBookForm = false;
      addModeGroup(name, tag);
    }
  });

  container.addEventListener("input", (event) => {
    if (!getState().showBookshelf) return;
    if (event.target.id === "shelfSearchInput") {
      shelfSearch = event.target.value;
      const pos = event.target.selectionStart;
      renderBookshelfView(container, getState());
      const input = document.getElementById("shelfSearchInput");
      if (input) {
        input.focus();
        if (typeof pos === "number") input.setSelectionRange(pos, pos);
      }
    }
  });
}

export function renderBookshelfView(container, state) {
  attachHandlers(container);
  const { meta } = getModeConfig(state);
  const groups = getModeGroups(state);
  const q = shelfSearch.trim().toLowerCase();
  const filtered = q
    ? groups.filter(
        (g) =>
          (g.name || "").toLowerCase().includes(q) ||
          (g.tag || "").toLowerCase().includes(q)
      )
    : groups;

  const cardsHtml = filtered
    .map((g, idx) => {
      const items = g.items || [];
      const doneCount = items.filter((i) => i.status === "done").length;
      const pct = items.length > 0 ? Math.round((doneCount / items.length) * 100) : 0;
      const gradient = getCoverStyle(g, idx);

      return `
        <article class="book-card" data-open-book="${esc(g.id)}" role="button" tabindex="0" aria-label="เปิดเรื่อง ${esc(g.name)}">
          <div class="book-cover" style="background:${gradient};">
            <div class="book-spine" aria-hidden="true"></div>
            <div class="book-cover-top">
              <span class="book-lang-badge">${esc(g.tag || "AUTO")}</span>
              <button type="button" class="book-more-btn" data-shelf-menu-group="${esc(g.id)}" data-current-name="${esc(g.name)}" title="เปลี่ยนชื่อหรือลบเรื่อง" aria-label="ตัวเลือกของ ${esc(g.name)}">⋮</button>
            </div>
            <div class="book-cover-body">
              <div class="book-cover-emoji" aria-hidden="true">${meta.emoji}</div>
              <h3 class="book-cover-title">${esc(g.name)}</h3>
            </div>
            <div class="book-cover-footer">
              <span>${items.length} ตอน</span>
              <span>เสร็จ ${doneCount}/${items.length}</span>
            </div>
          </div>
          <div class="book-meta-bar">
            <div class="book-progress-track">
              <div class="book-progress-fill" style="width:${pct}%;"></div>
            </div>
            <span class="book-open-hint">เปิดอ่าน / จัดการตอน →</span>
          </div>
        </article>
      `;
    })
    .join("");

  container.innerHTML = `
    <div class="view-header">
      <div>
        <h2>📚 ชั้นหนังสือแปลนิยาย</h2>
        <p>เลือกเรื่องที่ต้องการเปิดแปล — เมื่อเปิดเข้าไปแล้ว แถบด้านซ้ายจะแสดงเฉพาะตอนของเรื่องนั้นๆ</p>
      </div>
      <div class="btn-row">
        <input id="shelfSearchInput" type="search" class="input" style="width:220px;" placeholder="ค้นหาชื่อเรื่อง..." value="${esc(shelfSearch)}" />
        <button type="button" class="btn primary" data-toggle-create-book="1">+ เพิ่มเรื่องใหม่</button>
      </div>
    </div>

    ${
      showCreateBookForm
        ? `
      <form id="shelfCreateBookForm" class="card stack-col" style="margin-bottom:18px;">
        <div class="card-head-row">
          <h3>📖 สร้างเรื่อง / กลุ่มใหม่ในโหมด ${esc(meta.label)}</h3>
          <button type="button" class="mini-text-btn" data-toggle-create-book="1" aria-label="ปิด">✕</button>
        </div>
        <div class="form-row-2">
          <div class="field-compact">
            <label for="shelfNewBookName">ชื่อเรื่อง / ชื่อกลุ่ม *</label>
            <input id="shelfNewBookName" type="text" class="input" placeholder="${esc(meta.newGroupPlaceholder)}" required />
          </div>
          <div class="field-compact">
            <label for="shelfNewBookTag">ภาษาต้นฉบับ / ประเภท</label>
            <select id="shelfNewBookTag" class="select">
              <option value="EN">EN (ภาษาอังกฤษ)</option>
              <option value="JP">JP (ภาษาญี่ปุ่น)</option>
              <option value="AUTO">Auto (หลายภาษา)</option>
            </select>
          </div>
        </div>
        <div class="btn-row end">
          <button type="button" class="btn ghost" data-toggle-create-book="1">ยกเลิก</button>
          <button type="submit" class="btn primary">✓ สร้างเรื่องใหม่</button>
        </div>
      </form>
    `
        : ""
    }

    <div class="bookshelf-grid">
      ${cardsHtml}
      <button type="button" class="book-add-card" data-toggle-create-book="1">
        <span class="book-add-plus" aria-hidden="true">+</span>
        <strong>เพิ่มเรื่องใหม่</strong>
        <small>แยกสารบัญและตอนของเรื่องนี้ต่างหาก</small>
      </button>
    </div>
  `;
}
