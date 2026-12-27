import { buildEntityMatcher, replaceEntitiesSinglePass } from "./utils.js?v=1";
import { buildLongDemoChapter } from "./demo_long.js?v=1";

const STORAGE_KEY = "ai_novel_translator_state_v1";
const TRASH_RETENTION_MS = 60 * 24 * 60 * 60 * 1000; // 60 days (~2 months)

const DEFAULT_STATE = {
  activeView: "translate",
  showBookshelf: true,
  themePreset: "editorial", // "editorial" | "antigravity" | "notion" | "diff"
  uiLanguage: "th", // "th" | "en"
  sidebarPinned: false,
  sidebarWidth: 264,
  sidebarSearch: "",
  trash: [],
  gemini: {
    apiKey: "",
    model: "gemini-2.5-flash", // "gemini-2.5-flash" | "gemini-2.5-pro"
    serverConfigured: false,
    status: "demo", // "online" | "demo"
  },
  aiBusy: false,
  backendOnline: false,
  saveStatus: "saved", // "saving" | "saved"
  translateState: {
    activeStep: 1,
    pipelineMode: "manual", // "manual" | "auto"
    autoCheckLog: "",
    viewLayout: "split", // "split" | "single"
    leftLayer: "source", // "source" | "tagged" | "ai_raw" | "final"
    rightLayer: "tagged",
    singleLayer: "final",
    prevSingleLayer: "tagged",
    activeParaIdx: 0,
    compactTags: false,
    showTagDrawer: true,
    showTagStudio: false,
    showDialogueStudio: false,
    tagCategories: [
      { id: "char", label: "ตัวละคร", emoji: "👤", color: "#3b5bfd", rule: "ทับศัพท์ไทยคงที่ทั้งเรื่อง" },
      { id: "place", label: "เมือง/สถานที่", emoji: "🏙️", color: "#0f766e", rule: "แปลความหมายหรือทับศัพท์ตามตาราง" },
      { id: "skill", label: "สกิล/ไอเทม", emoji: "⚔️", color: "#b45309", rule: "แปลเป็นไทยสละสลวย ห้ามปนอังกฤษ" },
      { id: "sfx", label: "SFX / คำญี่ปุ่น", emoji: "💥", color: "#9333ea", rule: "แปลเป็นเสียงไทยหรือคำเรียกที่เข้าบริบท" },
    ],
    byItem: {
      ch_001: {
        sourceText:
          'The morning fog clung to the cobblestone streets of Eldora as Arthur tightened the strap of his worn leather satchel.\n\nBeside the old clocktower, his sister Elina adjusted her Wooden Staff and glanced toward the northern gate. "Hey bro, are you sure the map leads past the Whispering Pinewood?" she asked softly.\n\nArthur smiled, holding up the Brass Compass their grandfather had left them. "Only one way to find out. Stay close, and we\'ll be back before sundown."',
        aiRawText:
          'หมอกยามเช้าเกาะแน่นอยู่บนถนนหินกรวดของเอลโดร่า ขณะที่อาร์เธอร์กระชับสายกระเป๋าหนังเก่าๆ ของเขา\n\nข้างหอนาฬิกาเก่า เอลิน่าน้องสาวของเขาปรับคทาไม้เก่าแล้วชำเลืองมองไปยังประตูทางเหนือ "พี่ชาย ฉันไม่แน่ใจนะว่าแผนที่มันนำไปผ่านป่าสนกระซิบจริงๆ เหรอ?" เธอถามเบาๆ\n\nอาร์เธอร์ยิ้ม ชูเข็มทิศทองเหลืองที่ปู่ทิ้งไว้ให้ "มีทางเดียวที่จะรู้ อยู่ใกล้ๆ พี่ไว้ แล้วเราจะกลับมาก่อนพระอาทิตย์ตก"',
        finalText:
          'สายหมอกยามเช้าลอยอ้อยอิ่งปกคลุมถนนหินกรวดแห่งเอลโดร่า อาร์เธอร์ขยับกระชับสายสะพายย่ามหนังเก่าคร่ำให้เข้าที่\n\nข้างหอนาฬิกาโบราณ เอลิน่าผู้เป็นน้องสาวขยับคทาไม้เก่าในมือพลางเหลือบมองไปทางประตูทิศเหนือ "พี่ชาย แน่ใจนะคะว่าแผนที่จะพาผ่านป่าสนกระซิบจริงๆ?" เธอเอ่ยถามเสียงแผ่ว\n\nอาร์เธอร์คลี่ยิ้มพลางยกเข็มทิศทองเหลืองที่ปู่มอบไว้ให้ขึ้นดู "ต้องลองไปดูถึงจะรู้ อย่าเดินห่างพี่นักล่ะ แล้วเราจะกลับมาก่อนพลบค่ำ"',
        regexReport: "✅ ตรวจคำทับศัพท์ 6 จุดตรงตามตาราง · ไม่พบตัวอักษรอังกฤษหลุดปน · แก้สรรพนามคู่ Elina → Arthur เรียบร้อย",
        history: [],
        redoStack: [],
        entities: [
          { id: "e_1", source: "Eldora", target: "เอลโดร่า", categoryId: "place", note: "เมืองท่าทางเหนือ" },
          { id: "e_2", source: "Arthur", target: "อาร์เธอร์", categoryId: "char", note: "พี่ชาย | แทนตัวว่า ผม/พี่" },
          { id: "e_3", source: "Elina", target: "เอลิน่า", categoryId: "char", note: "น้องสาว | แทนตัวว่า หนู" },
          { id: "e_4", source: "Whispering Pinewood", target: "ป่าสนกระซิบ", categoryId: "place", note: "ป่านอกประตูเหนือ" },
          { id: "e_5", source: "Wooden Staff", target: "คทาไม้เก่า", categoryId: "skill", note: "อาวุธเริ่มต้น" },
          { id: "e_6", source: "Brass Compass", target: "เข็มทิศทองเหลือง", categoryId: "skill", note: "ของดูต่างหน้าปู่" },
        ],
        dialogues: [
          {
            id: "d_1",
            quote: "Hey bro, are you sure the map leads past the Whispering Pinewood?",
            speaker: "Elina",
            listener: "Arthur",
            relation: "น้อง → พี่ชาย",
            selfPronoun: "หนู",
            addressTerm: "bro → พี่ชาย",
            particle: "คะ / ค่ะ",
          },
          {
            id: "d_2",
            quote: "Only one way to find out. Stay close, and we'll be back before sundown.",
            speaker: "Arthur",
            listener: "Elina",
            relation: "พี่ → น้อง",
            selfPronoun: "พี่",
            addressTerm: "เรา",
            particle: "ไม่ใส่",
          },
        ],
      },
      jp_001: {
        sourceText:
          '桜の木の下で、ミナは胸がドキドキするのを感じながらアキラ先輩を見上げた。\n\n「アキラ先輩、今日こそ言いたいことがあるんです……」\n\nアキラは静かに笑い、彼女の手をギュッと握り返した。',
        aiRawText:
          'ใต้ต้นซากุระ มินะรู้สึกว่าหัวใจเต้นตึกตักขณะที่เงยหน้ามองพี่อากิระ\n\n"พี่อากิระ วันนี้มีเรื่องที่อยากบอกจริงๆ ค่ะ......"\n\nอากิระยิ้มเงียบๆ แล้วบีบมือเธอแน่นตอบกลับ',
        finalText:
          'ใต้ร่มเงาซากุระ มินะรู้สึกได้ถึงหัวใจที่เต้นตึกตักไม่เป็นจังหวะ ขณะเงยหน้าสบตารุ่นพี่อย่างพี่อากิระ\n\n"พี่อากิระคะ วันนี้หนูมีเรื่องที่ตั้งใจจะบอกให้ได้ค่ะ……"\n\nอากิระแย้มยิ้มอ่อนโยน ก่อนกุมมือเธอไว้แน่นตอบกลับ',
        regexReport: "✅ ตรวจคำเฉพาะและ SFX 4 จุดตรงตามตาราง · แปลง -senpai เป็น 'พี่' เรียบร้อย",
        history: [],
        redoStack: [],
        entities: [
          { id: "ej_1", source: "ミナ", target: "มินะ", categoryId: "char", note: "รุ่นน้อง | แทนตัวว่า หนู" },
          { id: "ej_2", source: "アキラ先輩", target: "พี่อากิระ", categoryId: "char", note: "รุ่นพี่ | -senpai → พี่" },
          { id: "ej_3", source: "ドキドキ", target: "ตึกตัก", categoryId: "sfx", note: "เสียงหัวใจเต้นรัว" },
          { id: "ej_4", source: "ギュッと", target: "แน่น", categoryId: "sfx", note: "กิริยาบีบ/กุมมือแน่น" },
        ],
        dialogues: [
          {
            id: "dj_1",
            quote: "アキラ先輩、今日こそ言いたいことがあるんです……",
            speaker: "ミナ",
            listener: "アキラ",
            relation: "รุ่นน้อง → รุ่นพี่",
            selfPronoun: "หนู",
            addressTerm: "先輩 → พี่อากิระ",
            particle: "คะ / ค่ะ",
          },
        ],
      },
    },
  },
  modes: {
    translate: {
      activeGroupId: "grp_en_demo",
      activeItemId: "ch_001",
      groups: [
        {
          id: "grp_en_demo",
          name: "Sample Fantasy (Demo)",
          tag: "EN",
          collapsed: false,
          items: [
            { id: "ch_001", code: "ch_001", title: "หมอกยามเช้าแห่งเอลโดร่า", status: "done", meta: "เสร็จ" },
            { id: "ch_002", code: "ch_002", title: "ป่าสนกระซิบกับแผนที่เก่า", status: "draft", meta: "ร่าง" },
            { id: "ch_003", code: "ch_003", title: "เงาปริศนาหน้าประตูเหนือ", status: "pending", meta: "รอแปล" },
            { id: "ch_long", code: "ch_long", title: "บททดสอบยาวพิเศษ (~8,000 คำ)", status: "done", meta: "8,000 คำ" },
          ],
        },
        {
          id: "grp_jp_ln",
          name: "ตัวอย่างไลท์โนเวลญี่ปุ่น",
          tag: "JP",
          collapsed: false,
          items: [
            { id: "jp_001", code: "ch_001", title: "การพบกันใต้ต้นซากุระ", status: "done", meta: "เสร็จ" },
            { id: "jp_002", code: "ch_002", title: "คำท้าจากรุ่นพี่สายฟ้า", status: "pending", meta: "รอแปล" },
          ],
        },
        {
          id: "grp_solo",
          name: "ตอนแยกเดี่ยว (ไม่จัดกลุ่ม)",
          tag: "AUTO",
          collapsed: false,
          items: [
            { id: "solo_001", code: "oneshot_1", title: "เรื่องสั้นทดลองแปล", status: "pending", meta: "รอแปล" },
          ],
        },
      ],
    },
  },
};

export const MODE_META = {
  translate: {
    label: "แปลนิยาย",
    emoji: "🌐",
    listTitle: "ตอนที่แปล",
    searchPlaceholder: "ค้นหากลุ่ม / ตอนที่แปล...",
    newGroupPlaceholder: "ชื่อเรื่องใหม่ (เช่น เรื่องใหม่ A)...",
  },
};

function purgeExpiredList(list) {
  const now = Date.now();
  return (Array.isArray(list) ? list : []).filter((entry) => (entry.expiresAt || 0) > now);
}

function collectReferencedIds(modes, trash) {
  const valid = new Set();
  for (const g of modes?.translate?.groups || []) {
    for (const item of g.items || []) {
      if (item?.id) valid.add(item.id);
    }
  }
  for (const entry of trash || []) {
    if (entry.kind === "group") {
      for (const item of entry.payload?.items || []) {
        if (item?.id) valid.add(item.id);
      }
    } else if (entry.kind === "entity" || entry.kind === "dialogue") {
      if (entry.itemId) valid.add(entry.itemId);
    } else if (entry.payload?.id) {
      valid.add(entry.payload.id);
    }
  }
  return valid;
}

function pruneOrphanDict(dict, validSet) {
  const next = {};
  for (const [key, value] of Object.entries(dict || {})) {
    if (validSet.has(key)) next[key] = value;
  }
  return next;
}

function ensureLongDemoData(mergedModes, validTrash, byItem) {
  const alreadyPresent =
    (mergedModes.translate?.groups || []).some((g) => (g.items || []).some((i) => i.id === "ch_long")) ||
    (validTrash || []).some(
      (t) =>
        (t.kind === "item" && t.payload?.id === "ch_long") ||
        (t.kind === "group" && (t.payload?.items || []).some((i) => i.id === "ch_long"))
    );

  if (!alreadyPresent) {
    const demoGroup =
      (mergedModes.translate?.groups || []).find((g) => g.id === "grp_en_demo") ||
      mergedModes.translate?.groups?.[0];
    if (demoGroup) {
      demoGroup.items = [
        ...(demoGroup.items || []),
        { id: "ch_long", code: "ch_long", title: "บททดสอบยาวพิเศษ (~8,000 คำ)", status: "done", meta: "8,000 คำ" },
      ];
    }
  }

  if (!byItem.ch_long) {
    byItem.ch_long = buildLongDemoChapter();
  }
}

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const fresh = structuredClone(DEFAULT_STATE);
      fresh.translateState.byItem.ch_long = buildLongDemoChapter();
      return fresh;
    }
    const parsed = JSON.parse(raw);
    const base = structuredClone(DEFAULT_STATE);
    const validTrash = purgeExpiredList(parsed.trash);
    const mergedModes = {
      translate: { ...base.modes.translate, ...(parsed.modes?.translate || {}) },
    };
    const rawTranslateByItem = {
      ...base.translateState.byItem,
      ...(parsed.translateState?.byItem || {}),
    };
    ensureLongDemoData(mergedModes, validTrash, rawTranslateByItem);
    const validTranslateIds = collectReferencedIds(mergedModes, validTrash);
    const mergedTranslateByItem = pruneOrphanDict(rawTranslateByItem, validTranslateIds);
    const mergedGemini = {
      ...base.gemini,
      ...(parsed.gemini || {}),
      serverConfigured: false,
      status: "demo",
    };

    return {
      ...base,
      ...parsed,
      activeView: "translate",
      trash: validTrash,
      gemini: mergedGemini,
      aiBusy: false,
      translateState: {
        ...base.translateState,
        ...(parsed.translateState || {}),
        tagCategories:
          Array.isArray(parsed.translateState?.tagCategories) && parsed.translateState.tagCategories.length
            ? parsed.translateState.tagCategories
            : base.translateState.tagCategories,
        byItem: mergedTranslateByItem,
      },
      modes: mergedModes,
      saveStatus: "saved",
    };
  } catch {
    const fresh = structuredClone(DEFAULT_STATE);
    fresh.translateState.byItem.ch_long = buildLongDemoChapter();
    return fresh;
  }
}

let state = loadInitialState();
const listeners = new Set();
let saveTimer = null;

function notify(meta = { reason: "state" }) {
  for (const fn of listeners) {
    fn(state, meta);
  }
}

export function getState() {
  return state;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setState(patch, { persist = true, reason = "state" } = {}) {
  const nextGemini = patch.gemini ? { ...state.gemini, ...patch.gemini } : state.gemini;
  if (patch.gemini) {
    const hasKey = Boolean(nextGemini.serverConfigured || (nextGemini.apiKey || "").trim());
    const nextBackend = "backendOnline" in patch ? patch.backendOnline : state.backendOnline;
    nextGemini.status = nextBackend && hasKey ? "online" : "demo";
  } else if ("backendOnline" in patch) {
    const hasKey = Boolean(nextGemini.serverConfigured || (nextGemini.apiKey || "").trim());
    nextGemini.status = patch.backendOnline && hasKey ? "online" : "demo";
  }

  state = { ...state, ...patch, gemini: nextGemini };

  if (persist) {
    state = { ...state, saveStatus: "saving" };
    notify({ reason });
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      try {
        const toStore = { ...state };
        delete toStore.saveStatus;
        delete toStore.backendOnline;
        delete toStore.aiBusy;
        delete toStore.sidebarSearch;
        localStorage.setItem(STORAGE_KEY, JSON.stringify(toStore));
      } catch {
        // ignore storage errors
      }
      state = { ...state, saveStatus: "saved" };
      notify({ reason: "autosave" });
    }, 350);
  } else {
    notify({ reason });
  }
}

export function getModeConfig(s = state) {
  return { view: "translate", meta: MODE_META.translate, data: s.modes.translate };
}

export function getModeGroups(s = state) {
  return getModeConfig(s).data.groups || [];
}

export function getActiveGroup(s = state) {
  const { data } = getModeConfig(s);
  const groups = data.groups || [];
  return groups.find((g) => g.id === data.activeGroupId) || groups[0] || null;
}

export function getActiveItem(s = state) {
  const { data } = getModeConfig(s);
  const group = getActiveGroup(s);
  if (!group) return null;
  const items = group.items || [];
  return items.find((i) => i.id === data.activeItemId) || items[0] || null;
}

export function isGeminiReady(s = state) {
  return Boolean(s.backendOnline && (s.gemini?.serverConfigured || (s.gemini?.apiKey || "").trim()));
}

export function setActiveGroupItem(groupId, itemId) {
  const { data } = getModeConfig(state);
  const patch = {
    showBookshelf: false,
    modes: {
      ...state.modes,
      translate: { ...data, activeGroupId: groupId, activeItemId: itemId },
    },
  };
  if (data.activeItemId !== itemId) {
    patch.translateState = {
      ...state.translateState,
      activeParaIdx: 0,
      autoCheckLog: "",
      showTagStudio: false,
      showDialogueStudio: false,
    };
  }
  setState(patch);
}

export function openBook(groupId) {
  const { data } = getModeConfig(state);
  const target = (data.groups || []).find((g) => g.id === groupId);
  if (!target) return;
  const keepCurrentItem =
    groupId === data.activeGroupId && (target.items || []).some((i) => i.id === data.activeItemId);
  const targetItemId = keepCurrentItem ? data.activeItemId : target.items?.[0]?.id || "";
  setState({
    showBookshelf: false,
    sidebarSearch: "",
    modes: {
      ...state.modes,
      translate: { ...data, activeGroupId: groupId, activeItemId: targetItemId },
    },
    translateState: {
      ...state.translateState,
      ...(keepCurrentItem ? {} : { activeParaIdx: 0, autoCheckLog: "" }),
      showTagStudio: false,
      showDialogueStudio: false,
    },
  });
}

export function openBookshelf() {
  setState({
    showBookshelf: true,
    sidebarSearch: "",
  });
}

export function addModeGroup(name, tag = "AUTO") {
  const trimmed = (name || "").trim();
  if (!trimmed) return;
  const { data } = getModeConfig(state);
  const id = `grp_${Date.now().toString(36)}`;
  const newGroup = {
    id,
    name: trimmed,
    tag: (tag || "AUTO").trim(),
    collapsed: false,
    items: [],
  };
  setState({
    showBookshelf: false,
    modes: {
      ...state.modes,
      translate: {
        ...data,
        groups: [...data.groups, newGroup],
        activeGroupId: id,
        activeItemId: "",
      },
    },
    translateState: {
      ...state.translateState,
      activeParaIdx: 0,
      autoCheckLog: "",
      showTagStudio: false,
      showDialogueStudio: false,
    },
  });
}

export function addModeItem(groupId) {
  const { data } = getModeConfig(state);
  const targetGroupId = groupId || data.activeGroupId || data.groups[0]?.id;
  if (!targetGroupId) return;

  let createdId = "";
  const groups = data.groups.map((g) => {
    if (g.id !== targetGroupId) return g;
    const nextNum = (g.items?.length || 0) + 1;
    const uid = `${Date.now().toString(36)}_${nextNum}`;
    const numStr = String(nextNum).padStart(3, "0");
    createdId = `tr_${uid}`;
    const newItem = {
      id: createdId,
      code: `ch_${numStr}`,
      title: `ตอนแปลที่ ${nextNum} (ใหม่)`,
      status: "pending",
      meta: "รอแปล",
    };
    return { ...g, collapsed: false, items: [...(g.items || []), newItem] };
  });

  if (!createdId) return;
  setState({
    modes: {
      ...state.modes,
      translate: {
        ...data,
        groups,
        activeGroupId: targetGroupId,
        activeItemId: createdId,
      },
    },
    translateState: {
      ...state.translateState,
      activeParaIdx: 0,
      autoCheckLog: "",
      showTagStudio: false,
      showDialogueStudio: false,
    },
  });
}

export function renameModeGroup(groupId, newName) {
  const trimmed = (newName || "").trim();
  if (!trimmed) return;
  const { data } = getModeConfig(state);
  const groups = data.groups.map((g) => (g.id === groupId ? { ...g, name: trimmed } : g));
  setState({
    modes: {
      ...state.modes,
      translate: { ...data, groups },
    },
  });
}

export function renameModeItem(groupId, itemId, newTitle) {
  const trimmed = (newTitle || "").trim();
  if (!trimmed) return;
  const { data } = getModeConfig(state);
  const groups = data.groups.map((g) => {
    if (g.id !== groupId) return g;
    return {
      ...g,
      items: (g.items || []).map((item) =>
        item.id === itemId ? { ...item, title: trimmed } : item
      ),
    };
  });
  setState({
    modes: {
      ...state.modes,
      translate: { ...data, groups },
    },
  });
}

function updateItemStatusMeta(itemId, status, meta) {
  const { data } = getModeConfig(state);
  const groups = (data.groups || []).map((g) => ({
    ...g,
    items: (g.items || []).map((item) =>
      item.id === itemId ? { ...item, status, meta } : item
    ),
  }));
  setState({
    modes: {
      ...state.modes,
      translate: { ...data, groups },
    },
  });
}

export function trashModeGroup(groupId) {
  const { data } = getModeConfig(state);
  const target = data.groups.find((g) => g.id === groupId);
  if (!target) return;

  const now = Date.now();
  const trashEntry = {
    trashId: `trsh_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    kind: "group",
    mode: "translate",
    groupId: target.id,
    groupName: target.name,
    payload: structuredClone(target),
    deletedAt: now,
    expiresAt: now + TRASH_RETENTION_MS,
  };

  const remaining = data.groups.filter((g) => g.id !== groupId);
  const nextGroupId =
    data.activeGroupId === groupId ? remaining[0]?.id || "" : data.activeGroupId;
  const nextItemId =
    data.activeGroupId === groupId ? remaining[0]?.items?.[0]?.id || "" : data.activeItemId;

  const deletingActive = data.activeGroupId === groupId || remaining.length === 0;
  setState({
    ...(deletingActive ? { showBookshelf: true } : {}),
    trash: [trashEntry, ...purgeExpiredList(state.trash)],
    modes: {
      ...state.modes,
      translate: {
        ...data,
        groups: remaining,
        activeGroupId: nextGroupId,
        activeItemId: nextItemId,
      },
    },
  });
}

export function trashModeItem(groupId, itemId) {
  const { data } = getModeConfig(state);
  const targetGroup = data.groups.find((g) => g.id === groupId);
  if (!targetGroup) return;
  const targetItem = (targetGroup.items || []).find((i) => i.id === itemId);
  if (!targetItem) return;

  const now = Date.now();
  const trashEntry = {
    trashId: `trsh_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    kind: "item",
    mode: "translate",
    groupId: targetGroup.id,
    groupName: targetGroup.name,
    groupTag: targetGroup.tag || "AUTO",
    payload: structuredClone(targetItem),
    deletedAt: now,
    expiresAt: now + TRASH_RETENTION_MS,
  };

  const groups = data.groups.map((g) => {
    if (g.id !== groupId) return g;
    return { ...g, items: (g.items || []).filter((i) => i.id !== itemId) };
  });

  let nextItemId = data.activeItemId;
  if (data.activeItemId === itemId) {
    const updatedGroup = groups.find((g) => g.id === groupId);
    nextItemId = updatedGroup?.items?.[0]?.id || "";
  }

  setState({
    trash: [trashEntry, ...purgeExpiredList(state.trash)],
    modes: {
      ...state.modes,
      translate: { ...data, groups, activeItemId: nextItemId },
    },
  });
}

function createTrashMeta() {
  const now = Date.now();
  return {
    trashId: `trsh_${now.toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    deletedAt: now,
    expiresAt: now + TRASH_RETENTION_MS,
  };
}

function findTranslateItemMeta(itemId) {
  for (const g of state.modes.translate?.groups || []) {
    const found = (g.items || []).find((i) => i.id === itemId);
    if (found) {
      return {
        groupId: g.id,
        groupName: g.name,
        groupTag: g.tag || "AUTO",
        itemCode: found.code || itemId,
        itemTitle: found.title || "",
      };
    }
  }
  const activeGroup = getActiveGroup(state);
  return {
    groupId: activeGroup?.id || "",
    groupName: activeGroup?.name || "",
    groupTag: activeGroup?.tag || "AUTO",
    itemCode: itemId,
    itemTitle: "",
  };
}

function mergeUniqueAliases(existingAliases, incomingAliases) {
  const seen = new Set();
  const out = [];
  for (const raw of `${existingAliases || ""},${incomingAliases || ""}`.split(",")) {
    const val = raw.trim();
    if (!val) continue;
    const key = val.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(val);
  }
  return out.join(", ");
}

function mergeNotes(existingNote, incomingNote) {
  const a = (existingNote || "").trim();
  const b = (incomingNote || "").trim();
  if (!a) return b;
  if (!b) return a;
  if (a.toLowerCase().includes(b.toLowerCase())) return a;
  if (b.toLowerCase().includes(a.toLowerCase())) return b;
  return `${a} · ${b}`;
}

export function checkTrashRestoreConflict(trashId) {
  const validTrash = purgeExpiredList(state.trash);
  const entry = validTrash.find((t) => t.trashId === trashId);
  if (!entry) return null;

  if (entry.kind === "entity") {
    const cur = getTranslateItemData(state, entry.itemId);
    const srcLower = (entry.payload?.source || "").trim().toLowerCase();
    const existing = (cur.entities || []).find((e) => (e.source || "").trim().toLowerCase() === srcLower);
    if (!existing) return null;
    const identical =
      existing.target === entry.payload.target &&
      existing.categoryId === entry.payload.categoryId &&
      (existing.aliases || "") === (entry.payload.aliases || "") &&
      (existing.note || "") === (entry.payload.note || "") &&
      Boolean(existing.caseSensitive) === Boolean(entry.payload.caseSensitive);
    return { kind: "entity", trashEntry: entry, existing, identical };
  }

  if (entry.kind === "tag_category") {
    const lblLower = (entry.payload?.label || "").trim().toLowerCase();
    const existing = (state.translateState.tagCategories || []).find(
      (c) => c.id === entry.payload.id || (c.label || "").trim().toLowerCase() === lblLower
    );
    if (!existing) return null;
    const identical =
      existing.label === entry.payload.label &&
      existing.emoji === entry.payload.emoji &&
      existing.color === entry.payload.color &&
      (existing.rule || "") === (entry.payload.rule || "");
    return { kind: "tag_category", trashEntry: entry, existing, identical };
  }

  if (entry.kind === "dialogue") {
    const q = (entry.payload?.quote || "").trim().toLowerCase();
    if (!q) return null;
    const cur = getTranslateItemData(state, entry.itemId);
    const existing = (cur.dialogues || []).find((d) => (d.quote || "").trim().toLowerCase() === q);
    if (!existing) return null;
    const identical =
      existing.speaker === entry.payload.speaker &&
      existing.listener === entry.payload.listener &&
      existing.selfPronoun === entry.payload.selfPronoun &&
      existing.addressTerm === entry.payload.addressTerm &&
      existing.particle === entry.payload.particle;
    return { kind: "dialogue", trashEntry: entry, existing, identical };
  }

  return null;
}

export function restoreFromTrash(trashId, resolution = "default") {
  const validTrash = purgeExpiredList(state.trash);
  const entry = validTrash.find((t) => t.trashId === trashId);
  if (!entry) return;

  const remainingTrash = validTrash.filter((t) => t.trashId !== trashId);

  if (entry.kind === "entity") {
    if (resolution === "discard_duplicate") {
      setState({ trash: remainingTrash });
      return;
    }
    const nextCats = [...(state.translateState.tagCategories || [])];
    let resolvedCatId = entry.payload.categoryId;
    if (!nextCats.some((c) => c.id === resolvedCatId)) {
      if (entry.categorySnapshot) {
        nextCats.push(structuredClone(entry.categorySnapshot));
      } else {
        resolvedCatId = nextCats[0]?.id || "char";
      }
    }
    const cur = getTranslateItemData(state, entry.itemId);
    const list = [...(cur.entities || [])];
    const srcLower = (entry.payload?.source || "").trim().toLowerCase();
    const idx = list.findIndex((e) => (e.source || "").trim().toLowerCase() === srcLower);
    if (idx >= 0 && resolution === "replace") {
      list[idx] = { ...structuredClone(entry.payload), categoryId: resolvedCatId };
    } else if (idx >= 0 && resolution === "merge") {
      list[idx] = {
        ...list[idx],
        aliases: mergeUniqueAliases(list[idx].aliases, entry.payload.aliases),
        note: mergeNotes(list[idx].note, entry.payload.note),
      };
    } else {
      list.push({ ...structuredClone(entry.payload), categoryId: resolvedCatId });
    }
    setState({
      trash: remainingTrash,
      translateState: {
        ...state.translateState,
        tagCategories: nextCats,
        byItem: {
          ...state.translateState.byItem,
          [entry.itemId]: { ...cur, entities: list },
        },
      },
    });
    return;
  }

  if (entry.kind === "tag_category") {
    if (resolution === "discard_duplicate") {
      setState({ trash: remainingTrash });
      return;
    }
    const nextCats = [...(state.translateState.tagCategories || [])];
    const lblLower = (entry.payload?.label || "").trim().toLowerCase();
    const idx = nextCats.findIndex(
      (c) => c.id === entry.payload.id || (c.label || "").trim().toLowerCase() === lblLower
    );
    if (idx >= 0 && resolution === "replace") {
      nextCats[idx] = {
        ...nextCats[idx],
        label: entry.payload.label,
        emoji: entry.payload.emoji,
        color: entry.payload.color,
        rule: entry.payload.rule,
      };
    } else if (idx >= 0 && resolution === "keep_both") {
      nextCats.push({
        ...structuredClone(entry.payload),
        id: `cat_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        label: `${entry.payload.label} (กู้คืน)`,
      });
    } else {
      nextCats.push(structuredClone(entry.payload));
    }
    setState({
      trash: remainingTrash,
      translateState: {
        ...state.translateState,
        tagCategories: nextCats,
      },
    });
    return;
  }

  if (entry.kind === "dialogue") {
    if (resolution === "discard_duplicate") {
      setState({ trash: remainingTrash });
      return;
    }
    const cur = getTranslateItemData(state, entry.itemId);
    const list = [...(cur.dialogues || [])];
    const q = (entry.payload?.quote || "").trim().toLowerCase();
    const idx = q ? list.findIndex((d) => (d.quote || "").trim().toLowerCase() === q) : -1;
    if (idx >= 0 && resolution === "replace") {
      list[idx] = structuredClone(entry.payload);
    } else if (idx >= 0 && resolution === "keep_both") {
      list.push({
        ...structuredClone(entry.payload),
        id: `dlg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      });
    } else {
      list.push(structuredClone(entry.payload));
    }
    setState({
      trash: remainingTrash,
      translateState: {
        ...state.translateState,
        byItem: {
          ...state.translateState.byItem,
          [entry.itemId]: { ...cur, dialogues: list },
        },
      },
    });
    return;
  }

  const modeData = state.modes.translate;
  const groups = [...(modeData.groups || [])];
  let nextActiveGroupId = modeData.activeGroupId;
  let nextActiveItemId = modeData.activeItemId;

  if (entry.kind === "group") {
    const exists = groups.some((g) => g.id === entry.payload.id);
    const restoredGroup = {
      ...structuredClone(entry.payload),
      id: exists ? `grp_${Date.now().toString(36)}` : entry.payload.id,
      collapsed: false,
    };
    groups.push(restoredGroup);
    nextActiveGroupId = restoredGroup.id;
    nextActiveItemId = restoredGroup.items?.[0]?.id || nextActiveItemId;
  } else {
    const idx = groups.findIndex((g) => g.id === entry.groupId);
    if (idx >= 0) {
      const targetGroup = groups[idx];
      groups[idx] = {
        ...targetGroup,
        collapsed: false,
        items: [...(targetGroup.items || []), structuredClone(entry.payload)],
      };
      nextActiveGroupId = targetGroup.id;
    } else {
      const recreated = {
        id: entry.groupId || `grp_${Date.now().toString(36)}`,
        name: entry.groupName || "เรื่องที่กู้คืน",
        tag: entry.groupTag || "AUTO",
        collapsed: false,
        items: [structuredClone(entry.payload)],
      };
      groups.push(recreated);
      nextActiveGroupId = recreated.id;
    }
    nextActiveItemId = entry.payload.id;
  }

  setState({
    trash: remainingTrash,
    modes: {
      ...state.modes,
      translate: {
        ...modeData,
        groups,
        activeGroupId: nextActiveGroupId,
        activeItemId: nextActiveItemId,
      },
    },
  });
}

export function deleteFromTrashPermanently(trashId) {
  const nextTrash = purgeExpiredList(state.trash).filter((t) => t.trashId !== trashId);
  const validTranslateIds = collectReferencedIds(state.modes, nextTrash);
  setState({
    trash: nextTrash,
    translateState: {
      ...state.translateState,
      byItem: pruneOrphanDict(state.translateState.byItem, validTranslateIds),
    },
  });
}

export function emptyTrash() {
  const validTranslateIds = collectReferencedIds(state.modes, []);
  setState({
    trash: [],
    translateState: {
      ...state.translateState,
      byItem: pruneOrphanDict(state.translateState.byItem, validTranslateIds),
    },
  });
}

export const SIDEBAR_MIN_W = 210;
export const SIDEBAR_MAX_W = 420;

export function setSidebarWidth(px) {
  const clamped = Math.round(Math.min(SIDEBAR_MAX_W, Math.max(SIDEBAR_MIN_W, Number(px) || 264)));
  setState({ sidebarWidth: clamped });
}

export function getDaysRemaining(expiresAt) {
  const diff = (expiresAt || 0) - Date.now();
  return Math.max(0, Math.ceil(diff / (24 * 60 * 60 * 1000)));
}

/* ===== Translate Pipeline ===== */
export function getTranslateItemData(s = state, itemId) {
  const id = itemId || getActiveItem(s)?.id || "ch_001";
  const existing = s.translateState?.byItem?.[id];
  if (existing) {
    return {
      sourceText: "",
      aiRawText: "",
      finalText: "",
      regexReport: "",
      history: [],
      redoStack: [],
      entities: [],
      dialogues: [],
      ...existing,
    };
  }
  return {
    sourceText: "",
    aiRawText: "",
    finalText: "",
    regexReport: "",
    history: [],
    redoStack: [],
    entities: [],
    dialogues: [],
  };
}

export function updateTranslateUI(patch) {
  setState({
    translateState: {
      ...state.translateState,
      ...patch,
    },
  });
}

export function setSingleLayer(nextLayer, paraIdx) {
  const ts = state.translateState;
  if (!nextLayer || nextLayer === ts.singleLayer) return;
  setState({
    translateState: {
      ...ts,
      prevSingleLayer: ts.singleLayer,
      singleLayer: nextLayer,
      ...(typeof paraIdx === "number" ? { activeParaIdx: paraIdx } : {}),
    },
  });
}

export function swapRecentSingleLayer(paraIdx) {
  const ts = state.translateState;
  const current = ts.singleLayer || "final";
  let target = ts.prevSingleLayer;
  if (!target || target === current) {
    target = ts.activeStep === 1
      ? current === "source" ? "tagged" : "source"
      : current === "final" ? "tagged" : "final";
  }
  setState({
    translateState: {
      ...ts,
      singleLayer: target,
      prevSingleLayer: current,
      ...(typeof paraIdx === "number" ? { activeParaIdx: paraIdx } : {}),
    },
  });
}

export function splitParagraphs(text) {
  if (!text || !text.trim()) return [];
  return text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
}

function patchTranslateItem(itemId, updater) {
  const current = getTranslateItemData(state, itemId);
  const next = updater(structuredClone(current));
  setState({
    translateState: {
      ...state.translateState,
      byItem: {
        ...state.translateState.byItem,
        [itemId]: next,
      },
    },
  });
}

export function setTranslateStep(step) {
  const clamped = Math.min(5, Math.max(1, Number(step) || 1));
  setState({ translateState: { ...state.translateState, activeStep: clamped } });
}

export function setTranslatePipelineMode(mode) {
  const next = mode === "auto" ? "auto" : "manual";
  setState({ translateState: { ...state.translateState, pipelineMode: next } });
}

export function updateChapterSource(itemId, text) {
  patchTranslateItem(itemId, (data) => ({ ...data, sourceText: text }));
}

export function applyFinalParagraph(itemId, paraIdx, newParaText) {
  patchTranslateItem(itemId, (d) => {
    const baseParas = splitParagraphs(d.finalText || d.aiRawText || "");
    const srcCount = splitParagraphs(d.sourceText).length;
    const targetLen = Math.max(baseParas.length, paraIdx + 1, srcCount);
    while (baseParas.length < targetLen) baseParas.push("(ยังไม่แปล)");
    const prevFull = splitParagraphs(d.finalText || d.aiRawText || "").join("\n\n");
    const cleaned = newParaText.trim();
    baseParas[paraIdx] = cleaned || (baseParas.length > 1 ? "—" : "");
    const nextFull = baseParas.filter(Boolean).join("\n\n");
    if (prevFull === nextFull) return d;
    return {
      ...d,
      history: [...(d.history || []).slice(-19), prevFull],
      redoStack: [],
      finalText: nextFull,
    };
  });
}

export function undoFinalText(itemId) {
  patchTranslateItem(itemId, (d) => {
    const hist = d.history || [];
    if (hist.length === 0) return d;
    const prev = hist[hist.length - 1];
    return {
      ...d,
      finalText: prev,
      history: hist.slice(0, -1),
      redoStack: [...(d.redoStack || []).slice(-19), d.finalText || ""],
    };
  });
}

export function redoFinalText(itemId) {
  patchTranslateItem(itemId, (d) => {
    const redo = d.redoStack || [];
    if (redo.length === 0) return d;
    const next = redo[redo.length - 1];
    return {
      ...d,
      finalText: next,
      redoStack: redo.slice(0, -1),
      history: [...(d.history || []).slice(-19), d.finalText || ""],
    };
  });
}

export function addTagCategory({ label, emoji, color, rule }) {
  const cleanLabel = (label || "").trim();
  if (!cleanLabel) return;
  const id = `cat_${Date.now().toString(36)}`;
  const newCat = {
    id,
    label: cleanLabel,
    emoji: (emoji || "🏷️").trim(),
    color: color || "#0891b2",
    rule: (rule || "แปลตามบริบท").trim(),
  };
  setState({
    translateState: {
      ...state.translateState,
      tagCategories: [...state.translateState.tagCategories, newCat],
    },
  });
}

export function updateTagCategory(catId, { label, emoji, color, rule }) {
  const cleanLabel = (label || "").trim();
  if (!cleanLabel) return;
  const nextCats = state.translateState.tagCategories.map((c) =>
    c.id === catId
      ? {
          ...c,
          label: cleanLabel,
          emoji: (emoji || c.emoji || "🏷️").trim(),
          color: color || c.color || "#3b5bfd",
          rule: (rule || "").trim() || "แปลตามบริบท",
        }
      : c
  );
  setState({
    translateState: {
      ...state.translateState,
      tagCategories: nextCats,
    },
  });
}

export function deleteTagCategory(catId) {
  const cats = state.translateState.tagCategories;
  if (cats.length <= 1) return null;
  const cat = cats.find((c) => c.id === catId);
  if (!cat) return null;
  const remaining = cats.filter((c) => c.id !== catId);
  const fallbackId = remaining[0].id;
  const nextByItem = { ...state.translateState.byItem };
  for (const [itemId, entry] of Object.entries(nextByItem)) {
    if (!entry?.entities) continue;
    let changed = false;
    const nextEntities = entry.entities.map((e) => {
      if (e.categoryId === catId) {
        changed = true;
        return { ...e, categoryId: fallbackId };
      }
      return e;
    });
    if (changed) nextByItem[itemId] = { ...entry, entities: nextEntities };
  }
  const trashEntry = {
    ...createTrashMeta(),
    kind: "tag_category",
    mode: "translate",
    payload: structuredClone(cat),
  };
  setState({
    trash: [trashEntry, ...purgeExpiredList(state.trash)],
    translateState: {
      ...state.translateState,
      tagCategories: remaining,
      byItem: nextByItem,
    },
  });
  return trashEntry.trashId;
}

export function upsertEntityTag(itemId, entity) {
  const source = (entity.source || "").trim();
  const target = (entity.target || "").trim();
  if (!source || !target) return;
  const aliases = (entity.aliases || "").trim();
  const caseSensitive = Boolean(entity.caseSensitive);
  const scope = entity.scope === "group" ? "group" : "chapter";
  const categoryId = entity.categoryId || state.translateState.tagCategories[0]?.id || "char";
  const note = (entity.note || "").trim();

  const applyToList = (list, useId) => {
    const copy = [...(list || [])];
    const idx = useId
      ? copy.findIndex((e) => e.id === useId)
      : copy.findIndex((e) => e.source.toLowerCase() === source.toLowerCase());
    if (idx >= 0) {
      copy[idx] = { ...copy[idx], source, target, categoryId, note, aliases, caseSensitive, scope };
    } else {
      copy.push({
        id: `ent_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        source,
        target,
        categoryId,
        note,
        aliases,
        caseSensitive,
        scope,
      });
    }
    return copy;
  };

  if (scope === "group") {
    const group = getActiveGroup(state);
    const groupItemIds = (group?.items || []).map((i) => i.id);
    const targetIds = groupItemIds.length > 0 ? groupItemIds : [itemId];
    const nextByItem = { ...state.translateState.byItem };
    for (const id of targetIds) {
      const cur = getTranslateItemData(state, id);
      nextByItem[id] = {
        ...cur,
        entities: applyToList(cur.entities, id === itemId ? entity.id : undefined),
      };
    }
    setState({
      translateState: {
        ...state.translateState,
        byItem: nextByItem,
      },
    });
    return;
  }

  patchTranslateItem(itemId, (data) => ({
    ...data,
    entities: applyToList(data.entities, entity.id),
  }));
}

export function importEntitiesToItem(itemId, importedList) {
  if (!Array.isArray(importedList) || importedList.length === 0) return 0;
  let added = 0;
  const validCatIds = new Set(state.translateState.tagCategories.map((c) => c.id));
  const fallbackCat = state.translateState.tagCategories[0]?.id || "char";

  patchTranslateItem(itemId, (data) => {
    const list = [...(data.entities || [])];
    for (const raw of importedList) {
      const source = String(raw?.source || "").trim();
      const target = String(raw?.target || "").trim();
      if (!source || !target) continue;
      const idx = list.findIndex((e) => e.source.toLowerCase() === source.toLowerCase());
      const entry = {
        id: idx >= 0 ? list[idx].id : `ent_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        source,
        target,
        categoryId: validCatIds.has(raw.categoryId) ? raw.categoryId : fallbackCat,
        note: String(raw?.note || "").trim(),
        aliases: String(raw?.aliases || "").trim(),
        caseSensitive: Boolean(raw?.caseSensitive),
        scope: raw?.scope === "group" ? "group" : "chapter",
      };
      if (idx >= 0) {
        list[idx] = entry;
      } else {
        list.push(entry);
      }
      added += 1;
    }
    return { ...data, entities: list };
  });
  return added;
}

export function deleteEntityTag(itemId, entityId) {
  const cur = getTranslateItemData(state, itemId);
  const ent = (cur.entities || []).find((e) => e.id === entityId);
  if (!ent) return null;
  const meta = findTranslateItemMeta(itemId);
  const categorySnapshot =
    (state.translateState.tagCategories || []).find((c) => c.id === ent.categoryId) || null;
  const trashEntry = {
    ...createTrashMeta(),
    kind: "entity",
    mode: "translate",
    itemId,
    itemCode: meta.itemCode,
    itemTitle: meta.itemTitle,
    groupName: meta.groupName,
    categorySnapshot: categorySnapshot ? structuredClone(categorySnapshot) : null,
    payload: structuredClone(ent),
  };
  setState({
    trash: [trashEntry, ...purgeExpiredList(state.trash)],
    translateState: {
      ...state.translateState,
      byItem: {
        ...state.translateState.byItem,
        [itemId]: {
          ...cur,
          entities: (cur.entities || []).filter((e) => e.id !== entityId),
        },
      },
    },
  });
  return trashEntry.trashId;
}

export function globalRenameEntity(sourceWord, newTarget) {
  const target = (newTarget || "").trim();
  const srcLower = (sourceWord || "").trim().toLowerCase();
  if (!srcLower || !target) return 0;

  const group = getActiveGroup(state);
  const groupItemIds = new Set((group?.items || []).map((i) => i.id));
  const nextByItem = { ...state.translateState.byItem };
  let updatedCount = 0;

  for (const id of groupItemIds) {
    const entry = nextByItem[id];
    if (!entry?.entities) continue;
    let changed = false;
    const nextEntities = entry.entities.map((e) => {
      if (e.source.toLowerCase() === srcLower && e.target !== target) {
        changed = true;
        updatedCount += 1;
        return { ...e, target };
      }
      return e;
    });
    if (changed) {
      nextByItem[id] = { ...entry, entities: nextEntities };
    }
  }

  if (updatedCount > 0) {
    setState({
      translateState: {
        ...state.translateState,
        byItem: nextByItem,
      },
    });
  }
  return updatedCount;
}

export function addDialogueCard(itemId, initial = {}) {
  patchTranslateItem(itemId, (data) => {
    const list = data.dialogues || [];
    list.push({
      id: `dlg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      quote: (initial.quote || "พิมพ์ประโยคบทพูดที่นี่...").trim(),
      speaker: (initial.speaker || "Arthur").trim(),
      listener: (initial.listener || "Elina").trim(),
      relation: initial.relation || "เพื่อน → เพื่อน",
      selfPronoun: (initial.selfPronoun || "ผม").trim(),
      addressTerm: (initial.addressTerm || "เธอ").trim(),
      particle: (initial.particle || "ไม่ใส่").trim(),
    });
    return { ...data, dialogues: list };
  });
}

export function updateDialogueCard(itemId, cardId, patch) {
  patchTranslateItem(itemId, (data) => ({
    ...data,
    dialogues: (data.dialogues || []).map((d) => (d.id === cardId ? { ...d, ...patch } : d)),
  }));
}

export function deleteDialogueCard(itemId, cardId) {
  const cur = getTranslateItemData(state, itemId);
  const card = (cur.dialogues || []).find((d) => d.id === cardId);
  if (!card) return null;
  const meta = findTranslateItemMeta(itemId);
  const trashEntry = {
    ...createTrashMeta(),
    kind: "dialogue",
    mode: "translate",
    itemId,
    itemCode: meta.itemCode,
    itemTitle: meta.itemTitle,
    groupName: meta.groupName,
    payload: structuredClone(card),
  };
  setState({
    trash: [trashEntry, ...purgeExpiredList(state.trash)],
    translateState: {
      ...state.translateState,
      byItem: {
        ...state.translateState.byItem,
        [itemId]: {
          ...cur,
          dialogues: (cur.dialogues || []).filter((d) => d.id !== cardId),
        },
      },
    },
  });
  return trashEntry.trashId;
}

/* ===== Gemini API & Demo Fallbacks ===== */
function buildApiHeaders(apiKeyOverride) {
  const headers = { "Content-Type": "application/json" };
  const key = (apiKeyOverride ?? state.gemini?.apiKey ?? "").trim();
  if (key) headers["X-Gemini-Api-Key"] = key;
  return headers;
}

async function readApiError(res) {
  try {
    const body = await res.json();
    return body.detail || body.message || `HTTP ${res.status}`;
  } catch {
    return `HTTP ${res.status}`;
  }
}

export function runMockTranslate(itemId) {
  const data = getTranslateItemData(state, itemId);
  const srcParas = splitParagraphs(data.sourceText);
  if (srcParas.length === 0) return "";
  const matcher = buildEntityMatcher(data.entities);
  const translatedParas = srcParas.map((p, idx) => {
    const out = replaceEntitiesSinglePass(p, matcher);
    return `[แปลจำลอง ¶${idx + 1} · Demo Mode] ${out}`;
  });

  const aiRawText = translatedParas.join("\n\n");
  const prevFinal = data.finalText || "";
  const nextHistory =
    prevFinal && prevFinal !== aiRawText ? [...(data.history || []).slice(-19), prevFinal] : data.history || [];
  const report = `🧪 แปลจำลองเสร็จ ${srcParas.length} ย่อหน้า (Demo Mode) · ใส่ Gemini API Key เพื่อแปลจริงด้วย AI · Regex Guard ล็อกชื่อเฉพาะ ${(data.entities || []).length} คำ`;

  patchTranslateItem(itemId, (d) => ({
    ...d,
    aiRawText,
    finalText: aiRawText,
    regexReport: report,
    history: nextHistory,
    redoStack: [],
  }));
  return report;
}

export async function testGeminiConnection(apiKey, model) {
  const res = await fetch("/api/translate/test-key", {
    method: "POST",
    headers: buildApiHeaders(apiKey),
    body: JSON.stringify({ model }),
  });
  if (!res.ok) {
    throw new Error(await readApiError(res));
  }
  return res.json();
}

export async function runAutoScan(itemId) {
  const data = getTranslateItemData(state, itemId);
  if (!splitParagraphs(data.sourceText).length) {
    return { ok: false, message: "⚠️ กรุณาวางข้อความต้นฉบับก่อนสแกนครับ" };
  }

  if (!isGeminiReady(state)) {
    const entCount = data.entities?.length || 0;
    const dlgCount = data.dialogues?.length || 0;
    const log = `🧪 [Demo Scan] ตรวจพบ Tag คำเฉพาะ ${entCount} คำ และคู่สนทนา ${dlgCount} บทพูดในตอนนี้ (ใส่ Gemini API Key เพื่อสแกนคำใหม่ด้วย AI จริง)`;
    setState({
      translateState: {
        ...state.translateState,
        autoCheckLog: log,
        activeStep: 2,
      },
    });
    return { ok: true, demo: true, message: log };
  }

  const meta = findTranslateItemMeta(itemId);
  setState({ aiBusy: true }, { persist: false });
  try {
    const res = await fetch("/api/translate/scan", {
      method: "POST",
      headers: buildApiHeaders(),
      body: JSON.stringify({
        sourceText: data.sourceText,
        language: meta.groupTag || "AUTO",
        existingEntities: data.entities || [],
        model: state.gemini.model,
      }),
    });
    if (!res.ok) throw new Error(await readApiError(res));
    const result = await res.json();

    const existingSources = new Set((data.entities || []).map((e) => e.source.toLowerCase()));
    const newEntities = (result.entities || [])
      .filter((e) => e.source && !existingSources.has(e.source.toLowerCase()))
      .map((e) => ({
        id: `ent_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        source: e.source,
        target: e.target,
        categoryId: e.categoryId || "char",
        note: e.note || "",
        aliases: "",
        caseSensitive: false,
        scope: "chapter",
      }));

    const existingQuotes = new Set((data.dialogues || []).map((d) => d.quote.toLowerCase()));
    const newDialogues = (result.dialogues || [])
      .filter((d) => d.quote && !existingQuotes.has(d.quote.toLowerCase()))
      .map((d) => ({
        id: `dlg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        quote: d.quote,
        speaker: d.speaker || "?",
        listener: d.listener || "?",
        relation: d.relation || "เท่าเทียม / เพื่อน",
        selfPronoun: d.selfPronoun || "ฉัน",
        addressTerm: d.addressTerm || "นาย / เธอ",
        particle: d.particle || "ไม่ใส่",
      }));

    const log = `✅ [${result.model}] ${result.summary || `เพิ่มคำเฉพาะ ${newEntities.length} คำ และบทพูด ${newDialogues.length} ประโยค`}`;
    patchTranslateItem(itemId, (d) => ({
      ...d,
      entities: [...(d.entities || []), ...newEntities],
      dialogues: [...(d.dialogues || []), ...newDialogues],
    }));
    setState({
      aiBusy: false,
      translateState: {
        ...state.translateState,
        autoCheckLog: log,
        activeStep: 2,
      },
    });
    return { ok: true, demo: false, message: log };
  } catch (err) {
    setState({ aiBusy: false }, { persist: false });
    return { ok: false, message: `❌ สแกนด้วย Gemini ไม่สำเร็จ: ${err.message}` };
  }
}

export async function runTranslate(itemId) {
  const data = getTranslateItemData(state, itemId);
  if (!splitParagraphs(data.sourceText).length) {
    return { ok: false, message: "⚠️ กรุณาวางข้อความต้นฉบับก่อนกดแปลครับ" };
  }

  if (!isGeminiReady(state)) {
    const report = runMockTranslate(itemId);
    return { ok: true, demo: true, message: report };
  }

  const meta = findTranslateItemMeta(itemId);
  setState({ aiBusy: true }, { persist: false });
  try {
    const res = await fetch("/api/translate/run", {
      method: "POST",
      headers: buildApiHeaders(),
      body: JSON.stringify({
        sourceText: data.sourceText,
        language: meta.groupTag || "AUTO",
        entities: data.entities || [],
        dialogues: data.dialogues || [],
        model: state.gemini.model,
      }),
    });
    if (!res.ok) throw new Error(await readApiError(res));
    const result = await res.json();
    const prevFinal = data.finalText || "";
    const aiRawText = result.aiRawText || "";
    const nextHistory =
      prevFinal && prevFinal !== aiRawText ? [...(data.history || []).slice(-19), prevFinal] : data.history || [];

    patchTranslateItem(itemId, (d) => ({
      ...d,
      aiRawText,
      finalText: aiRawText,
      regexReport: result.regexReport || "",
      history: nextHistory,
      redoStack: [],
    }));
    updateItemStatusMeta(itemId, "done", "แปลแล้ว");
    setState({ aiBusy: false }, { persist: false });
    return { ok: true, demo: false, message: result.regexReport || "✅ แปลเสร็จเรียบร้อยแล้ว" };
  } catch (err) {
    setState({ aiBusy: false }, { persist: false });
    return { ok: false, message: `❌ แปลด้วย Gemini ไม่สำเร็จ: ${err.message}` };
  }
}

export async function runPolishParagraph(itemId, paraIdx, { tightness, mood, customInstruction }) {
  const data = getTranslateItemData(state, itemId);
  const paras = splitParagraphs(data.finalText || data.aiRawText);
  const srcParas = splitParagraphs(data.sourceText);
  const idx = Math.min(paraIdx || 0, Math.max(paras.length - 1, 0));
  const before = paras[idx] || "";
  if (!before) {
    return { ok: false, message: "⚠️ ยังไม่มีข้อความในย่อหน้านี้ให้ปรับครับ" };
  }

  const label = (customInstruction || "").trim() || `กระชับ ${tightness}% · อารมณ์ ${mood}%`;
  if (!isGeminiReady(state)) {
    return {
      ok: true,
      demo: true,
      pending: {
        paraIdx: idx,
        before,
        after: `${before} [🧪 ปรับจูนจำลอง: ${label}]`,
        promptLabel: `${label} · Demo Mode`,
      },
    };
  }

  setState({ aiBusy: true }, { persist: false });
  try {
    const res = await fetch("/api/translate/polish", {
      method: "POST",
      headers: buildApiHeaders(),
      body: JSON.stringify({
        beforeText: before,
        sourcePara: srcParas[idx] || "",
        tightness,
        mood,
        customInstruction: customInstruction || "",
        entities: data.entities || [],
        model: state.gemini.model,
      }),
    });
    if (!res.ok) throw new Error(await readApiError(res));
    const result = await res.json();
    setState({ aiBusy: false }, { persist: false });
    return {
      ok: true,
      demo: false,
      pending: {
        paraIdx: idx,
        before: result.before || before,
        after: result.after || before,
        promptLabel: `${label} · ${result.model}`,
      },
    };
  } catch (err) {
    setState({ aiBusy: false }, { persist: false });
    return { ok: false, message: `❌ ปรับจูนด้วย Gemini ไม่สำเร็จ: ${err.message}` };
  }
}

export async function syncBackendHealth() {
  try {
    const res = await fetch("/api/health", { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = await res.json();
    setState(
      {
        backendOnline: true,
        gemini: {
          serverConfigured: Boolean(data.gemini_configured),
          model: state.gemini.model || data.default_model || "gemini-2.5-flash",
        },
      },
      { persist: false }
    );
  } catch {
    setState({ backendOnline: false }, { persist: false });
  }
}
