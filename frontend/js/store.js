import { buildEntityMatcher, replaceEntitiesSinglePass, resolveTraitFormula, computeTraitDelta, parseTraitTokens, formatTraitTokens } from "./utils.js?v=27";
import { buildLongDemoChapter } from "./demo_long.js?v=27";
import {
  isIndexedDBAvailable,
  loadStateFromDB,
  saveDeltaToDB,
  replaceAllInDB,
  estimateStorageUsage,
} from "./storage_db.js?v=27";

export { estimateStorageUsage };

const STORAGE_KEY = "ai_novel_translator_state_v1";
const GEMINI_KEY_MIRROR = "ai_novel_translator_gemini_v1";
const TRASH_RETENTION_MS = 60 * 24 * 60 * 60 * 1000; // 60 days (~2 months)
const TRAIT_CATALOG_VERSION = 4;
const STEP_PIPELINE_VERSION = 2;
const MAX_TAG_COMMITS_PER_GROUP = 200;
export const BACKUP_SCHEMA_VERSION = 2;

export const DEFAULT_RELATION_PRESETS = [
  { id: "rel_sister_bro", label: "น้อง → พี่ชาย", self: "", addr: "พี่ชาย", particle: "", gender: "ไม่ระบุ", style: "", isCustom: false },
  { id: "rel_bro_sis", label: "พี่ → น้อง", self: "พี่", addr: "ชื่อ", particle: "", gender: "ไม่ระบุ", style: "", isCustom: false },
  { id: "rel_friend", label: "เพื่อน → เพื่อน", self: "", addr: "", particle: "", gender: "ไม่ระบุ", style: "", isCustom: false },
  { id: "rel_junior_senior", label: "รุ่นน้อง → รุ่นพี่", self: "", addr: "พี่", particle: "", gender: "ไม่ระบุ", style: "+สุภาพ", isCustom: false },
  { id: "rel_sub_boss", label: "ลูกน้อง → เจ้านาย", self: "", addr: "ท่าน / หัวหน้า", particle: "", gender: "ไม่ระบุ", style: "+สุภาพ +ทางการ", isCustom: false },
  { id: "rel_lover", label: "คู่รัก", self: "", addr: "เธอ / ที่รัก", particle: "", gender: "ไม่ระบุ", style: "+อ่อนโยน", isCustom: false },
  { id: "rel_enemy", label: "ศัตรู / กดดัน", self: "", addr: "", particle: "ไม่ใส่", gender: "ไม่ระบุ", style: "+ระวังตัว -อ่อนโยน", isCustom: false },
];

export const DEFAULT_SPEECH_STYLE_PRESETS = [
  { id: "sty_calm", label: "สุขุม", desc: "พูดใจเย็น หนักแน่น ไม่ตื่นตระหนก", isCustom: false },
  { id: "sty_warm", label: "อบอุ่น", desc: "น้ำเสียงนุ่มนวล เอาใจใส่ ให้ความรู้สึกปลอดภัย", isCustom: false },
  { id: "sty_dependable", label: "พึ่งพาได้", desc: "พูดมั่นคง ชัดเจน ปกป้องและนำทางอีกฝ่าย", isCustom: false },
  { id: "sty_affectionate", label: "ขี้อ้อน", desc: "น้ำเสียงออดอ้อน น่ารัก เป็นกันเอง (มักใช้สรรพนามอ่อนหวาน เช่น หนู / เค้า และหางเสียงนุ่ม)", isCustom: false },
  { id: "sty_gentle", label: "อ่อนโยน", desc: "ใช้คำพูดละมุนละไม ทะนุถนอมความรู้สึก", isCustom: false },
  { id: "sty_shy", label: "ขี้อาย", desc: "พูดลังเล เกรงใจ มักเว้นจังหวะคำพูด", isCustom: false },
  { id: "sty_softhearted", label: "ใจอ่อน", desc: "เห็นใจผู้อื่นง่าย ไม่กล้าปฏิเสธหรือตัดรอนแรงๆ", isCustom: false },
  { id: "sty_decisive", label: "เด็ดเดี่ยว", desc: "ตัดสินใจขาด คำพูดมั่นคง ไม่อ้อมค้อม", isCustom: false },
  { id: "sty_playful", label: "ขี้เล่น", desc: "แซวเก่ง หยอกล้อ น้ำเสียงมีชีวิตชีวา", isCustom: false },
  { id: "sty_cheerful", label: "ร่าเริง", desc: "สดใส กระตือรือร้น มีพลังในน้ำเสียง", isCustom: false },
  { id: "sty_polite", label: "สุภาพ", desc: "ใช้ถ้อยคำให้เกียรติ นอบน้อม มักเรียกอีกฝ่ายสุภาพ (เช่น คุณ/ท่าน) และใช้หางเสียงเหมาะสมตามเพศ", isCustom: false },
  { id: "sty_formal", label: "ทางการ", desc: "ภาษาเป็นระเบียบ รักษาระยะห่าง มักใช้สรรพนามทางการ (เช่น ผม/ดิฉัน/ท่าน)", isCustom: false },
  { id: "sty_cold", label: "เย็นชา", desc: "พูดสั้น คม เว้นระยะห่าง ไม่แสดงอารมณ์", isCustom: false },
  { id: "sty_guarded", label: "ระวังตัว", desc: "ตั้งการ์ด พูดรัดกุม ไม่เปิดเผยความรู้สึกง่ายๆ", isCustom: false },
  { id: "sty_intimidating", label: "กดดัน", desc: "วางมาดเหนือกว่า น้ำเสียงข่มขวัญหรือคุกคาม", isCustom: false },
  { id: "sty_blunt", label: "พูดหยาบ", desc: "ใช้คำห้วน สบถ หรือสรรพนามกันเอง/แข็งกร้าว (เช่น แก/ข้า/กู-มึง ตามบริบท) ไม่ใส่หางเสียงสุภาพ", isCustom: false },
];

const DEMO_GROUP_IDS = ["grp_en_demo", "grp_jp_ln", "grp_solo"];

export const DEFAULT_PREFERENCES = {
  fontSize: "md", // "sm" | "md" | "lg" | "xl"
  lineSpacing: "relaxed", // "normal" | "relaxed" | "airy"
  novelFont: "sans", // "sans" | "serif"
  globalStyleRule: "",
  translateBatchSize: 10, // 5 | 10 | 15
  batchDelayMs: 0, // 0 | 1200 | 2500
  defaultExportPreset: "web_novel", // "web_novel" | "book" | "original"
  exportSplitDialogue: true,
  exportSplitAfterDialogue: false,
  exportSkipShortQuotes: true,
  warnSkipUnfinished: true,
};

const DEFAULT_STATE = {
  activeView: "translate",
  showBookshelf: true,
  themePreset: "editorial", // "editorial" | "antigravity" | "notion" | "diff"
  uiLanguage: "th", // "th" | "en"
  preferences: structuredClone(DEFAULT_PREFERENCES),
  sidebarPinned: false,
  sidebarWidth: 264,
  sidebarSearch: "",
  trash: [],
  gemini: {
    apiKey: "",
    model: "gemini-2.5-flash", // "gemini-2.5-flash" | "gemini-2.5-pro"
    polishModel: "gemini-2.5-flash", // "gemini-2.5-flash" | "gemini-2.5-pro"
    serverConfigured: false,
    status: "demo", // "online" | "demo"
  },
  aiBusy: false,
  translateJob: null,
  scanJob: null,
  scanningPara: null,
  retranslatingPara: null,
  batchParaJob: null,
  backendOnline: false,
  storageBackend: "localStorage", // "indexeddb" | "localStorage"
  saveStatus: "saved", // "saving" | "saved" | "error"
  storageWarning: "",
  translateState: {
    stepPipelineVersion: STEP_PIPELINE_VERSION,
    longDemoSeeded: true,
    activeStep: 1,
    stepByItem: {},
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
    traitCatalogVersion: TRAIT_CATALOG_VERSION,
    relationTimelinesByGroup: {},
    tagCommitsByGroup: {
      grp_en_demo: [
        {
          id: "tc_seed_elina_ms",
          groupId: "grp_en_demo",
          action: "milestone",
          timestamp: Date.now() - 1000 * 60 * 12,
          source: "Elina",
          target: "เอลิน่า",
          categoryId: "char",
          scope: "group",
          summary: "บันทึกจุดเปลี่ยนตั้งแต่ ch_long (พัฒนา)",
          diffs: [{ field: "จุดเปลี่ยน", text: "+เด็ดเดี่ยว -ขี้อาย · +อ่านแผนที่นำทางเอง" }],
          traitDelta: "+เด็ดเดี่ยว -ขี้อาย",
          skillDelta: "+อ่านแผนที่นำทางเอง",
          refItemId: "ch_long",
          refParaIdx: 0,
          refQuote: "เดินทางไกลผ่านป่าสนกระซิบจนถึงผาชมดาวด้วยตัวเอง",
          beforeSnapshot: {
            source: "Elina",
            target: "เอลิน่า",
            categoryId: "char",
            scope: "group",
            note: "น้องสาวอาร์เธอร์ ร่าเริงและไว้ใจพี่ชาย",
            aliases: "",
            caseSensitive: false,
            gender: "หญิง",
            defaultSelfPronoun: "หนู",
            defaultParticle: "คะ / ค่ะ",
            defaultStyle: "+ขี้อาย +ใจอ่อน +อ่อนโยน -พูดหยาบ",
            preferences: "+อบอุ่น +พึ่งพาได้ -กดดัน",
            milestones: [],
          },
          afterSnapshot: null,
        },
        {
          id: "tc_seed_arthur",
          groupId: "grp_en_demo",
          action: "create",
          timestamp: Date.now() - 1000 * 60 * 40,
          source: "Arthur",
          target: "อาร์เธอร์",
          categoryId: "char",
          scope: "group",
          summary: "สร้าง Tag ตัวละครเริ่มต้น (ใช้ทั้งเรื่อง)",
          diffs: [
            { field: "คำแปล", text: "Arthur → อาร์เธอร์" },
            { field: "ขอบเขต", text: "🌐 ทั้งกลุ่ม" },
          ],
          traitDelta: "+สุขุม +อบอุ่น +พึ่งพาได้ -พูดหยาบ",
          skillDelta: "",
          refItemId: "ch_001",
          refParaIdx: 0,
          refQuote: "Arthur",
          beforeSnapshot: null,
          afterSnapshot: null,
        },
        {
          id: "tc_seed_eldora",
          groupId: "grp_en_demo",
          action: "create",
          timestamp: Date.now() - 1000 * 60 * 45,
          source: "Eldora",
          target: "เอลโดร่า",
          categoryId: "place",
          scope: "group",
          summary: "สร้าง Tag สถานที่เริ่มต้น (ใช้ทั้งเรื่อง)",
          diffs: [
            { field: "คำแปล", text: "Eldora → เอลโดร่า" },
            { field: "บริบท", text: "เมืองหลวงท่าเรือ ขุนนางเยอะ ใช้ภาษาบรรยายสุภาพหรูหรา" },
          ],
          traitDelta: "",
          skillDelta: "",
          refItemId: "ch_001",
          refParaIdx: 0,
          refQuote: "Eldora",
          beforeSnapshot: null,
          afterSnapshot: null,
        },
      ],
    },
    relationPresets: structuredClone(DEFAULT_RELATION_PRESETS),
    speechStylePresets: structuredClone(DEFAULT_SPEECH_STYLE_PRESETS),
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
          { id: "e_1", source: "Eldora", target: "เอลโดร่า", categoryId: "place", note: "เมืองหลวงท่าเรือ ขุนนางเยอะ ใช้ภาษาบรรยายสุภาพหรูหรา", scope: "group" },
          { id: "e_2", source: "Arthur", target: "อาร์เธอร์", categoryId: "char", gender: "ชาย", defaultSelfPronoun: "ผม", defaultParticle: "ไม่ใส่", defaultStyle: "+สุขุม +อบอุ่น +พึ่งพาได้ -พูดหยาบ", preferences: "+สุภาพ +อ่อนโยน -กดดัน", note: "พี่ชายเอลิน่า ดูแลน้องอย่างใจเย็น", scope: "group", milestones: [] },
          {
            id: "e_3",
            source: "Elina",
            target: "เอลิน่า",
            categoryId: "char",
            gender: "หญิง",
            defaultSelfPronoun: "หนู",
            defaultParticle: "คะ / ค่ะ",
            defaultStyle: "+ขี้อาย +ใจอ่อน +อ่อนโยน -พูดหยาบ",
            preferences: "+อบอุ่น +พึ่งพาได้ -กดดัน",
            note: "น้องสาวอาร์เธอร์ ร่าเริงและไว้ใจพี่ชาย",
            scope: "group",
            milestones: [
              {
                id: "ms_demo_elina_1",
                fromItemId: "ch_long",
                direction: "growth",
                domain: "both",
                traitDelta: "+เด็ดเดี่ยว -ขี้อาย",
                skillDelta: "+อ่านแผนที่นำทางเอง",
                trigger: "เดินทางไกลผ่านป่าสนกระซิบจนถึงผาชมดาวด้วยตัวเอง",
              },
            ],
          },
          { id: "e_4", source: "Whispering Pinewood", target: "ป่าสนกระซิบ", categoryId: "place", note: "ป่านอกประตูเหนือ บรรยากาศลึกลับเงียบสงัด", scope: "group" },
          { id: "e_5", source: "Wooden Staff", target: "คทาไม้เก่า", categoryId: "skill", note: "อาวุธเริ่มต้น", scope: "group" },
          { id: "e_6", source: "Brass Compass", target: "เข็มทิศทองเหลือง", categoryId: "skill", note: "ของดูต่างหน้าปู่", scope: "group" },
        ],
        dialogues: [
          {
            id: "d_1",
            quote: "Hey bro, are you sure the map leads past the Whispering Pinewood?",
            speaker: "Elina",
            listener: "Arthur",
            gender: "หญิง",
            relation: "น้อง → พี่ชาย",
            speechStyle: "+ขี้อ้อน +อ่อนโยน -ทางการ",
            selfPronoun: "หนู",
            addressTerm: "พี่ชาย",
            particle: "คะ / ค่ะ",
          },
          {
            id: "d_2",
            quote: "Only one way to find out. Stay close, and we'll be back before sundown.",
            speaker: "Arthur",
            listener: "Elina",
            gender: "ชาย",
            relation: "พี่ → น้อง",
            speechStyle: "+อบอุ่น +พึ่งพาได้",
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
          { id: "ej_1", source: "ミナ", target: "มินะ", categoryId: "char", gender: "หญิง", defaultSelfPronoun: "หนู", defaultParticle: "คะ / ค่ะ", defaultStyle: "+ขี้อาย +สุภาพ -พูดหยาบ", preferences: "+อบอุ่น +อ่อนโยน -เย็นชา", note: "รุ่นน้องที่แอบปลื้มอากิระ", scope: "group", milestones: [] },
          { id: "ej_2", source: "アキラ先輩", target: "พี่อากิระ", categoryId: "char", gender: "ชาย", defaultSelfPronoun: "พี่", defaultParticle: "ไม่ใส่", defaultStyle: "+สุขุม +อบอุ่น +พึ่งพาได้", preferences: "+สุภาพ +ร่าเริง -กดดัน", note: "รุ่นพี่ -senpai → พี่", scope: "group", milestones: [] },
          { id: "ej_3", source: "ドキドキ", target: "ตึกตัก", categoryId: "sfx", note: "เสียงหัวใจเต้นรัว", scope: "group" },
          { id: "ej_4", source: "ギュッと", target: "แน่น", categoryId: "sfx", note: "กิริยาบีบ/กุมมือแน่น", scope: "group" },
        ],
        dialogues: [
          {
            id: "dj_1",
            quote: "アキラ先輩、今日こそ言いたいことがあるんです……",
            speaker: "ミナ",
            listener: "アキラ",
            gender: "หญิง",
            relation: "รุ่นน้อง → รุ่นพี่",
            speechStyle: "+สุภาพ +ขี้อ้อน -พูดหยาบ",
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

function ensureLongDemoData(mergedModes, validTrash, byItem, alreadySeeded = false) {
  const isReferenced = () =>
    (mergedModes.translate?.groups || []).some((g) => (g.items || []).some((i) => i.id === "ch_long")) ||
    (validTrash || []).some(
      (t) =>
        (t.kind === "item" && t.payload?.id === "ch_long") ||
        (t.kind === "group" && (t.payload?.items || []).some((i) => i.id === "ch_long"))
    );

  if (!isReferenced() && !alreadySeeded) {
    const demoGroup = (mergedModes.translate?.groups || []).find((g) => g.id === "grp_en_demo");
    if (demoGroup) {
      demoGroup.items = [
        ...(demoGroup.items || []),
        { id: "ch_long", code: "ch_long", title: "บททดสอบยาวพิเศษ (~8,000 คำ)", status: "done", meta: "8,000 คำ" },
      ];
    }
  }

  if (isReferenced() && !byItem.ch_long) {
    byItem.ch_long = buildLongDemoChapter();
  }
}

function findItemObject(s, itemId) {
  if (!itemId) return null;
  for (const group of s?.modes?.translate?.groups || []) {
    const item = (group.items || []).find((i) => i.id === itemId);
    if (item) return { group, item };
  }
  return null;
}

function migrateLegacyStep(n) {
  const num = Number(n);
  if (!Number.isInteger(num) || num < 1) return 1;
  if (num >= 5) return 4;
  if (num === 4) return 3;
  return num;
}

function resolveStepForItem(s, itemId) {
  if (!itemId) return 1;
  const saved = Number(s?.translateState?.stepByItem?.[itemId]);
  if (Number.isInteger(saved) && saved >= 1 && saved <= 4) return saved;
  const found = findItemObject(s, itemId);
  if (found?.item?.status === "done") return 4;
  const data = s?.translateState?.byItem?.[itemId];
  if ((data?.finalText || data?.aiRawText || "").trim()) return 3;
  if ((data?.sourceText || "").trim()) return 2;
  return 1;
}

function layerPatchForStep(step) {
  if (step === 2) return { leftLayer: "source", rightLayer: "tagged", singleLayer: "tagged", prevSingleLayer: "source" };
  if (step === 3) return { leftLayer: "tagged", rightLayer: "final", singleLayer: "final", prevSingleLayer: "tagged" };
  return {};
}

function readGeminiMirror() {
  try {
    const raw = localStorage.getItem(GEMINI_KEY_MIRROR);
    if (!raw) return null;
    const obj = JSON.parse(raw);
    return obj && typeof obj === "object" ? obj : null;
  } catch {
    return null;
  }
}

function writeGeminiMirror(gemini) {
  try {
    localStorage.setItem(
      GEMINI_KEY_MIRROR,
      JSON.stringify({
        apiKey: gemini?.apiKey || "",
        model: gemini?.model || "gemini-2.5-flash",
        polishModel: gemini?.polishModel || gemini?.model || "gemini-2.5-flash",
      })
    );
  } catch {
    // ignore storage errors
  }
}

function normalizePreferences(raw) {
  const p = raw && typeof raw === "object" ? raw : {};
  const validFontSize = ["sm", "md", "lg", "xl"].includes(p.fontSize) ? p.fontSize : DEFAULT_PREFERENCES.fontSize;
  const validSpacing = ["normal", "relaxed", "airy"].includes(p.lineSpacing) ? p.lineSpacing : DEFAULT_PREFERENCES.lineSpacing;
  const validNovelFont = ["sans", "serif"].includes(p.novelFont) ? p.novelFont : DEFAULT_PREFERENCES.novelFont;
  const validBatch = [5, 10, 15].includes(Number(p.translateBatchSize)) ? Number(p.translateBatchSize) : DEFAULT_PREFERENCES.translateBatchSize;
  const validDelay = [0, 1200, 2500].includes(Number(p.batchDelayMs)) ? Number(p.batchDelayMs) : DEFAULT_PREFERENCES.batchDelayMs;
  const validExport = ["web_novel", "book", "original"].includes(p.defaultExportPreset)
    ? p.defaultExportPreset
    : DEFAULT_PREFERENCES.defaultExportPreset;
  return {
    fontSize: validFontSize,
    lineSpacing: validSpacing,
    novelFont: validNovelFont,
    globalStyleRule: String(p.globalStyleRule ?? ""),
    translateBatchSize: validBatch,
    batchDelayMs: validDelay,
    defaultExportPreset: validExport,
    exportSplitDialogue: p.exportSplitDialogue !== undefined ? Boolean(p.exportSplitDialogue) : DEFAULT_PREFERENCES.exportSplitDialogue,
    exportSplitAfterDialogue: p.exportSplitAfterDialogue !== undefined ? Boolean(p.exportSplitAfterDialogue) : DEFAULT_PREFERENCES.exportSplitAfterDialogue,
    exportSkipShortQuotes: p.exportSkipShortQuotes !== undefined ? Boolean(p.exportSkipShortQuotes) : DEFAULT_PREFERENCES.exportSkipShortQuotes,
    warnSkipUnfinished: p.warnSkipUnfinished !== undefined ? Boolean(p.warnSkipUnfinished) : DEFAULT_PREFERENCES.warnSkipUnfinished,
  };
}

function stripSyntheticDemoMarkers(text) {
  if (!text) return "";
  return String(text)
    .replace(/^\[(?:แปลจำลอง|แปลใหม่)\s+¶\d+\s*·\s*Demo Mode\]\s*/gm, "")
    .replace(/\s*\[🧪\s*ปรับจูนจำลอง:[^\]]*\]/g, "");
}

function hydrateStateFromRaw(parsed, { preserveGemini = null, preserveBackend = false, storageBackend = "localStorage" } = {}) {
  const base = structuredClone(DEFAULT_STATE);
  if (!parsed || typeof parsed !== "object") {
    base.translateState.byItem.ch_long = buildLongDemoChapter();
    base.translateState.activeStep = resolveStepForItem(base, base.modes.translate.activeItemId);
    base.storageBackend = storageBackend;
    if (preserveGemini) base.gemini = { ...base.gemini, ...preserveGemini };
    if (preserveBackend) base.backendOnline = state?.backendOnline || false;
    return base;
  }

  const validTrash = purgeExpiredList(parsed.trash);
  const mergedModes = {
    translate: { ...base.modes.translate, ...(parsed.modes?.translate || {}) },
  };
  const rawTranslateByItem = {
    ...base.translateState.byItem,
    ...(parsed.translateState?.byItem || {}),
  };
  ensureLongDemoData(mergedModes, validTrash, rawTranslateByItem, Boolean(parsed.translateState?.longDemoSeeded));
  const validTranslateIds = collectReferencedIds(mergedModes, validTrash);
  const mergedTranslateByItem = pruneOrphanDict(rawTranslateByItem, validTranslateIds);
  for (const entry of Object.values(mergedTranslateByItem)) {
    if (!entry || typeof entry !== "object") continue;
    if (typeof entry.aiRawText === "string") {
      entry.aiRawText = stripSyntheticDemoMarkers(entry.aiRawText);
    }
    if (typeof entry.finalText === "string") {
      entry.finalText = stripSyntheticDemoMarkers(entry.finalText);
    }
  }
  const mergedStepByItem = pruneOrphanDict(parsed.translateState?.stepByItem || {}, validTranslateIds);

  const mirror = readGeminiMirror();
  const baseGemini = preserveGemini
    ? { ...base.gemini, ...preserveGemini }
    : {
        ...base.gemini,
        ...(mirror || {}),
        ...(parsed.gemini || {}),
        apiKey: parsed.gemini?.apiKey || mirror?.apiKey || "",
        serverConfigured: false,
        status: "demo",
      };

  const prevTraitVersion = Number(parsed.translateState?.traitCatalogVersion || 1);
  const savedStyles = Array.isArray(parsed.translateState?.speechStylePresets)
    ? parsed.translateState.speechStylePresets
    : [];
  const savedRelations = Array.isArray(parsed.translateState?.relationPresets)
    ? parsed.translateState.relationPresets
    : [];

  let hydratedStyles;
  let hydratedRelations;
  if (prevTraitVersion < TRAIT_CATALOG_VERSION) {
    const customStyles = savedStyles.filter((p) => p && p.isCustom);
    hydratedStyles = [...customStyles, ...structuredClone(DEFAULT_SPEECH_STYLE_PRESETS)];
    const defaultRelMap = new Map(DEFAULT_RELATION_PRESETS.map((p) => [p.id, p]));
    const customRels = savedRelations.filter((p) => p && p.isCustom);
    hydratedRelations = [
      ...customRels,
      ...savedRelations.filter((p) => p && !p.isCustom && !defaultRelMap.has(p.id)),
      ...structuredClone(DEFAULT_RELATION_PRESETS),
    ];
  } else {
    hydratedStyles = savedStyles.length ? savedStyles : structuredClone(DEFAULT_SPEECH_STYLE_PRESETS);
    hydratedRelations = savedRelations.length ? savedRelations : structuredClone(DEFAULT_RELATION_PRESETS);
  }

  // Clean legacy default relation notation & demo entity scope/defaults when migrating < v4
  const hydratedTagCommits =
    parsed.translateState?.tagCommitsByGroup && typeof parsed.translateState.tagCommitsByGroup === "object"
      ? structuredClone(parsed.translateState.tagCommitsByGroup)
      : {};
  if (prevTraitVersion < 4) {
    hydratedRelations = hydratedRelations.map((p) => {
      if (!p || p.isCustom) return p;
      if (p.id === "rel_sister_bro" && p.addr === "bro → พี่ชาย") return { ...p, addr: "พี่ชาย" };
      if (p.id === "rel_junior_senior" && p.addr === "-senpai → พี่") return { ...p, addr: "พี่" };
      return p;
    });
    const demoEntityIds = new Set(["e_1", "e_2", "e_3", "e_4", "e_5", "e_6", "el_1", "el_2", "el_3", "el_4", "el_5", "el_6", "ej_1", "ej_2", "ej_3", "ej_4"]);
    const demoDlgIds = new Set(["d_1", "dl_1", "dl_3"]);
    for (const entry of Object.values(mergedTranslateByItem)) {
      if (!entry || typeof entry !== "object") continue;
      if (Array.isArray(entry.dialogues)) {
        entry.dialogues = entry.dialogues.map((d) => {
          if (d && demoDlgIds.has(d.id) && d.addressTerm === "bro → พี่ชาย") {
            return { ...d, addressTerm: "พี่ชาย" };
          }
          return d;
        });
      }
      if (Array.isArray(entry.entities)) {
        entry.entities = entry.entities.map((e) => {
          if (!e || !demoEntityIds.has(e.id)) return e;
          const next = { ...e, scope: "group" };
          if ((e.id === "e_2" || e.id === "el_2") && (!next.gender || next.gender === "ไม่ระบุ")) {
            next.gender = "ชาย";
          }
          if ((e.id === "e_2" || e.id === "el_2") && !next.defaultStyle) {
            next.defaultStyle = "+สุขุม +อบอุ่น +พึ่งพาได้ -พูดหยาบ";
          }
          if ((e.id === "e_3" || e.id === "el_3") && (!next.gender || next.gender === "ไม่ระบุ")) {
            next.gender = "หญิง";
          }
          if ((e.id === "e_3" || e.id === "el_3") && !next.defaultStyle) {
            next.defaultStyle = "+ขี้อาย +ใจอ่อน +อ่อนโยน -พูดหยาบ";
          }
          return next;
        });
      }
    }
    const hasDemoGroup = (mergedModes.translate?.groups || []).some((g) => g.id === "grp_en_demo");
    if (hasDemoGroup && (!Array.isArray(hydratedTagCommits.grp_en_demo) || hydratedTagCommits.grp_en_demo.length === 0)) {
      hydratedTagCommits.grp_en_demo = structuredClone(base.translateState.tagCommitsByGroup.grp_en_demo || []);
    }
  }

  const prevStepVer = Number(parsed.translateState?.stepPipelineVersion || 1);
  const migratedStepByItem = {};
  for (const [k, v] of Object.entries(mergedStepByItem)) {
    migratedStepByItem[k] = prevStepVer < STEP_PIPELINE_VERSION ? migrateLegacyStep(v) : Math.min(4, Math.max(1, Number(v) || 1));
  }
  const migratedActiveStep =
    parsed.translateState?.activeStep !== undefined
      ? prevStepVer < STEP_PIPELINE_VERSION
        ? migrateLegacyStep(parsed.translateState.activeStep)
        : Math.min(4, Math.max(1, Number(parsed.translateState.activeStep) || 1))
      : base.translateState.activeStep;

  const hydrated = {
    ...base,
    ...parsed,
    activeView: "translate",
    preferences: normalizePreferences(parsed.preferences),
    trash: validTrash,
    gemini: {
      ...baseGemini,
      polishModel: baseGemini.polishModel || baseGemini.model || "gemini-2.5-flash",
    },
    aiBusy: false,
    translateJob: null,
    scanJob: null,
    scanningPara: null,
    retranslatingPara: null,
    batchParaJob: null,
    backendOnline: preserveBackend ? Boolean(state?.backendOnline) : false,
    storageBackend,
    translateState: {
      ...base.translateState,
      ...(parsed.translateState || {}),
      stepPipelineVersion: STEP_PIPELINE_VERSION,
      longDemoSeeded: true,
      activeStep: migratedActiveStep,
      ...(prevStepVer < STEP_PIPELINE_VERSION && migratedActiveStep === 3
        ? {
            rightLayer: parsed.translateState?.rightLayer === "ai_raw" ? "final" : parsed.translateState?.rightLayer || base.translateState.rightLayer,
            singleLayer: parsed.translateState?.singleLayer === "ai_raw" ? "final" : parsed.translateState?.singleLayer || base.translateState.singleLayer,
          }
        : {}),
      traitCatalogVersion: TRAIT_CATALOG_VERSION,
      relationTimelinesByGroup:
        parsed.translateState?.relationTimelinesByGroup &&
        typeof parsed.translateState.relationTimelinesByGroup === "object"
          ? parsed.translateState.relationTimelinesByGroup
          : {},
      tagCommitsByGroup: hydratedTagCommits,
      stepByItem: migratedStepByItem,
      tagCategories:
        Array.isArray(parsed.translateState?.tagCategories) && parsed.translateState.tagCategories.length
          ? parsed.translateState.tagCategories
          : base.translateState.tagCategories,
      relationPresets: hydratedRelations,
      speechStylePresets: hydratedStyles,
      byItem: mergedTranslateByItem,
    },
    modes: mergedModes,
    saveStatus: "saved",
    storageWarning: "",
  };
  const initialItemId = mergedModes.translate.activeItemId;
  if (initialItemId && !mergedStepByItem[initialItemId]) {
    hydrated.translateState.activeStep = resolveStepForItem(hydrated, initialItemId);
  }
  return hydrated;
}

function loadInitialState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return hydrateStateFromRaw(null, { storageBackend: "localStorage" });
    return hydrateStateFromRaw(JSON.parse(raw), { storageBackend: "localStorage" });
  } catch {
    return hydrateStateFromRaw(null, { storageBackend: "localStorage" });
  }
}

function extractPersistParts(s) {
  const rawByItem = s.translateState?.byItem || {};
  const byItem = {};
  for (const [k, ch] of Object.entries(rawByItem)) {
    if (!ch || typeof ch !== "object") continue;
    const hist = Array.isArray(ch.history) ? ch.history : [];
    const needsTrim = hist.length > 5 || (Array.isArray(ch.redoStack) && ch.redoStack.length > 0);
    byItem[k] = needsTrim
      ? { ...ch, history: hist.slice(-5), redoStack: [] }
      : ch;
  }
  const trashList = Array.isArray(s.trash) ? s.trash : [];
  const metaSnapshot = {
    ...s,
    translateState: {
      ...s.translateState,
      byItem: {},
    },
    trash: [],
  };
  delete metaSnapshot.saveStatus;
  delete metaSnapshot.storageWarning;
  delete metaSnapshot.backendOnline;
  delete metaSnapshot.aiBusy;
  delete metaSnapshot.translateJob;
  delete metaSnapshot.scanJob;
  delete metaSnapshot.scanningPara;
  delete metaSnapshot.retranslatingPara;
  delete metaSnapshot.batchParaJob;
  delete metaSnapshot.sidebarSearch;
  delete metaSnapshot.storageBackend;
  return { metaSnapshot, byItem, trashList };
}

let state = loadInitialState();
const listeners = new Set();
let saveTimer = null;
const dirtyChapterIds = new Set();
const deletedChapterIds = new Set();
let trashDirty = false;

function trackPersistenceDiff(prevState, nextState) {
  const prevByItem = prevState?.translateState?.byItem || {};
  const nextByItem = nextState?.translateState?.byItem || {};
  if (prevByItem !== nextByItem) {
    for (const key of Object.keys(nextByItem)) {
      if (prevByItem[key] !== nextByItem[key]) {
        dirtyChapterIds.add(key);
        deletedChapterIds.delete(key);
      }
    }
    for (const key of Object.keys(prevByItem)) {
      if (!(key in nextByItem)) {
        deletedChapterIds.add(key);
        dirtyChapterIds.delete(key);
      }
    }
  }
  if (prevState?.trash !== nextState?.trash) {
    trashDirty = true;
  }
}

export async function initStore() {
  if (!isIndexedDBAvailable()) {
    state = { ...state, storageBackend: "localStorage" };
    notify({ reason: "boot" });
    return { backend: "localStorage" };
  }
  try {
    const dbData = await loadStateFromDB();
    if (dbData) {
      const migrated = hydrateStateFromRaw(dbData, {
        preserveBackend: true,
        storageBackend: "indexeddb",
      });
      // Re-compute online status if mirrored API key was loaded
      const hasKey = Boolean(migrated.gemini.serverConfigured || (migrated.gemini.apiKey || "").trim());
      migrated.gemini.status = migrated.backendOnline && hasKey ? "online" : "demo";
      state = migrated;
      const needsMigrationWrite =
        Number(dbData.translateState?.traitCatalogVersion || 1) < TRAIT_CATALOG_VERSION ||
        Number(dbData.translateState?.stepPipelineVersion || 1) < STEP_PIPELINE_VERSION ||
        !dbData.translateState?.longDemoSeeded ||
        (Array.isArray(dbData.trash) && dbData.trash.length !== migrated.trash.length);
      if (needsMigrationWrite) {
        const parts = extractPersistParts(state);
        await replaceAllInDB(parts);
      }
    } else {
      // Zero-data-loss auto-migration from localStorage / DEFAULT_STATE -> IndexedDB
      const parts = extractPersistParts(state);
      await replaceAllInDB(parts);
      state = { ...state, storageBackend: "indexeddb" };
    }
    dirtyChapterIds.clear();
    deletedChapterIds.clear();
    trashDirty = false;
    notify({ reason: "boot" });
    return { backend: "indexeddb" };
  } catch {
    state = { ...state, storageBackend: "localStorage" };
    notify({ reason: "boot" });
    return { backend: "localStorage" };
  }
}

function notify(meta = { reason: "state" }) {
  for (const fn of listeners) {
    try {
      fn(state, meta);
    } catch (err) {
      console.error("State subscriber error:", err);
    }
  }
}

export function getState() {
  return state;
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

async function flushSaveNow() {
  try {
    const { metaSnapshot, byItem, trashList } = extractPersistParts(state);
    writeGeminiMirror(state.gemini);
    if (state.storageBackend === "indexeddb") {
      const dirtyMap = {};
      for (const id of dirtyChapterIds) {
        if (id in byItem) dirtyMap[id] = byItem[id];
      }
      const delList = [...deletedChapterIds];
      const wasTrashDirty = trashDirty;
      dirtyChapterIds.clear();
      deletedChapterIds.clear();
      trashDirty = false;
      await saveDeltaToDB({
        metaSnapshot,
        dirtyChapters: dirtyMap,
        deletedChapterIds: delList,
        trashList,
        trashDirty: wasTrashDirty,
      });
    } else {
      const full = {
        ...metaSnapshot,
        translateState: { ...metaSnapshot.translateState, byItem },
        trash: trashList,
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(full));
    }
    state = { ...state, saveStatus: "saved", storageWarning: "" };
  } catch {
    state = {
      ...state,
      saveStatus: "error",
      storageWarning: "⚠️ บันทึกข้อมูลไม่สำเร็จ — แนะนำให้สำรองไฟล์ .JSON ในหน้าตั้งค่า ⚙️",
    };
  }
  notify({ reason: "autosave" });
}

export function flushPendingPersistence() {
  if (!saveTimer) return;
  clearTimeout(saveTimer);
  saveTimer = null;
  flushSaveNow();
}

export function setState(patch, { persist = true, reason = "state", notifyListeners = true, meta = null } = {}) {
  const prevState = state;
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
  const notifyPayload = meta && typeof meta === "object" ? { ...meta, reason } : { reason };

  if (persist) {
    trackPersistenceDiff(prevState, state);
    if (patch.gemini) writeGeminiMirror(nextGemini);
    state = { ...state, saveStatus: "saving" };
    if (notifyListeners) notify(notifyPayload);
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      flushSaveNow();
    }, 350);
  } else if (notifyListeners) {
    notify(notifyPayload);
  }
}

export function getVaultStats(s = state) {
  const groups = s.modes?.translate?.groups || [];
  let chapters = 0;
  for (const g of groups) chapters += (g.items || []).length;
  const relTlObj = s.translateState?.relationTimelinesByGroup || {};
  let relationMilestones = 0;
  for (const list of Object.values(relTlObj)) {
    if (Array.isArray(list)) relationMilestones += list.length;
  }
  return {
    groups: groups.length,
    chapters,
    traits: (s.translateState?.speechStylePresets || []).length,
    relations: (s.translateState?.relationPresets || []).length,
    relationMilestones,
    trash: (s.trash || []).length,
    storageBackend: s.storageBackend || "localStorage",
  };
}

export function exportFullVaultBackup({ includeHistory = false } = {}) {
  const byItemOut = {};
  for (const [id, data] of Object.entries(state.translateState?.byItem || {})) {
    const cloned = structuredClone(data);
    if (!includeHistory) {
      cloned.history = [];
      cloned.redoStack = [];
    }
    byItemOut[id] = cloned;
  }
  const stats = getVaultStats(state);
  return {
    app: "AI Novel Translator",
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    options: { includeHistory: Boolean(includeHistory) },
    stats: {
      groups: stats.groups,
      chapters: stats.chapters,
      traits: stats.traits,
      relations: stats.relations,
      relationMilestones: stats.relationMilestones,
      trash: stats.trash,
    },
    data: {
      themePreset: state.themePreset,
      uiLanguage: state.uiLanguage,
      preferences: structuredClone(normalizePreferences(state.preferences)),
      modes: structuredClone(state.modes),
      translateState: {
        stepPipelineVersion: STEP_PIPELINE_VERSION,
        longDemoSeeded: true,
        pipelineMode: state.translateState?.pipelineMode || "manual",
        compactTags: Boolean(state.translateState?.compactTags),
        viewLayout: state.translateState?.viewLayout || "split",
        stepByItem: structuredClone(state.translateState?.stepByItem || {}),
        tagCategories: structuredClone(state.translateState?.tagCategories || []),
        traitCatalogVersion: TRAIT_CATALOG_VERSION,
        relationPresets: structuredClone(state.translateState?.relationPresets || []),
        speechStylePresets: structuredClone(state.translateState?.speechStylePresets || []),
        relationTimelinesByGroup: structuredClone(state.translateState?.relationTimelinesByGroup || {}),
        tagCommitsByGroup: structuredClone(state.translateState?.tagCommitsByGroup || {}),
        byItem: byItemOut,
      },
      trash: structuredClone(state.trash || []),
    },
  };
}

export function validateBackupPayload(parsed) {
  if (!parsed || typeof parsed !== "object") {
    return { ok: false, error: "ไฟล์ไม่ใช่ JSON Object ที่ถูกต้อง" };
  }
  if (parsed.app !== "AI Novel Translator") {
    return { ok: false, error: "ไฟล์นี้ไม่ใช่ไฟล์สำรองของ AI Novel Translator" };
  }
  if (!parsed.data || typeof parsed.data !== "object") {
    return { ok: false, error: "ไม่พบส่วนข้อมูล data ในไฟล์สำรอง" };
  }
  const groups = parsed.data.modes?.translate?.groups;
  if (!Array.isArray(groups)) {
    return { ok: false, error: "ไม่พบข้อมูลชั้นหนังสือ (groups) ในไฟล์สำรอง" };
  }
  const ts = parsed.data.translateState || {};
  let chapters = 0;
  for (const g of groups) chapters += Array.isArray(g?.items) ? g.items.length : 0;
  let relationMilestones = 0;
  for (const list of Object.values(ts.relationTimelinesByGroup || {})) {
    if (Array.isArray(list)) relationMilestones += list.length;
  }
  return {
    ok: true,
    summary: {
      schemaVersion: Number(parsed.schemaVersion || 1),
      exportedAt: parsed.exportedAt || "",
      includeHistory: Boolean(parsed.options?.includeHistory),
      groups: groups.length,
      chapters,
      traits: Array.isArray(ts.speechStylePresets) ? ts.speechStylePresets.length : 0,
      relations: Array.isArray(ts.relationPresets) ? ts.relationPresets.length : 0,
      relationMilestones,
      trash: Array.isArray(parsed.data.trash) ? parsed.data.trash.length : 0,
    },
  };
}

async function persistFullStateNow(nextState) {
  const { metaSnapshot, byItem, trashList } = extractPersistParts(nextState);
  writeGeminiMirror(nextState.gemini);
  if (nextState.storageBackend === "indexeddb") {
    await replaceAllInDB({ metaSnapshot, byItem, trashList });
  } else {
    const full = {
      ...metaSnapshot,
      translateState: { ...metaSnapshot.translateState, byItem },
      trash: trashList,
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(full));
  }
  dirtyChapterIds.clear();
  deletedChapterIds.clear();
  trashDirty = false;
}

export async function importFullVaultBackup(parsed, { mode = "merge" } = {}) {
  const validation = validateBackupPayload(parsed);
  if (!validation.ok) return validation;

  const preservedGemini = structuredClone(state.gemini);
  const preservedBackend = Boolean(state.backendOnline);
  const currentStorageBackend = state.storageBackend || "localStorage";
  const inData = parsed.data;

  if (mode === "replace") {
    const nextState = hydrateStateFromRaw(inData, {
      preserveGemini: preservedGemini,
      preserveBackend: true,
      storageBackend: currentStorageBackend,
    });
    nextState.backendOnline = preservedBackend;
    await persistFullStateNow(nextState);
    state = nextState;
    notify({ reason: "import" });
    return {
      ok: true,
      mode: "replace",
      stats: {
        addedGroups: validation.summary.groups,
        addedChapters: validation.summary.chapters,
        copiedChapters: 0,
        addedTraits: validation.summary.traits,
        addedRelations: validation.summary.relations,
      },
    };
  }

  // Merge mode (non-destructive)
  const nextGroups = structuredClone(state.modes?.translate?.groups || []);
  const nextByItem = { ...(state.translateState?.byItem || {}) };
  const nextStepByItem = { ...(state.translateState?.stepByItem || {}) };
  const nextCatList = structuredClone(state.translateState?.tagCategories || []);
  const nextStyles = structuredClone(state.translateState?.speechStylePresets || []);
  const nextRels = structuredClone(state.translateState?.relationPresets || []);
  const nextRelTl = structuredClone(state.translateState?.relationTimelinesByGroup || {});
  const nextTagCommits = structuredClone(state.translateState?.tagCommitsByGroup || {});
  const nextTrash = structuredClone(state.trash || []);
  const inStepVer = Number(inData.translateState?.stepPipelineVersion || 1);
  const normInStep = (v) => (inStepVer < STEP_PIPELINE_VERSION ? migrateLegacyStep(v) : Math.min(4, Math.max(1, Number(v) || 1)));

  const catIds = new Set(nextCatList.map((c) => c.id));
  for (const c of inData.translateState?.tagCategories || []) {
    if (c?.id && !catIds.has(c.id)) {
      catIds.add(c.id);
      nextCatList.push(structuredClone(c));
    }
  }

  let addedTraits = 0;
  const styleKeys = new Set(nextStyles.map((p) => String(p.label || "").trim().toLowerCase()));
  for (const p of inData.translateState?.speechStylePresets || []) {
    const k = String(p?.label || "").trim().toLowerCase();
    if (!k || styleKeys.has(k)) continue;
    styleKeys.add(k);
    nextStyles.unshift(structuredClone(p));
    addedTraits += 1;
  }

  let addedRelations = 0;
  const relKeys = new Set(nextRels.map((p) => String(p.label || "").trim().toLowerCase()));
  for (const p of inData.translateState?.relationPresets || []) {
    const k = String(p?.label || "").trim().toLowerCase();
    if (!k || relKeys.has(k)) continue;
    relKeys.add(k);
    nextRels.unshift(structuredClone(p));
    addedRelations += 1;
  }

  const inByItem = inData.translateState?.byItem || {};
  const inSteps = inData.translateState?.stepByItem || {};
  let addedGroups = 0;
  let addedChapters = 0;
  let copiedChapters = 0;
  const suffix = Date.now().toString(36).slice(-4);

  for (const inGroup of inData.modes?.translate?.groups || []) {
    if (!inGroup?.id) continue;
    let targetGroup = nextGroups.find((g) => g.id === inGroup.id);
    if (!targetGroup) {
      targetGroup = { ...structuredClone(inGroup), items: [] };
      nextGroups.push(targetGroup);
      addedGroups += 1;
    }
    const existingIds = new Set((targetGroup.items || []).map((i) => i.id));
    for (const item of inGroup.items || []) {
      if (!item?.id) continue;
      const inDataItem = inByItem[item.id];
      if (!existingIds.has(item.id) && !(item.id in nextByItem)) {
        targetGroup.items.push(structuredClone(item));
        existingIds.add(item.id);
        if (inDataItem) nextByItem[item.id] = structuredClone(inDataItem);
        if (inSteps[item.id]) nextStepByItem[item.id] = normInStep(inSteps[item.id]);
        addedChapters += 1;
      } else if (inDataItem) {
        const curJson = JSON.stringify(nextByItem[item.id] || {});
        const inJson = JSON.stringify(inDataItem);
        if (curJson !== inJson) {
          const copyId = `${item.id}_bak_${suffix}_${copiedChapters + 1}`;
          targetGroup.items.push({
            ...structuredClone(item),
            id: copyId,
            title: `${item.title || item.code || item.id} (นำเข้า)`,
          });
          nextByItem[copyId] = structuredClone(inDataItem);
          if (inSteps[item.id]) nextStepByItem[copyId] = normInStep(inSteps[item.id]);
          copiedChapters += 1;
        }
      }
    }
  }

  for (const [gId, list] of Object.entries(inData.translateState?.relationTimelinesByGroup || {})) {
    if (!Array.isArray(list)) continue;
    const curList = nextRelTl[gId] || [];
    const seen = new Set(curList.map((m) => m.id));
    for (const m of list) {
      if (m?.id && !seen.has(m.id)) {
        seen.add(m.id);
        curList.push(structuredClone(m));
      }
    }
    nextRelTl[gId] = curList;
  }

  for (const [gId, list] of Object.entries(inData.translateState?.tagCommitsByGroup || {})) {
    if (!Array.isArray(list)) continue;
    const curList = nextTagCommits[gId] || [];
    const seen = new Set(curList.map((c) => c.id));
    for (const c of list) {
      if (c?.id && !seen.has(c.id)) {
        seen.add(c.id);
        curList.push(structuredClone(c));
      }
    }
    nextTagCommits[gId] = curList.slice(0, MAX_TAG_COMMITS_PER_GROUP);
  }

  const trashIds = new Set(nextTrash.map((t) => t.trashId));
  for (const t of purgeExpiredList(inData.trash || [])) {
    if (t?.trashId && !trashIds.has(t.trashId)) {
      trashIds.add(t.trashId);
      nextTrash.push(structuredClone(t));
    }
  }

  const nextPreferences = normalizePreferences({
    ...(state.preferences || DEFAULT_PREFERENCES),
    ...(!state.preferences?.globalStyleRule && inData.preferences?.globalStyleRule
      ? { globalStyleRule: String(inData.preferences.globalStyleRule) }
      : {}),
  });

  const mergedState = {
    ...state,
    preferences: nextPreferences,
    gemini: preservedGemini,
    backendOnline: preservedBackend,
    storageBackend: currentStorageBackend,
    saveStatus: "saved",
    storageWarning: "",
    trash: nextTrash,
    modes: {
      ...state.modes,
      translate: {
        ...state.modes.translate,
        groups: nextGroups,
      },
    },
    translateState: {
      ...state.translateState,
      tagCategories: nextCatList,
      speechStylePresets: nextStyles,
      relationPresets: nextRels,
      relationTimelinesByGroup: nextRelTl,
      tagCommitsByGroup: nextTagCommits,
      stepByItem: nextStepByItem,
      byItem: nextByItem,
    },
  };

  await persistFullStateNow(mergedState);
  state = mergedState;
  notify({ reason: "import" });
  return {
    ok: true,
    mode: "merge",
    stats: { addedGroups, addedChapters, copiedChapters, addedTraits, addedRelations },
  };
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
  const nextModes = {
    ...state.modes,
    translate: { ...data, activeGroupId: groupId, activeItemId: itemId },
  };
  const nextStep = resolveStepForItem({ ...state, modes: nextModes }, itemId);
  const patch = {
    showBookshelf: false,
    modes: nextModes,
    translateState: {
      ...state.translateState,
      activeStep: nextStep,
      ...layerPatchForStep(nextStep),
      ...(data.activeItemId !== itemId
        ? {
            activeParaIdx: 0,
            autoCheckLog: "",
            ...(data.activeGroupId !== groupId
              ? { showTagStudio: false, showDialogueStudio: false }
              : {}),
          }
        : {}),
    },
  };
  setState(patch);
}

export function openBook(groupId) {
  const { data } = getModeConfig(state);
  const target = (data.groups || []).find((g) => g.id === groupId);
  if (!target) return;
  const keepCurrentItem =
    groupId === data.activeGroupId && (target.items || []).some((i) => i.id === data.activeItemId);
  const targetItemId = keepCurrentItem ? data.activeItemId : target.items?.[0]?.id || "";
  const nextModes = {
    ...state.modes,
    translate: { ...data, activeGroupId: groupId, activeItemId: targetItemId },
  };
  const nextStep = resolveStepForItem({ ...state, modes: nextModes }, targetItemId);
  setState({
    showBookshelf: false,
    sidebarSearch: "",
    modes: nextModes,
    translateState: {
      ...state.translateState,
      activeStep: nextStep,
      ...layerPatchForStep(nextStep),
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
  const id = `grp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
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
    const uid = `${Date.now().toString(36)}_${nextNum}_${Math.random().toString(36).slice(2, 6)}`;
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
  const targetGroup = groups.find((g) => g.id === targetGroupId);
  const seedMap = new Map();
  let seedIdx = 0;
  for (const it of targetGroup?.items || []) {
    if (it.id === createdId) continue;
    const entry = state.translateState?.byItem?.[it.id];
    for (const ent of entry?.entities || []) {
      if (ent.scope !== "group") continue;
      const key = String(ent.source || "").trim().toLowerCase();
      if (!key) continue;
      const existing = seedMap.get(key);
      const entMsLen = Array.isArray(ent.milestones) ? ent.milestones.length : 0;
      const existingMsLen = Array.isArray(existing?.milestones) ? existing.milestones.length : 0;
      if (existing && entMsLen <= existingMsLen) continue;
      seedIdx += 1;
      seedMap.set(key, {
        ...structuredClone(ent),
        id: existing ? existing.id : `ent_${Date.now().toString(36)}_${seedIdx}_${Math.random().toString(36).slice(2, 5)}`,
      });
    }
  }
  const seededEntities = [...seedMap.values()];
  const nextByItem = { ...state.translateState.byItem };
  if (seededEntities.length > 0) {
    nextByItem[createdId] = {
      sourceText: "",
      aiRawText: "",
      finalText: "",
      regexReport: "",
      history: [],
      redoStack: [],
      entities: seededEntities,
      dialogues: [],
    };
  }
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
      activeStep: 1,
      stepByItem: { ...(state.translateState.stepByItem || {}), [createdId]: 1 },
      activeParaIdx: 0,
      autoCheckLog: "",
      showTagStudio: false,
      showDialogueStudio: false,
      byItem: nextByItem,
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

export function toggleChapterDoneStatus(itemId) {
  const found = findItemObject(state, itemId);
  if (!found?.item) return null;
  const nextStatus = found.item.status === "done" ? "draft" : "done";
  const nextMeta = nextStatus === "done" ? "เสร็จ" : "ร่าง";
  updateItemStatusMeta(itemId, nextStatus, nextMeta);
  return nextStatus;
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
      (existing.gender || "ไม่ระบุ") === (entry.payload.gender || "ไม่ระบุ") &&
      (existing.defaultStyle || "") === (entry.payload.defaultStyle || "") &&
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
      (existing.gender || "ไม่ระบุ") === (entry.payload.gender || "ไม่ระบุ") &&
      (existing.relation || "") === (entry.payload.relation || "") &&
      (existing.speechStyle || "") === (entry.payload.speechStyle || "") &&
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
    const isGroupScope = entry.payload?.scope === "group";
    const ownerGroup = isGroupScope
      ? (state.modes?.translate?.groups || []).find((g) => g.id === entry.groupId) || findGroupForItem(state, entry.itemId)
      : null;
    const targetIds = isGroupScope && ownerGroup?.items?.length ? ownerGroup.items.map((i) => i.id) : [entry.itemId];
    const nextByItem = { ...state.translateState.byItem };
    const srcLower = (entry.payload?.source || "").trim().toLowerCase();
    for (const tid of targetIds) {
      const cur = getTranslateItemData(state, tid);
      const list = [...(cur.entities || [])];
      const idx = list.findIndex((e) => (e.source || "").trim().toLowerCase() === srcLower);
      if (idx >= 0 && resolution === "replace") {
        list[idx] = { ...structuredClone(entry.payload), categoryId: resolvedCatId, id: list[idx].id };
      } else if (idx >= 0 && resolution === "merge") {
        list[idx] = {
          ...list[idx],
          aliases: mergeUniqueAliases(list[idx].aliases, entry.payload.aliases),
          note: mergeNotes(list[idx].note, entry.payload.note),
        };
      } else if (idx < 0) {
        list.push({
          ...structuredClone(entry.payload),
          categoryId: resolvedCatId,
          id: tid === entry.itemId ? entry.payload.id : `ent_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        });
      }
      nextByItem[tid] = { ...cur, entities: list };
    }
    const restoreGroupId = ownerGroup?.id || findGroupForItem(state, entry.itemId)?.id || "";
    const restoreItemData = getTranslateItemData(state, entry.itemId);
    const nextTagCommitsByGroup = appendCommitsToMap(
      state.translateState?.tagCommitsByGroup,
      restoreGroupId,
      restoreGroupId
        ? [
            {
              id: `tc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
              groupId: restoreGroupId,
              action: "restore",
              timestamp: Date.now(),
              source: entry.payload.source,
              target: entry.payload.target,
              categoryId: resolvedCatId,
              scope: entry.payload.scope === "chapter" ? "chapter" : "group",
              summary: `กู้คืน Tag จากถังขยะ${isGroupScope ? " (ทั้งกลุ่ม)" : ""}`,
              diffs: [{ field: "คำแปล", text: `${entry.payload.source} → ${entry.payload.target}` }],
              traitDelta: "",
              skillDelta: "",
              refItemId: entry.itemId,
              refParaIdx: findParaIdxForEntity(restoreItemData.sourceText, entry.payload.source, entry.payload.aliases, null),
              refQuote: entry.payload.source,
              beforeSnapshot: null,
              afterSnapshot: buildEntitySnapshot({ ...entry.payload, categoryId: resolvedCatId }),
            },
          ]
        : []
    );
    setState({
      trash: remainingTrash,
      translateState: {
        ...state.translateState,
        tagCategories: nextCats,
        tagCommitsByGroup: nextTagCommitsByGroup,
        byItem: nextByItem,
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

function collectValidGroupIds(modes, trash) {
  const valid = new Set();
  for (const g of modes?.translate?.groups || []) {
    if (g?.id) valid.add(g.id);
  }
  for (const entry of trash || []) {
    if (entry.kind === "group" && entry.payload?.id) valid.add(entry.payload.id);
  }
  return valid;
}

export function deleteFromTrashPermanently(trashId) {
  const nextTrash = purgeExpiredList(state.trash).filter((t) => t.trashId !== trashId);
  const validTranslateIds = collectReferencedIds(state.modes, nextTrash);
  const validGroupIds = collectValidGroupIds(state.modes, nextTrash);
  setState({
    trash: nextTrash,
    translateState: {
      ...state.translateState,
      byItem: pruneOrphanDict(state.translateState.byItem, validTranslateIds),
      stepByItem: pruneOrphanDict(state.translateState.stepByItem, validTranslateIds),
      relationTimelinesByGroup: pruneOrphanDict(state.translateState.relationTimelinesByGroup, validGroupIds),
      tagCommitsByGroup: pruneOrphanDict(state.translateState.tagCommitsByGroup, validGroupIds),
    },
  });
}

export function emptyTrash() {
  const validTranslateIds = collectReferencedIds(state.modes, []);
  const validGroupIds = collectValidGroupIds(state.modes, []);
  setState({
    trash: [],
    translateState: {
      ...state.translateState,
      byItem: pruneOrphanDict(state.translateState.byItem, validTranslateIds),
      stepByItem: pruneOrphanDict(state.translateState.stepByItem, validTranslateIds),
      relationTimelinesByGroup: pruneOrphanDict(state.translateState.relationTimelinesByGroup, validGroupIds),
      tagCommitsByGroup: pruneOrphanDict(state.translateState.tagCommitsByGroup, validGroupIds),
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

export function updateTranslateUI(patch, { silent = false } = {}) {
  const prevStep = state.translateState.activeStep;
  const clamped = "activeStep" in patch
    ? Math.min(4, Math.max(1, Number(patch.activeStep) || 1))
    : prevStep;
  const autoLayers = "activeStep" in patch && clamped !== prevStep ? layerPatchForStep(clamped) : {};
  const nextTs = {
    ...state.translateState,
    ...autoLayers,
    ...patch,
  };
  if ("activeStep" in patch) {
    nextTs.activeStep = clamped;
    const activeItemId = state.modes?.translate?.activeItemId;
    if (activeItemId) {
      nextTs.stepByItem = { ...(state.translateState.stepByItem || {}), [activeItemId]: clamped };
    }
  }
  if (silent) {
    setState({ translateState: nextTs }, { persist: false, notifyListeners: false });
  } else {
    setState({ translateState: nextTs });
  }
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

function patchTranslateItem(itemId, updater, options = {}) {
  const current = getTranslateItemData(state, itemId);
  const next = updater(structuredClone(current));
  setState(
    {
      translateState: {
        ...state.translateState,
        byItem: {
          ...state.translateState.byItem,
          [itemId]: next,
        },
      },
    },
    options
  );
}

export function setTranslateStep(step) {
  const clamped = Math.min(4, Math.max(1, Number(step) || 1));
  const activeItemId = state.modes?.translate?.activeItemId;
  setState({
    translateState: {
      ...state.translateState,
      ...layerPatchForStep(clamped),
      activeStep: clamped,
      ...(activeItemId
        ? { stepByItem: { ...(state.translateState.stepByItem || {}), [activeItemId]: clamped } }
        : {}),
    },
  });
}

export function updatePreferences(patch) {
  const next = normalizePreferences({ ...(state.preferences || DEFAULT_PREFERENCES), ...(patch || {}) });
  setState({ preferences: next });
  return next;
}

export function clearDemoBooks() {
  const { data } = getModeConfig(state);
  const groups = data.groups || [];
  const demoSet = new Set(DEMO_GROUP_IDS);
  const toTrash = groups.filter((g) => demoSet.has(g.id));
  if (toTrash.length === 0) return { removedCount: 0 };

  const trashEntries = toTrash.map((g) => ({
    ...createTrashMeta(),
    kind: "group",
    mode: "translate",
    groupId: g.id,
    groupName: g.name,
    payload: structuredClone(g),
  }));
  let remaining = groups.filter((g) => !demoSet.has(g.id));
  const nextByItem = { ...state.translateState.byItem };
  const nextStepByItem = { ...(state.translateState.stepByItem || {}) };
  if (remaining.length === 0) {
    const uid = Date.now().toString(36);
    const freshItemId = `tr_${uid}_1`;
    const freshGroup = {
      id: `grp_${uid}`,
      name: "นิยายเรื่องใหม่",
      tag: "AUTO",
      collapsed: false,
      items: [{ id: freshItemId, code: "ch_001", title: "ตอนที่ 1", status: "pending", meta: "รอแปล" }],
    };
    remaining = [freshGroup];
    nextByItem[freshItemId] = {
      sourceText: "",
      aiRawText: "",
      finalText: "",
      regexReport: "",
      history: [],
      redoStack: [],
      entities: [],
      dialogues: [],
    };
    nextStepByItem[freshItemId] = 1;
  }
  const activeStillExists = remaining.some((g) => g.id === data.activeGroupId);
  const nextGroup = activeStillExists ? remaining.find((g) => g.id === data.activeGroupId) : remaining[0];
  const nextItemId = nextGroup?.items?.[0]?.id || "";
  const nextStep = resolveStepForItem({ ...state, modes: { translate: { ...data, groups: remaining } } }, nextItemId);

  setState({
    trash: [...trashEntries, ...purgeExpiredList(state.trash)],
    modes: {
      ...state.modes,
      translate: {
        ...data,
        groups: remaining,
        activeGroupId: nextGroup.id,
        activeItemId: nextItemId,
      },
    },
    translateState: {
      ...state.translateState,
      activeStep: nextStep,
      ...layerPatchForStep(nextStep),
      stepByItem: nextStepByItem,
      byItem: nextByItem,
      showTagStudio: false,
      showDialogueStudio: false,
    },
  });
  return { removedCount: toTrash.length };
}

export async function resetEntireVault() {
  const uid = Date.now().toString(36);
  const freshGroupId = `grp_${uid}`;
  const freshItemId = `tr_${uid}_1`;
  const base = structuredClone(DEFAULT_STATE);
  const freshState = {
    ...base,
    themePreset: state.themePreset || "editorial",
    preferences: normalizePreferences(state.preferences),
    sidebarPinned: Boolean(state.sidebarPinned),
    sidebarWidth: state.sidebarWidth || 264,
    gemini: structuredClone(state.gemini),
    backendOnline: Boolean(state.backendOnline),
    storageBackend: state.storageBackend || "localStorage",
    saveStatus: "saved",
    storageWarning: "",
    showBookshelf: true,
    trash: [],
    translateState: {
      ...base.translateState,
      stepPipelineVersion: STEP_PIPELINE_VERSION,
      longDemoSeeded: true,
      traitCatalogVersion: TRAIT_CATALOG_VERSION,
      activeStep: 1,
      stepByItem: { [freshItemId]: 1 },
      relationTimelinesByGroup: {},
      tagCommitsByGroup: {},
      byItem: {
        [freshItemId]: {
          sourceText: "",
          aiRawText: "",
          finalText: "",
          regexReport: "",
          history: [],
          redoStack: [],
          entities: [],
          dialogues: [],
        },
      },
    },
    modes: {
      translate: {
        activeGroupId: freshGroupId,
        activeItemId: freshItemId,
        groups: [
          {
            id: freshGroupId,
            name: "โปรเจกต์แปลใหม่",
            tag: "AUTO",
            collapsed: false,
            items: [{ id: freshItemId, code: "ch_001", title: "ตอนที่ 1", status: "pending", meta: "รอแปล" }],
          },
        ],
      },
    },
  };
  await persistFullStateNow(freshState);
  state = freshState;
  notify({ reason: "reset" });
  return { ok: true };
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
      history: [...(d.history || []).slice(-9), prevFull],
      redoStack: [],
      finalText: nextFull,
    };
  });
}

export function applyFinalParagraphsBatch(itemId, updates, { updateRaw = false } = {}) {
  const valid = (Array.isArray(updates) ? updates : [])
    .filter((u) => u && Number.isInteger(Number(u.paraIdx)) && Number(u.paraIdx) >= 0)
    .map((u) => ({ paraIdx: Number(u.paraIdx), text: String(u.text ?? "").trim() }));
  if (valid.length === 0) return 0;

  let appliedCount = 0;
  patchTranslateItem(itemId, (d) => {
    const srcCount = splitParagraphs(d.sourceText).length;
    const maxIdx = Math.max(...valid.map((u) => u.paraIdx));
    const baseFinal = splitParagraphs(d.finalText || d.aiRawText || "");
    const baseRaw = updateRaw ? splitParagraphs(d.aiRawText || d.finalText || "") : null;
    const targetLen = Math.max(baseFinal.length, baseRaw ? baseRaw.length : 0, maxIdx + 1, srcCount);
    while (baseFinal.length < targetLen) baseFinal.push("(ยังไม่แปล)");
    if (baseRaw) {
      while (baseRaw.length < targetLen) baseRaw.push("(ยังไม่แปล)");
    }
    const prevFull = splitParagraphs(d.finalText || d.aiRawText || "").join("\n\n");
    for (const u of valid) {
      const cleaned = u.text || (targetLen > 1 ? "—" : "");
      baseFinal[u.paraIdx] = cleaned;
      if (baseRaw) baseRaw[u.paraIdx] = cleaned;
      appliedCount += 1;
    }
    const nextFinal = baseFinal.filter(Boolean).join("\n\n");
    const nextRaw = baseRaw ? baseRaw.filter(Boolean).join("\n\n") : d.aiRawText;
    if (prevFull === nextFinal && (!updateRaw || d.aiRawText === nextRaw)) {
      return d;
    }
    return {
      ...d,
      history: prevFull && prevFull !== nextFinal ? [...(d.history || []).slice(-9), prevFull] : d.history || [],
      redoStack: [],
      finalText: nextFinal,
      ...(updateRaw ? { aiRawText: nextRaw } : {}),
    };
  });
  return appliedCount;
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
      redoStack: [...(d.redoStack || []).slice(-9), d.finalText || ""],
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
      history: [...(d.history || []).slice(-9), d.finalText || ""],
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

function buildEntitySnapshot(ent) {
  if (!ent) return null;
  const isChar = ent.categoryId === "char";
  return {
    id: ent.id || undefined,
    source: String(ent.source || "").trim(),
    target: String(ent.target || "").trim(),
    categoryId: ent.categoryId || "char",
    scope: ent.scope === "chapter" ? "chapter" : "group",
    note: String(ent.note || "").trim(),
    aliases: String(ent.aliases || "").trim(),
    caseSensitive: Boolean(ent.caseSensitive),
    gender: isChar ? String(ent.gender || "ไม่ระบุ").trim() : "",
    defaultSelfPronoun: isChar ? String(ent.defaultSelfPronoun || "").trim() : "",
    defaultParticle: isChar ? String(ent.defaultParticle || "").trim() : "",
    defaultStyle: isChar ? String(ent.defaultStyle || "").trim() : "",
    preferences: isChar ? String(ent.preferences || "").trim() : "",
    milestones: isChar && Array.isArray(ent.milestones) ? structuredClone(ent.milestones) : [],
  };
}

function findParaIdxForEntity(sourceText, source, aliases = "", fallbackParaIdx = null) {
  const paras = splitParagraphs(sourceText);
  if (paras.length > 0) {
    const needles = [
      String(source || "").trim(),
      ...String(aliases || "")
        .split(",")
        .map((a) => a.trim())
        .filter(Boolean),
    ]
      .filter(Boolean)
      .map((s) => s.toLowerCase());
    if (needles.length > 0) {
      for (let i = 0; i < paras.length; i++) {
        const pLow = paras[i].toLowerCase();
        if (needles.some((n) => pLow.includes(n))) return i;
      }
    }
  }
  return Number.isInteger(fallbackParaIdx) && fallbackParaIdx >= 0 ? fallbackParaIdx : null;
}

function appendCommitsToMap(existingMap, groupId, newCommits) {
  const base = existingMap && typeof existingMap === "object" ? { ...existingMap } : {};
  if (!groupId || !Array.isArray(newCommits) || newCommits.length === 0) return base;
  const prev = Array.isArray(base[groupId]) ? base[groupId] : [];
  base[groupId] = [...newCommits, ...prev].slice(0, MAX_TAG_COMMITS_PER_GROUP);
  return base;
}

function computeEntityDiffs(prevEnt, nextEnt, prevResolvedStyle, nextResolvedStyle, cats = []) {
  const catLabel = (cid) => {
    const c = cats.find((x) => x.id === cid);
    return c ? `${c.emoji} ${c.label}` : cid || "-";
  };
  const scopeLabel = (sc) => (sc === "chapter" ? "📄 เฉพาะตอนนี้" : "🌐 ทั้งกลุ่ม");
  const diffs = [];
  const clean = (v) => String(v || "").trim();

  if (clean(prevEnt.source) !== clean(nextEnt.source)) {
    diffs.push({ field: "คำต้นฉบับ", text: `${clean(prevEnt.source) || "-"} → ${clean(nextEnt.source) || "-"}` });
  }
  if (clean(prevEnt.target) !== clean(nextEnt.target)) {
    diffs.push({ field: "คำแปล", text: `${clean(prevEnt.target) || "-"} → ${clean(nextEnt.target) || "-"}` });
  }
  if (prevEnt.categoryId !== nextEnt.categoryId) {
    diffs.push({ field: "หมวด", text: `${catLabel(prevEnt.categoryId)} → ${catLabel(nextEnt.categoryId)}` });
  }
  const prevScope = prevEnt.scope === "chapter" ? "chapter" : "group";
  const nextScope = nextEnt.scope === "chapter" ? "chapter" : "group";
  if (prevScope !== nextScope) {
    diffs.push({ field: "ขอบเขต", text: `${scopeLabel(prevScope)} → ${scopeLabel(nextScope)}` });
  }
  if (clean(prevEnt.note) !== clean(nextEnt.note)) {
    diffs.push({ field: "บริบท", text: `${clean(prevEnt.note) || "(ว่าง)"} → ${clean(nextEnt.note) || "(ว่าง)"}` });
  }
  if (clean(prevEnt.aliases) !== clean(nextEnt.aliases)) {
    diffs.push({ field: "Aliases", text: `${clean(prevEnt.aliases) || "(ว่าง)"} → ${clean(nextEnt.aliases) || "(ว่าง)"}` });
  }
  if (Boolean(prevEnt.caseSensitive) !== Boolean(nextEnt.caseSensitive)) {
    diffs.push({ field: "Aa", text: nextEnt.caseSensitive ? "เปิด Case-sensitive" : "ปิด Case-sensitive" });
  }
  if (prevEnt.categoryId === "char" || nextEnt.categoryId === "char") {
    const pg = clean(prevEnt.gender) || "ไม่ระบุ";
    const ng = clean(nextEnt.gender) || "ไม่ระบุ";
    if (pg !== ng) diffs.push({ field: "เพศ", text: `${pg} → ${ng}` });
    if (clean(prevEnt.defaultSelfPronoun) !== clean(nextEnt.defaultSelfPronoun)) {
      diffs.push({ field: "แทนตัวประจำ", text: `${clean(prevEnt.defaultSelfPronoun) || "อัตโนมัติ"} → ${clean(nextEnt.defaultSelfPronoun) || "อัตโนมัติ"}` });
    }
    if (clean(prevEnt.defaultParticle) !== clean(nextEnt.defaultParticle)) {
      diffs.push({ field: "หางเสียงประจำ", text: `${clean(prevEnt.defaultParticle) || "อัตโนมัติ"} → ${clean(nextEnt.defaultParticle) || "อัตโนมัติ"}` });
    }
    const styleDiff = computeTraitDelta(prevResolvedStyle || "", nextResolvedStyle || "");
    if (!styleDiff.isSame) {
      diffs.push({ field: "แก่นนิสัย", text: styleDiff.deltaFormatted || "ปรับปรุง" });
    }
    const prefDiff = computeTraitDelta(prevEnt.preferences || "", nextEnt.preferences || "");
    if (!prefDiff.isSame) {
      diffs.push({ field: "รสนิยม", text: prefDiff.deltaFormatted || "ปรับปรุง" });
    }
  }
  return diffs;
}

export function getTagCommitsForGroup(s = state, itemId, { sourceFilter = "", categoryFilter = "all", search = "" } = {}) {
  const { groupId, items } = getGroupOrderedItems(s, itemId);
  if (!groupId) return { groupId: "", totalCount: 0, commits: [], countsBySource: new Map() };
  const raw = Array.isArray(s.translateState?.tagCommitsByGroup?.[groupId]) ? s.translateState.tagCommitsByGroup[groupId] : [];
  const itemMetaMap = new Map();
  items.forEach((it, idx) => itemMetaMap.set(it.id, { idx, code: it.code || it.id, title: it.title || "" }));

  const countsBySource = new Map();
  for (const c of raw) {
    const key = String(c.source || "").trim().toLowerCase();
    if (key) countsBySource.set(key, (countsBySource.get(key) || 0) + 1);
    const prevKey = String(c.beforeSnapshot?.source || "").trim().toLowerCase();
    if (prevKey && prevKey !== key) countsBySource.set(prevKey, (countsBySource.get(prevKey) || 0) + 1);
  }

  const sfLow = String(sourceFilter || "").trim().toLowerCase();
  const q = String(search || "").trim().toLowerCase();
  const commits = raw
    .filter((c) => {
      if (categoryFilter && categoryFilter !== "all" && c.categoryId !== categoryFilter) return false;
      if (sfLow) {
        const curLow = String(c.source || "").trim().toLowerCase();
        const prevLow = String(c.beforeSnapshot?.source || "").trim().toLowerCase();
        if (curLow !== sfLow && prevLow !== sfLow) return false;
      }
      if (q) {
        const hay = [
          c.source,
          c.target,
          c.summary,
          c.action,
          c.traitDelta,
          c.skillDelta,
          c.refQuote,
          ...(Array.isArray(c.diffs) ? c.diffs.map((d) => `${d.field} ${d.text}`) : []),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .map((c) => {
      const refMeta = itemMetaMap.get(c.refItemId);
      return {
        ...c,
        refChapterCode: refMeta?.code || c.refItemId || "?",
        chapterCode: refMeta?.code || c.refItemId || "?",
        chapterTitle: refMeta?.title || "",
      };
    });

  return { groupId, totalCount: raw.length, commits, countsBySource };
}

export function deleteTagCommit(itemId, commitId) {
  const { groupId } = getGroupOrderedItems(state, itemId);
  if (!groupId || !commitId) return;
  const map = { ...(state.translateState?.tagCommitsByGroup || {}) };
  map[groupId] = (map[groupId] || []).filter((c) => c.id !== commitId);
  setState({
    translateState: {
      ...state.translateState,
      tagCommitsByGroup: map,
    },
  });
}

export function revertTagCommit(itemId, commitId) {
  const { groupId } = getGroupOrderedItems(state, itemId);
  if (!groupId || !commitId) return { ok: false };
  const list = state.translateState?.tagCommitsByGroup?.[groupId] || [];
  const commit = list.find((c) => c.id === commitId);
  if (!commit?.beforeSnapshot) {
    return { ok: false, message: "⚠️ Commit นี้เป็นจุดตั้งต้น ไม่มีค่าก่อนหน้าให้ย้อนกลับ" };
  }
  const snap = structuredClone(commit.beforeSnapshot);
  upsertEntityTag(itemId, snap, {
    amendBase: true,
    replaceMilestones: Array.isArray(snap.milestones),
    commitAction: "revert",
    revertFromTarget: commit.afterSnapshot?.target || commit.target || "",
    refParaIdx: commit.refParaIdx ?? null,
    refQuote: commit.refQuote || snap.source,
  });
  return { ok: true, source: snap.source, target: snap.target };
}

export function toggleEntityScope(itemId, entityId) {
  const cur = getTranslateItemData(state, itemId);
  const ent = (cur.entities || []).find((e) => e.id === entityId);
  if (!ent) return null;
  const prevScope = ent.scope === "chapter" ? "chapter" : "group";
  const nextScope = prevScope === "group" ? "chapter" : "group";

  if (nextScope === "group") {
    upsertEntityTag(itemId, { ...ent, scope: "group" }, { amendBase: true });
    return "group";
  }

  // Demote group -> chapter: keep on current chapter & any chapter whose source text actually contains it (as chapter scope),
  // otherwise drop unused propagated copies so it stops auto-seeding across the whole book.
  const group = findGroupForItem(state, itemId);
  const groupItemIds = (group?.items || []).map((i) => i.id);
  const srcLower = String(ent.source || "").trim().toLowerCase();
  const nextByItem = { ...state.translateState.byItem };
  for (const id of groupItemIds) {
    const entry = getTranslateItemData(state, id);
    if (id === itemId) {
      nextByItem[id] = {
        ...entry,
        entities: (entry.entities || []).map((e) => (e.id === entityId ? { ...e, scope: "chapter" } : e)),
      };
    } else {
      const hasMention = (entry.sourceText || "").toLowerCase().includes(srcLower);
      nextByItem[id] = {
        ...entry,
        entities: hasMention
          ? (entry.entities || []).map((e) =>
              (e.source || "").trim().toLowerCase() === srcLower ? { ...e, scope: "chapter" } : e
            )
          : (entry.entities || []).filter((e) => (e.source || "").trim().toLowerCase() !== srcLower),
      };
    }
  }
  const nextTagCommitsByGroup = appendCommitsToMap(
    state.translateState?.tagCommitsByGroup,
    group?.id || "",
    group?.id
      ? [
          {
            id: `tc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
            groupId: group.id,
            action: "update",
            timestamp: Date.now(),
            source: ent.source,
            target: ent.target,
            categoryId: ent.categoryId,
            scope: "chapter",
            summary: "เปลี่ยนขอบเขตเป็นเฉพาะตอนนี้",
            diffs: [{ field: "ขอบเขต", text: "🌐 ทั้งกลุ่ม → 📄 เฉพาะตอนนี้" }],
            traitDelta: "",
            skillDelta: "",
            refItemId: itemId,
            refParaIdx: findParaIdxForEntity(cur.sourceText, ent.source, ent.aliases, null),
            refQuote: ent.source,
            beforeSnapshot: buildEntitySnapshot(ent),
            afterSnapshot: buildEntitySnapshot({ ...ent, scope: "chapter" }),
          },
        ]
      : []
  );
  setState({
    translateState: {
      ...state.translateState,
      tagCommitsByGroup: nextTagCommitsByGroup,
      byItem: nextByItem,
    },
  });
  return "chapter";
}

export function upsertEntityTag(itemId, entity, options = {}) {
  const {
    amendBase = false,
    refParaIdx = null,
    refQuote = "",
    replaceMilestones = false,
    commitAction = "",
    silentCommit = false,
  } = options || {};
  const source = (entity.source || "").trim();
  const target = (entity.target || "").trim();
  if (!source || !target) return;
  const aliases = (entity.aliases || "").trim();
  const caseSensitive = Boolean(entity.caseSensitive);
  const scope = entity.scope === "chapter" ? "chapter" : "group";
  const categoryId = entity.categoryId || state.translateState.tagCategories[0]?.id || "char";
  const note = (entity.note || "").trim();
  const gender = categoryId === "char" ? (entity.gender || "ไม่ระบุ").trim() : "";
  let defaultStyle = categoryId === "char" ? (entity.defaultStyle || "").trim() : "";
  const hasDefSelf = Object.prototype.hasOwnProperty.call(entity, "defaultSelfPronoun");
  const defaultSelfVal = categoryId === "char" && hasDefSelf ? (entity.defaultSelfPronoun || "").trim() : undefined;
  const hasDefPart = Object.prototype.hasOwnProperty.call(entity, "defaultParticle");
  const defaultPartVal = categoryId === "char" && hasDefPart ? (entity.defaultParticle || "").trim() : undefined;
  const hasPrefs = Object.prototype.hasOwnProperty.call(entity, "preferences");
  const preferencesVal = categoryId === "char" && hasPrefs ? (entity.preferences || "").trim() : undefined;
  const hasMilestones = Array.isArray(entity.milestones);
  const curItemData = getTranslateItemData(state, itemId);
  const currentItemEnt =
    (curItemData.entities || []).find((e) =>
      entity.id ? e.id === entity.id : e.source.toLowerCase() === source.toLowerCase()
    ) ||
    (categoryId === "char" && scope === "group" ? findCharacterEntity(state, itemId, source) : null);
  const beforeSnapshot = currentItemEnt ? buildEntitySnapshot(currentItemEnt) : null;
  const prevResolvedStyle =
    currentItemEnt && currentItemEnt.categoryId === "char"
      ? resolveCharacterAtChapter(state, itemId, currentItemEnt).formattedStyle
      : "";
  let fallbackMilestones =
    categoryId === "char"
      ? hasMilestones
        ? structuredClone(entity.milestones)
        : Array.isArray(currentItemEnt?.milestones)
          ? structuredClone(currentItemEnt.milestones)
          : []
      : [];

  // Git-style automatic character delta commit when editing effective HEAD style in later chapters
  const groupOrderForEnt = getGroupOrderedItems(state, itemId);
  if (
    categoryId === "char" &&
    currentItemEnt &&
    !amendBase &&
    !replaceMilestones &&
    groupOrderForEnt.currentIndex > 0
  ) {
    const fullNow = resolveCharacterAtChapter(state, itemId, currentItemEnt);
    const diffNow = computeTraitDelta(fullNow.formattedStyle, defaultStyle);
    if (diffNow.isSame) {
      defaultStyle = currentItemEnt.defaultStyle || "";
      fallbackMilestones = Array.isArray(currentItemEnt.milestones)
        ? structuredClone(currentItemEnt.milestones)
        : [];
    } else {
      const priorMs = fullNow.allMilestones.filter((m) => m.isActive && m.fromItemId !== itemId);
      let priorSeed = currentItemEnt.defaultStyle || "";
      let priorDeltas = [];
      for (const pm of priorMs) {
        if (pm.afterStyle !== undefined && pm.afterStyle !== null && pm.afterStyle !== "") {
          priorSeed = pm.afterStyle;
          priorDeltas = [];
        } else if (pm.traitDelta) {
          priorDeltas.push(pm.traitDelta);
        }
      }
      const prevBeforeChapter = resolveTraitFormula(priorSeed, priorDeltas);
      const diffFromPrior = computeTraitDelta(prevBeforeChapter.formatted, defaultStyle);
      const existingMs = Array.isArray(currentItemEnt.milestones) ? currentItemEnt.milestones : [];
      const sameChMs = existingMs.find((m) => m.fromItemId === itemId && m.domain !== "skill");
      const otherMs = existingMs.filter((m) => !(m.fromItemId === itemId && m.domain !== "skill"));
      if (diffFromPrior.isSame) {
        fallbackMilestones = sameChMs?.autoGit && !sameChMs.skillDelta ? structuredClone(otherMs) : structuredClone(existingMs);
      } else {
        const nextCommit = {
          id: sameChMs?.id || `ms_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          fromItemId: itemId,
          direction: sameChMs?.direction || "shift",
          domain: sameChMs?.skillDelta ? "both" : "trait",
          traitDelta: diffFromPrior.deltaFormatted,
          afterStyle: diffFromPrior.afterFormatted,
          skillDelta: sameChMs?.skillDelta || "",
          trigger: String(entity.commitTrigger || sameChMs?.trigger || "").trim(),
          autoGit: true,
          refItemId: itemId,
          refParaIdx: Number.isInteger(refParaIdx)
            ? refParaIdx
            : Number.isInteger(sameChMs?.refParaIdx)
              ? sameChMs.refParaIdx
              : Number.isInteger(state.translateState?.activeParaIdx)
                ? state.translateState.activeParaIdx
                : null,
          refQuote: String(refQuote || sameChMs?.refQuote || "").trim(),
        };
        fallbackMilestones = [...structuredClone(otherMs), nextCommit];
      }
      defaultStyle = currentItemEnt.defaultStyle || "";
    }
  }

  let savedAfterEnt = null;
  const applyToList = (list, useId) => {
    const copy = [...(list || [])];
    const idx = useId
      ? copy.findIndex((e) => e.id === useId)
      : copy.findIndex((e) => e.source.toLowerCase() === source.toLowerCase());
    if (idx >= 0) {
      const prev = copy[idx];
      const nextMilestones =
        categoryId === "char"
          ? replaceMilestones && hasMilestones
            ? structuredClone(entity.milestones)
            : fallbackMilestones.length > 0 || (currentItemEnt && currentItemEnt.milestones !== undefined)
              ? structuredClone(fallbackMilestones)
              : Array.isArray(prev.milestones) && prev.milestones.length > 0
                ? prev.milestones
                : []
          : [];
      const updated = {
        ...prev,
        source,
        target,
        categoryId,
        note,
        gender,
        defaultStyle,
        ...(categoryId === "char"
          ? {
              defaultSelfPronoun: defaultSelfVal !== undefined ? defaultSelfVal : prev.defaultSelfPronoun || "",
              defaultParticle: defaultPartVal !== undefined ? defaultPartVal : prev.defaultParticle || "",
              preferences: preferencesVal !== undefined ? preferencesVal : prev.preferences || "",
              milestones: nextMilestones,
            }
          : { defaultSelfPronoun: "", defaultParticle: "", preferences: "", milestones: [] }),
        aliases,
        caseSensitive,
        scope,
      };
      copy[idx] = updated;
      if (useId || !savedAfterEnt) savedAfterEnt = updated;
    } else {
      const created = {
        id: `ent_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        source,
        target,
        categoryId,
        note,
        gender,
        defaultStyle,
        ...(categoryId === "char"
          ? {
              defaultSelfPronoun: defaultSelfVal || "",
              defaultParticle: defaultPartVal || "",
              preferences: preferencesVal || "",
              milestones: structuredClone(fallbackMilestones),
            }
          : {}),
        aliases,
        caseSensitive,
        scope,
      };
      copy.push(created);
      if (useId || !savedAfterEnt) savedAfterEnt = created;
    }
    return copy;
  };

  const buildTagCommitMap = () => {
    if (silentCommit || !groupOrderForEnt.groupId || !savedAfterEnt) {
      return state.translateState.tagCommitsByGroup || {};
    }
    const nextResolvedStyle =
      savedAfterEnt.categoryId === "char"
        ? resolveCharacterAtChapter(state, itemId, savedAfterEnt).formattedStyle
        : "";
    const resolvedPara = findParaIdxForEntity(curItemData.sourceText, source, aliases, refParaIdx);
    const resolvedQuote = String(refQuote || source).trim().slice(0, 120);

    if (!beforeSnapshot) {
      const initDiffs = [{ field: "คำแปล", text: `${source} → ${target}` }];
      if (note) initDiffs.push({ field: "บริบท", text: note });
      initDiffs.push({ field: "ขอบเขต", text: scope === "group" ? "🌐 ทั้งกลุ่ม" : "📄 เฉพาะตอนนี้" });
      return appendCommitsToMap(state.translateState.tagCommitsByGroup, groupOrderForEnt.groupId, [
        {
          id: `tc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
          groupId: groupOrderForEnt.groupId,
          action: commitAction || "create",
          timestamp: Date.now(),
          source,
          target,
          categoryId,
          scope,
          summary: commitAction === "revert" ? `ย้อนค่าคืนเป็น "${source} → ${target}"` : `เพิ่ม Tag ใหม่ (${scope === "group" ? "ทั้งกลุ่ม" : "เฉพาะตอนนี้"})`,
          diffs: initDiffs,
          traitDelta: nextResolvedStyle || "",
          skillDelta: "",
          refItemId: itemId,
          refParaIdx: resolvedPara,
          refQuote: resolvedQuote,
          beforeSnapshot: null,
          afterSnapshot: buildEntitySnapshot(savedAfterEnt),
        },
      ]);
    }

    const diffs = computeEntityDiffs(
      beforeSnapshot,
      savedAfterEnt,
      prevResolvedStyle,
      nextResolvedStyle,
      state.translateState.tagCategories || []
    );
    if (diffs.length === 0 && commitAction !== "revert") {
      return state.translateState.tagCommitsByGroup || {};
    }
    const styleDiff = computeTraitDelta(prevResolvedStyle, nextResolvedStyle);
    const action = commitAction || "update";
    return appendCommitsToMap(state.translateState.tagCommitsByGroup, groupOrderForEnt.groupId, [
      {
        id: `tc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        groupId: groupOrderForEnt.groupId,
        action,
        timestamp: Date.now(),
        source,
        target,
        categoryId,
        scope,
        summary:
          action === "revert"
            ? `ย้อนค่า "${source}" กลับเป็น "${target}"`
            : `แก้ไข ${diffs.map((d) => d.field).join(" · ")}`,
        diffs,
        traitDelta: styleDiff.isSame ? "" : styleDiff.deltaFormatted,
        skillDelta: "",
        refItemId: itemId,
        refParaIdx: resolvedPara,
        refQuote: resolvedQuote,
        beforeSnapshot,
        afterSnapshot: buildEntitySnapshot(savedAfterEnt),
      },
    ]);
  };

  if (scope === "group") {
    const group = findGroupForItem(state, itemId);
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
    const nextTagCommitsByGroup = buildTagCommitMap();
    setState({
      translateState: {
        ...state.translateState,
        tagCommitsByGroup: nextTagCommitsByGroup,
        byItem: nextByItem,
      },
    });
    return;
  }

  const singleEntities = applyToList(curItemData.entities, entity.id);
  const nextTagCommitsByGroup = buildTagCommitMap();
  setState({
    translateState: {
      ...state.translateState,
      tagCommitsByGroup: nextTagCommitsByGroup,
      byItem: {
        ...state.translateState.byItem,
        [itemId]: { ...curItemData, entities: singleEntities },
      },
    },
  });
}

export function importEntitiesToItem(itemId, importedList) {
  if (!Array.isArray(importedList) || importedList.length === 0) return 0;
  let added = 0;
  const validCatIds = new Set(state.translateState.tagCategories.map((c) => c.id));
  const fallbackCat = state.translateState.tagCategories[0]?.id || "char";
  const group = findGroupForItem(state, itemId);
  const groupItemIds = (group?.items || []).map((i) => i.id);
  const curItemData = getTranslateItemData(state, itemId);
  const newCommits = [];
  const entriesToUpsertGroup = [];

  patchTranslateItem(itemId, (data) => {
    const list = [...(data.entities || [])];
    for (const raw of importedList) {
      const source = String(raw?.source || "").trim();
      const target = String(raw?.target || "").trim();
      if (!source || !target) continue;
      const idx = list.findIndex((e) => e.source.toLowerCase() === source.toLowerCase());
      const prevEnt = idx >= 0 ? list[idx] : null;
      const catId = validCatIds.has(raw.categoryId) ? raw.categoryId : fallbackCat;
      const scope = raw?.scope === "chapter" ? "chapter" : "group";
      const cleanMilestones =
        catId === "char" && Array.isArray(raw?.milestones)
          ? raw.milestones
              .filter((m) => m && typeof m === "object")
              .map((m) => ({
                id: String(m.id || `ms_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`),
                fromItemId: String(m.fromItemId || itemId).trim(),
                direction: ["growth", "regression", "shift"].includes(m.direction) ? m.direction : "growth",
                domain: ["trait", "skill", "both"].includes(m.domain) ? m.domain : "trait",
                traitDelta: String(m.traitDelta || "").trim(),
                skillDelta: String(m.skillDelta || "").trim(),
                trigger: String(m.trigger || "").trim(),
              }))
          : [];
      const entry = {
        id: idx >= 0 ? list[idx].id : `ent_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        source,
        target,
        categoryId: catId,
        gender: catId === "char" ? String(raw?.gender || "ไม่ระบุ").trim() : "",
        defaultStyle: catId === "char" ? String(raw?.defaultStyle || "").trim() : "",
        ...(catId === "char"
          ? {
              defaultSelfPronoun: String(raw?.defaultSelfPronoun || "").trim(),
              defaultParticle: String(raw?.defaultParticle || "").trim(),
              preferences: String(raw?.preferences || "").trim(),
              milestones: cleanMilestones.length ? cleanMilestones : idx >= 0 ? list[idx].milestones || [] : [],
            }
          : {}),
        note: String(raw?.note || "").trim(),
        aliases: String(raw?.aliases || "").trim(),
        caseSensitive: Boolean(raw?.caseSensitive),
        scope,
      };
      if (idx >= 0) {
        list[idx] = entry;
      } else {
        list.push(entry);
      }
      if (scope === "group") entriesToUpsertGroup.push(entry);
      if (group?.id) {
        newCommits.push({
          id: `tc_${Date.now().toString(36)}_${added}_${Math.random().toString(36).slice(2, 5)}`,
          groupId: group.id,
          action: "import",
          timestamp: Date.now(),
          source,
          target,
          categoryId: catId,
          scope,
          summary: prevEnt ? `นำเข้าทับค่าเดิม "${source} → ${target}"` : `นำเข้า Tag ใหม่ "${source} → ${target}"`,
          diffs: [{ field: "คำแปล", text: prevEnt ? `${prevEnt.target} → ${target}` : `${source} → ${target}` }],
          traitDelta: "",
          skillDelta: "",
          refItemId: itemId,
          refParaIdx: findParaIdxForEntity(curItemData.sourceText, source, entry.aliases, null),
          refQuote: source,
          beforeSnapshot: prevEnt ? buildEntitySnapshot(prevEnt) : null,
          afterSnapshot: buildEntitySnapshot(entry),
        });
      }
      added += 1;
    }
    return { ...data, entities: list };
  });

  if (entriesToUpsertGroup.length > 0 && groupItemIds.length > 1) {
    const nextByItem = { ...state.translateState.byItem };
    for (const gid of groupItemIds) {
      if (gid === itemId) continue;
      const cur = getTranslateItemData(state, gid);
      const list = [...(cur.entities || [])];
      for (const entry of entriesToUpsertGroup) {
        const sLow = entry.source.toLowerCase();
        const i = list.findIndex((e) => (e.source || "").toLowerCase() === sLow);
        if (i >= 0) {
          list[i] = { ...structuredClone(entry), id: list[i].id };
        } else {
          list.push({ ...structuredClone(entry), id: `ent_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}` });
        }
      }
      nextByItem[gid] = { ...cur, entities: list };
    }
    setState({
      translateState: {
        ...state.translateState,
        byItem: nextByItem,
      },
    });
  }

  if (group?.id && newCommits.length > 0) {
    setState({
      translateState: {
        ...state.translateState,
        tagCommitsByGroup: appendCommitsToMap(state.translateState.tagCommitsByGroup, group.id, newCommits),
      },
    });
  }
  return added;
}

export function deleteEntityTag(itemId, entityId) {
  const cur = getTranslateItemData(state, itemId);
  const ent = (cur.entities || []).find((e) => e.id === entityId);
  if (!ent) return null;
  const meta = findTranslateItemMeta(itemId);
  const categorySnapshot =
    (state.translateState.tagCategories || []).find((c) => c.id === ent.categoryId) || null;
  const isGroupScope = ent.scope === "group";
  const group = findGroupForItem(state, itemId);
  const trashEntry = {
    ...createTrashMeta(),
    kind: "entity",
    mode: "translate",
    itemId,
    groupId: group?.id || meta.groupId || "",
    itemCode: meta.itemCode,
    itemTitle: meta.itemTitle,
    groupName: meta.groupName,
    categorySnapshot: categorySnapshot ? structuredClone(categorySnapshot) : null,
    payload: structuredClone(ent),
  };

  const nextByItem = { ...state.translateState.byItem };
  const srcLower = String(ent.source || "").trim().toLowerCase();
  if (isGroupScope && group?.items?.length) {
    for (const it of group.items) {
      const entry = nextByItem[it.id];
      if (!entry?.entities) continue;
      nextByItem[it.id] = {
        ...entry,
        entities: entry.entities.filter((e) => (e.source || "").trim().toLowerCase() !== srcLower),
      };
    }
  } else {
    nextByItem[itemId] = {
      ...cur,
      entities: (cur.entities || []).filter((e) => e.id !== entityId),
    };
  }

  const nextTagCommitsByGroup = appendCommitsToMap(
    state.translateState.tagCommitsByGroup,
    group?.id || "",
    group?.id
      ? [
          {
            id: `tc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
            groupId: group.id,
            action: "delete",
            timestamp: Date.now(),
            source: ent.source,
            target: ent.target,
            categoryId: ent.categoryId,
            scope: isGroupScope ? "group" : "chapter",
            summary: `ย้าย Tag ลงถังขยะ${isGroupScope ? " (ทั้งกลุ่ม)" : ""}`,
            diffs: [{ field: "คำแปล", text: `${ent.source} → ${ent.target} (ลบแล้ว)` }],
            traitDelta: "",
            skillDelta: "",
            refItemId: itemId,
            refParaIdx: findParaIdxForEntity(cur.sourceText, ent.source, ent.aliases, null),
            refQuote: ent.source,
            beforeSnapshot: buildEntitySnapshot(ent),
            afterSnapshot: null,
          },
        ]
      : []
  );

  setState({
    trash: [trashEntry, ...purgeExpiredList(state.trash)],
    translateState: {
      ...state.translateState,
      tagCommitsByGroup: nextTagCommitsByGroup,
      byItem: nextByItem,
    },
  });
  return trashEntry.trashId;
}

export function globalRenameEntity(sourceWord, newTarget, refItemId = null) {
  const target = (newTarget || "").trim();
  const srcLower = (sourceWord || "").trim().toLowerCase();
  if (!srcLower || !target) return 0;

  const group = refItemId ? findGroupForItem(state, refItemId) : getActiveGroup(state);
  const groupItemIds = (group?.items || []).map((i) => i.id);
  const nextByItem = { ...state.translateState.byItem };
  let updatedCount = 0;
  let templateEnt = null;
  let prevTarget = "";

  for (const id of groupItemIds) {
    const entry = nextByItem[id];
    const hit = entry?.entities?.find((e) => (e.source || "").toLowerCase() === srcLower);
    if (hit && !templateEnt) {
      templateEnt = structuredClone(hit);
      prevTarget = hit.target;
    }
  }
  if (!templateEnt) return 0;

  for (const id of groupItemIds) {
    const entry = getTranslateItemData(state, id);
    const entities = [...(entry.entities || [])];
    const idx = entities.findIndex((e) => (e.source || "").toLowerCase() === srcLower);
    if (idx >= 0) {
      if (entities[idx].target !== target || entities[idx].scope !== "group") {
        entities[idx] = { ...entities[idx], target, scope: "group" };
        nextByItem[id] = { ...entry, entities };
        updatedCount += 1;
      }
    } else {
      entities.push({
        ...structuredClone(templateEnt),
        id: `ent_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        target,
        scope: "group",
      });
      nextByItem[id] = { ...entry, entities };
      updatedCount += 1;
    }
  }

  if (updatedCount > 0) {
    const anchorItem = refItemId || getActiveItem(state)?.id || groupItemIds[0] || "";
    const anchorData = getTranslateItemData(state, anchorItem);
    const nextTagCommitsByGroup = appendCommitsToMap(
      state.translateState.tagCommitsByGroup,
      group?.id || "",
      group?.id
        ? [
            {
              id: `tc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
              groupId: group.id,
              action: "rename",
              timestamp: Date.now(),
              source: templateEnt.source,
              target,
              categoryId: templateEnt.categoryId,
              scope: "group",
              summary: `Global Rename ทั้งเรื่อง (${updatedCount} ตอน)`,
              diffs: [{ field: "คำแปล", text: `${prevTarget} → ${target}` }],
              traitDelta: "",
              skillDelta: "",
              refItemId: anchorItem,
              refParaIdx: findParaIdxForEntity(anchorData.sourceText, templateEnt.source, templateEnt.aliases, null),
              refQuote: templateEnt.source,
              beforeSnapshot: buildEntitySnapshot(templateEnt),
              afterSnapshot: buildEntitySnapshot({ ...templateEnt, target, scope: "group" }),
            },
          ]
        : []
    );
    setState({
      translateState: {
        ...state.translateState,
        tagCommitsByGroup: nextTagCommitsByGroup,
        byItem: nextByItem,
      },
    });
  }
  return updatedCount;
}

function findGroupForItem(s = state, itemId) {
  const groups = s.modes?.translate?.groups || [];
  if (itemId) {
    for (const g of groups) {
      if ((g.items || []).some((it) => it.id === itemId)) return g;
    }
  }
  return getActiveGroup(s);
}

export function getGroupOrderedItems(s = state, itemId) {
  const group = findGroupForItem(s, itemId);
  const items = group?.items || [];
  const targetId = itemId || getActiveItem(s)?.id || "";
  const currentIndex = items.findIndex((it) => it.id === targetId);
  return { groupId: group?.id || "", items, currentIndex };
}

export function resolveCharacterAtChapter(s = state, itemId, entity) {
  if (!entity) {
    return {
      positive: [],
      negative: [],
      removed: [],
      formattedStyle: "",
      positiveSkills: [],
      negativeSkills: [],
      activeMilestones: [],
      allMilestones: [],
    };
  }
  const { items, currentIndex } = getGroupOrderedItems(s, itemId);
  const itemMetaMap = new Map();
  items.forEach((it, idx) => itemMetaMap.set(it.id, { idx, code: it.code || it.id, title: it.title || "" }));

  const rawMilestones = Array.isArray(entity.milestones) ? entity.milestones : [];
  const annotated = rawMilestones
    .map((m) => {
      const meta = itemMetaMap.get(m.fromItemId);
      const refMeta = itemMetaMap.get(m.refItemId || m.fromItemId);
      const msIndex = meta ? meta.idx : -1;
      const isActive = currentIndex >= 0 && msIndex >= 0 && msIndex <= currentIndex;
      return {
        ...m,
        msIndex,
        chapterCode: meta?.code || m.fromItemId || "?",
        chapterTitle: meta?.title || "",
        refChapterCode: refMeta?.code || meta?.code || m.refItemId || m.fromItemId || "?",
        isActive,
      };
    })
    .sort((a, b) => {
      if (a.msIndex === -1 && b.msIndex === -1) return 0;
      if (a.msIndex === -1) return 1;
      if (b.msIndex === -1) return -1;
      return a.msIndex - b.msIndex;
    });

  const activeMilestones = annotated.filter((m) => m.isActive);
  let traitSeed = entity.defaultStyle || "";
  let traitDeltas = [];
  for (const m of activeMilestones) {
    if (m.afterStyle !== undefined && m.afterStyle !== null && m.afterStyle !== "") {
      traitSeed = m.afterStyle;
      traitDeltas = [];
    } else if (m.traitDelta) {
      traitDeltas.push(m.traitDelta);
    }
  }
  const traitResolved = resolveTraitFormula(traitSeed, traitDeltas);
  const skillResolved = resolveTraitFormula(
    "",
    activeMilestones.map((m) => m.skillDelta || "")
  );

  return {
    positive: traitResolved.positive,
    negative: traitResolved.negative,
    removed: traitResolved.removed,
    formattedStyle: traitResolved.formatted,
    positiveSkills: skillResolved.positive,
    negativeSkills: skillResolved.negative,
    activeMilestones,
    allMilestones: annotated,
  };
}

function syncCharacterMilestonesInGroup(itemId, sourceKey, nextMilestones) {
  const { items } = getGroupOrderedItems(state, itemId);
  const targetIds = items.length > 0 ? items.map((i) => i.id) : [itemId];
  const nextByItem = { ...state.translateState.byItem };
  let changed = false;
  for (const id of targetIds) {
    const entry = nextByItem[id];
    if (!entry?.entities) continue;
    let entryChanged = false;
    const nextEntities = entry.entities.map((e) => {
      if (e.categoryId !== "char") return e;
      if (String(e.source || "").trim().toLowerCase() !== sourceKey) return e;
      entryChanged = true;
      return { ...e, milestones: structuredClone(nextMilestones) };
    });
    if (entryChanged) {
      nextByItem[id] = { ...entry, entities: nextEntities };
      changed = true;
    }
  }
  if (changed) {
    setState({ translateState: { ...state.translateState, byItem: nextByItem } });
  }
}

export function upsertEntityMilestone(itemId, entityId, milestone) {
  const cur = getTranslateItemData(state, itemId);
  const ent = (cur.entities || []).find((e) => e.id === entityId);
  if (!ent) return null;
  const fromItemId = (milestone.fromItemId || itemId || "").trim();
  if (!fromItemId) return null;
  const beforeSnapshot = buildEntitySnapshot(ent);
  const entry = {
    id: milestone.id || `ms_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    fromItemId,
    direction: ["growth", "regression", "shift"].includes(milestone.direction) ? milestone.direction : "growth",
    domain: ["trait", "skill", "both"].includes(milestone.domain) ? milestone.domain : "trait",
    traitDelta: String(milestone.traitDelta || "").trim(),
    skillDelta: String(milestone.skillDelta || "").trim(),
    trigger: String(milestone.trigger || "").trim(),
    ...(milestone.afterStyle ? { afterStyle: String(milestone.afterStyle).trim() } : {}),
    ...(milestone.autoGit ? { autoGit: true } : {}),
    refItemId: String(milestone.refItemId || fromItemId).trim(),
    refParaIdx: Number.isInteger(milestone.refParaIdx) ? milestone.refParaIdx : null,
    refQuote: String(milestone.refQuote || "").trim(),
  };
  const existing = Array.isArray(ent.milestones) ? [...ent.milestones] : [];
  const idx = existing.findIndex((m) => m.id === entry.id);
  if (idx >= 0) existing[idx] = entry;
  else existing.push(entry);
  const sourceKey = String(ent.source || "").trim().toLowerCase();
  syncCharacterMilestonesInGroup(itemId, sourceKey, existing);
  const { groupId, items } = getGroupOrderedItems(state, itemId);
  const chCode = items.find((it) => it.id === fromItemId)?.code || fromItemId;
  if (groupId) {
    const deltaSummary = [entry.traitDelta, entry.skillDelta].filter(Boolean).join(" · ") || entry.trigger || "-";
    setState({
      translateState: {
        ...state.translateState,
        tagCommitsByGroup: appendCommitsToMap(state.translateState.tagCommitsByGroup, groupId, [
          {
            id: `tc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
            groupId,
            action: "milestone",
            timestamp: Date.now(),
            source: ent.source,
            target: ent.target,
            categoryId: ent.categoryId,
            scope: ent.scope === "chapter" ? "chapter" : "group",
            summary: `${idx >= 0 ? "แก้ไข" : "บันทึก"}จุดเปลี่ยนตั้งแต่ ${chCode}`,
            diffs: [{ field: "จุดเปลี่ยน", text: deltaSummary }],
            traitDelta: entry.traitDelta,
            skillDelta: entry.skillDelta,
            refItemId: entry.refItemId || fromItemId,
            refParaIdx: entry.refParaIdx,
            refQuote: entry.refQuote || entry.trigger || ent.source,
            beforeSnapshot,
            afterSnapshot: buildEntitySnapshot({ ...ent, milestones: existing }),
          },
        ]),
      },
    });
  }
  return entry;
}

export function deleteEntityMilestone(itemId, entityId, milestoneId) {
  const cur = getTranslateItemData(state, itemId);
  const ent = (cur.entities || []).find((e) => e.id === entityId);
  if (!ent) return;
  const beforeSnapshot = buildEntitySnapshot(ent);
  const removed = (Array.isArray(ent.milestones) ? ent.milestones : []).find((m) => m.id === milestoneId);
  const nextMilestones = (Array.isArray(ent.milestones) ? ent.milestones : []).filter((m) => m.id !== milestoneId);
  const sourceKey = String(ent.source || "").trim().toLowerCase();
  syncCharacterMilestonesInGroup(itemId, sourceKey, nextMilestones);
  const { groupId, items } = getGroupOrderedItems(state, itemId);
  if (groupId && removed) {
    const chCode = items.find((it) => it.id === removed.fromItemId)?.code || removed.fromItemId;
    setState({
      translateState: {
        ...state.translateState,
        tagCommitsByGroup: appendCommitsToMap(state.translateState.tagCommitsByGroup, groupId, [
          {
            id: `tc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
            groupId,
            action: "milestone",
            timestamp: Date.now(),
            source: ent.source,
            target: ent.target,
            categoryId: ent.categoryId,
            scope: ent.scope === "chapter" ? "chapter" : "group",
            summary: `ลบจุดเปลี่ยนตั้งแต่ ${chCode}`,
            diffs: [{ field: "ลบจุดเปลี่ยน", text: [removed.traitDelta, removed.skillDelta, removed.trigger].filter(Boolean).join(" · ") || chCode }],
            traitDelta: removed.traitDelta || "",
            skillDelta: removed.skillDelta || "",
            refItemId: removed.fromItemId || itemId,
            refParaIdx: removed.refParaIdx ?? null,
            refQuote: removed.refQuote || removed.trigger || ent.source,
            beforeSnapshot,
            afterSnapshot: buildEntitySnapshot({ ...ent, milestones: nextMilestones }),
          },
        ]),
      },
    });
  }
}

export function getRelationMilestonesForPair(s = state, itemId, speaker, listener) {
  const sp = String(speaker || "").trim().toLowerCase();
  const li = String(listener || "").trim().toLowerCase();
  if (!sp || !li) return [];
  const { groupId, items, currentIndex } = getGroupOrderedItems(s, itemId);
  if (!groupId) return [];
  const list = s.translateState?.relationTimelinesByGroup?.[groupId] || [];
  const itemMetaMap = new Map();
  items.forEach((it, idx) => itemMetaMap.set(it.id, { idx, code: it.code || it.id, title: it.title || "" }));

  return list
    .filter((m) => (m.speaker || "").trim().toLowerCase() === sp && (m.listener || "").trim().toLowerCase() === li)
    .map((m) => {
      const meta = itemMetaMap.get(m.fromItemId);
      const refMeta = itemMetaMap.get(m.refItemId || m.fromItemId);
      const msIndex = meta ? meta.idx : -1;
      const isActive = currentIndex >= 0 && msIndex >= 0 && msIndex <= currentIndex;
      return {
        ...m,
        msIndex,
        chapterCode: meta?.code || m.fromItemId || "?",
        chapterTitle: meta?.title || "",
        refChapterCode: refMeta?.code || meta?.code || m.refItemId || m.fromItemId || "?",
        isActive,
      };
    })
    .sort((a, b) => {
      if (a.msIndex === -1 && b.msIndex === -1) return 0;
      if (a.msIndex === -1) return 1;
      if (b.msIndex === -1) return -1;
      return a.msIndex - b.msIndex;
    });
}

function findParaIdxForQuote(sourceText, quote, fallbackParaIdx = null) {
  const q = String(quote || "").trim().toLowerCase();
  if (q && sourceText) {
    const paras = splitParagraphs(sourceText);
    const hit = paras.findIndex((p) => p.toLowerCase().includes(q));
    if (hit >= 0) return hit;
    const shortQ = q.slice(0, 32);
    if (shortQ.length >= 6) {
      const hitShort = paras.findIndex((p) => p.toLowerCase().includes(shortQ));
      if (hitShort >= 0) return hitShort;
    }
  }
  return Number.isInteger(fallbackParaIdx) && fallbackParaIdx >= 0 ? fallbackParaIdx : null;
}

function comparePairSocialState(prev, next) {
  const clean = (v) => String(v || "").trim();
  const diffParts = [];
  if (clean(prev?.relation) !== clean(next?.relation)) {
    diffParts.push(`บริบท: ${clean(prev?.relation) || "-"} → ${clean(next?.relation) || "-"}`);
  }
  if (clean(prev?.selfPronoun) !== clean(next?.selfPronoun)) {
    diffParts.push(`แทนตัว: ${clean(prev?.selfPronoun) || "อัตโนมัติ"} → ${clean(next?.selfPronoun) || "อัตโนมัติ"}`);
  }
  if (clean(prev?.addressTerm) !== clean(next?.addressTerm)) {
    diffParts.push(`เรียก: ${clean(prev?.addressTerm) || "อัตโนมัติ"} → ${clean(next?.addressTerm) || "อัตโนมัติ"}`);
  }
  if (clean(prev?.particle) !== clean(next?.particle)) {
    diffParts.push(`หางเสียง: ${clean(prev?.particle) || "อัตโนมัติ"} → ${clean(next?.particle) || "อัตโนมัติ"}`);
  }
  const styleDiff = computeTraitDelta(prev?.speechStyle || "", next?.speechStyle || "");
  if (!styleDiff.isSame) {
    diffParts.push(`หมวก: ${styleDiff.deltaFormatted || "ปรับปรุง"}`);
  }
  return {
    isSame: diffParts.length === 0,
    styleDelta: styleDiff.deltaFormatted,
    diffParts,
  };
}

export function syncPairGitCommit(itemId, card, options = {}) {
  const { amendHead = false, refParaIdx = null } = options || {};
  const speaker = String(card?.speaker || "").trim();
  const listener = String(card?.listener || "").trim();
  if (
    !speaker ||
    !listener ||
    speaker === "?" ||
    listener === "?" ||
    speaker === "ตัวละคร A" ||
    listener === "ตัวละคร B"
  ) {
    return null;
  }
  const groupOrder = getGroupOrderedItems(state, itemId);
  if (!groupOrder.groupId) return null;

  const itemData = getTranslateItemData(state, itemId);
  const paraIdx = findParaIdxForQuote(itemData.sourceText, card.quote, refParaIdx);
  const refQuote = String(card.quote || "").trim().slice(0, 160);
  const relTimeline = getRelationMilestonesForPair(state, itemId, speaker, listener);
  const priorActive = relTimeline.filter((m) => m.isActive && m.fromItemId !== itemId);
  const prevHead = priorActive[priorActive.length - 1] || null;
  const sameChapterCommit = relTimeline.find((m) => m.fromItemId === itemId) || null;

  const presets = state.translateState?.relationPresets || DEFAULT_RELATION_PRESETS;
  const matchedPreset = presets.find((p) => (p.label || "").trim().toLowerCase() === String(card.relation || "").trim().toLowerCase()) || null;
  const styleAddOn = matchedPreset
    ? computeTraitDelta(matchedPreset.style || "", card.speechStyle || "").deltaFormatted
    : formatTraitTokens(parseTraitTokens(card.speechStyle || ""));
  const spEnt = findCharacterEntity(state, itemId, speaker);
  const speakerCoreSnapshot = spEnt ? resolveCharacterAtChapter(state, itemId, spEnt).formattedStyle : "";

  if (amendHead && prevHead) {
    upsertRelationMilestone(itemId, {
      ...prevHead,
      id: prevHead.id,
      speaker,
      listener,
      gender: card.gender || prevHead.gender || "ไม่ระบุ",
      fromItemId: prevHead.fromItemId,
      relation: card.relation || "",
      selfPronoun: card.selfPronoun || "",
      addressTerm: card.addressTerm || "",
      particle: card.particle || "",
      speechStyle: card.speechStyle || "",
      basePreset: matchedPreset?.label || "",
      presetDefaultStyle: matchedPreset?.style || "",
      styleAddOn,
      speakerCoreSnapshot,
    });
    if (sameChapterCommit?.autoGit) {
      deleteRelationMilestone(itemId, sameChapterCommit.id);
    }
    return { action: "amended", chapterCode: prevHead.chapterCode };
  }

  if (prevHead) {
    const cmp = comparePairSocialState(prevHead, card);
    if (cmp.isSame) {
      if (sameChapterCommit?.autoGit) {
        deleteRelationMilestone(itemId, sameChapterCommit.id);
      }
      return { action: "unchanged", chapterCode: prevHead.chapterCode };
    }
    upsertRelationMilestone(itemId, {
      id: sameChapterCommit?.id,
      speaker,
      listener,
      gender: card.gender || "ไม่ระบุ",
      fromItemId: itemId,
      direction: sameChapterCommit?.direction || "shift",
      relation: card.relation || "",
      selfPronoun: card.selfPronoun || "",
      addressTerm: card.addressTerm || "",
      particle: card.particle || "",
      speechStyle: card.speechStyle || "",
      trigger: sameChapterCommit?.trigger || "",
      isInitial: false,
      autoGit: true,
      basePreset: matchedPreset?.label || "",
      presetDefaultStyle: matchedPreset?.style || "",
      styleAddOn,
      speakerCoreSnapshot,
      styleDelta: cmp.styleDelta,
      diffSummary: cmp.diffParts.join(" · "),
      refItemId: itemId,
      refParaIdx: paraIdx,
      refQuote,
    });
    return {
      action: sameChapterCommit ? "updated_commit" : "created_commit",
      diffSummary: cmp.diffParts.join(" · "),
    };
  }

  upsertRelationMilestone(itemId, {
    id: sameChapterCommit?.id,
    speaker,
    listener,
    gender: card.gender || "ไม่ระบุ",
    fromItemId: itemId,
    direction: sameChapterCommit?.direction || "shift",
    relation: card.relation || "",
    selfPronoun: card.selfPronoun || "",
    addressTerm: card.addressTerm || "",
    particle: card.particle || "",
    speechStyle: card.speechStyle || "",
    trigger: sameChapterCommit?.trigger || "",
    isInitial: true,
    autoGit: true,
    basePreset: matchedPreset?.label || "",
    presetDefaultStyle: matchedPreset?.style || "",
    styleAddOn,
    speakerCoreSnapshot,
    styleDelta: "",
    diffSummary: "ตั้งค่าเริ่มต้นคู่นี้",
    refItemId: itemId,
    refParaIdx: paraIdx,
    refQuote,
  });
  return { action: sameChapterCommit ? "updated_initial" : "created_initial" };
}

export function upsertRelationMilestone(itemId, milestone) {
  const { groupId, items } = getGroupOrderedItems(state, itemId);
  if (!groupId) return null;
  const speaker = String(milestone.speaker || "").trim();
  const listener = String(milestone.listener || "").trim();
  const fromItemId = String(milestone.fromItemId || itemId || "").trim();
  if (!speaker || !listener || !fromItemId) return null;

  const presets = state.translateState?.relationPresets || DEFAULT_RELATION_PRESETS;
  const matchedPreset = presets.find((p) => (p.label || "").trim().toLowerCase() === String(milestone.relation || "").trim().toLowerCase()) || null;
  const styleAddOn =
    milestone.styleAddOn !== undefined
      ? String(milestone.styleAddOn || "").trim()
      : matchedPreset
        ? computeTraitDelta(matchedPreset.style || "", milestone.speechStyle || "").deltaFormatted
        : formatTraitTokens(parseTraitTokens(milestone.speechStyle || ""));

  const allByGroup = { ...(state.translateState?.relationTimelinesByGroup || {}) };
  const list = [...(allByGroup[groupId] || [])];
  const prevIdx = milestone.id ? list.findIndex((m) => m.id === milestone.id) : -1;
  const prevEntry = prevIdx >= 0 ? list[prevIdx] : null;

  let diffSummary = milestone.diffSummary !== undefined ? String(milestone.diffSummary || "").trim() : prevEntry?.diffSummary || "";
  let styleDelta = milestone.styleDelta !== undefined ? String(milestone.styleDelta || "").trim() : prevEntry?.styleDelta || "";
  let isInitial = milestone.isInitial !== undefined ? Boolean(milestone.isInitial) : Boolean(prevEntry?.isInitial);
  if (!diffSummary) {
    const orderIdx = items.findIndex((it) => it.id === fromItemId);
    const prior = list
      .filter((m) => m.id !== milestone.id && (m.speaker || "").trim().toLowerCase() === speaker.toLowerCase() && (m.listener || "").trim().toLowerCase() === listener.toLowerCase())
      .map((m) => ({ m, idx: items.findIndex((it) => it.id === m.fromItemId) }))
      .filter((x) => x.idx >= 0 && orderIdx >= 0 && x.idx < orderIdx)
      .sort((a, b) => a.idx - b.idx);
    if (prior.length > 0) {
      const cmp = comparePairSocialState(prior[prior.length - 1].m, milestone);
      diffSummary = cmp.diffParts.join(" · ");
      styleDelta = cmp.styleDelta;
      isInitial = false;
    } else {
      diffSummary = "ตั้งค่าเริ่มต้นคู่นี้";
      isInitial = true;
    }
  }

  const entry = {
    id: milestone.id || `rms_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    speaker,
    listener,
    gender: String(milestone.gender || "ไม่ระบุ").trim() || "ไม่ระบุ",
    fromItemId,
    direction: ["growth", "regression", "shift"].includes(milestone.direction) ? milestone.direction : "shift",
    relation: String(milestone.relation || "").trim(),
    selfPronoun: String(milestone.selfPronoun || "").trim(),
    addressTerm: String(milestone.addressTerm || "").trim(),
    particle: String(milestone.particle || "").trim(),
    speechStyle: String(milestone.speechStyle || "").trim(),
    trigger: String(milestone.trigger || "").trim(),
    isInitial,
    autoGit: Boolean(milestone.autoGit ?? prevEntry?.autoGit ?? false),
    basePreset: milestone.basePreset !== undefined ? String(milestone.basePreset || "").trim() : matchedPreset?.label || "",
    presetDefaultStyle:
      milestone.presetDefaultStyle !== undefined
        ? String(milestone.presetDefaultStyle || "").trim()
        : matchedPreset?.style || "",
    styleAddOn,
    speakerCoreSnapshot:
      milestone.speakerCoreSnapshot !== undefined
        ? String(milestone.speakerCoreSnapshot || "").trim()
        : prevEntry?.speakerCoreSnapshot || "",
    styleDelta,
    diffSummary,
    refItemId: String(milestone.refItemId || prevEntry?.refItemId || fromItemId).trim(),
    refParaIdx: Number.isInteger(milestone.refParaIdx)
      ? milestone.refParaIdx
      : Number.isInteger(prevEntry?.refParaIdx)
        ? prevEntry.refParaIdx
        : null,
    refQuote: String(milestone.refQuote !== undefined ? milestone.refQuote : prevEntry?.refQuote || "").trim(),
  };
  if (prevIdx >= 0) list[prevIdx] = entry;
  else list.push(entry);
  allByGroup[groupId] = list;
  setState({
    translateState: {
      ...state.translateState,
      relationTimelinesByGroup: allByGroup,
    },
  });
  return entry;
}

export function deleteRelationMilestone(itemId, milestoneId) {
  const { groupId } = getGroupOrderedItems(state, itemId);
  if (!groupId) return;
  const allByGroup = { ...(state.translateState?.relationTimelinesByGroup || {}) };
  allByGroup[groupId] = (allByGroup[groupId] || []).filter((m) => m.id !== milestoneId);
  setState({
    translateState: {
      ...state.translateState,
      relationTimelinesByGroup: allByGroup,
    },
  });
}

export function getAllGroupRelationTimelines(s = state, itemId) {
  const { groupId, items, currentIndex } = getGroupOrderedItems(s, itemId);
  if (!groupId) return { groupId: "", items: [], currentIndex: -1, milestones: [], pairs: [] };
  const rawList = s.translateState?.relationTimelinesByGroup?.[groupId] || [];
  const itemMetaMap = new Map();
  items.forEach((it, idx) => itemMetaMap.set(it.id, { idx, code: it.code || it.id, title: it.title || "" }));

  const milestones = rawList
    .map((m) => {
      const meta = itemMetaMap.get(m.fromItemId);
      const refMeta = itemMetaMap.get(m.refItemId || m.fromItemId);
      const msIndex = meta ? meta.idx : -1;
      const isActive = currentIndex >= 0 && msIndex >= 0 && msIndex <= currentIndex;
      return {
        ...m,
        msIndex,
        chapterCode: meta?.code || m.fromItemId || "?",
        chapterTitle: meta?.title || "",
        refChapterCode: refMeta?.code || meta?.code || m.refItemId || m.fromItemId || "?",
        isActive,
      };
    })
    .sort((a, b) => {
      if (a.msIndex === -1 && b.msIndex === -1) return 0;
      if (a.msIndex === -1) return 1;
      if (b.msIndex === -1) return -1;
      return a.msIndex - b.msIndex;
    });

  const pairMap = new Map();
  for (const m of milestones) {
    const pairKey = `${(m.speaker || "").trim().toLowerCase()}::${(m.listener || "").trim().toLowerCase()}`;
    if (!pairMap.has(pairKey)) {
      pairMap.set(pairKey, {
        pairKey,
        speaker: m.speaker,
        listener: m.listener,
        milestones: [],
        activeLatest: null,
      });
    }
    const bucket = pairMap.get(pairKey);
    bucket.milestones.push(m);
    if (m.isActive) bucket.activeLatest = m;
  }

  return {
    groupId,
    items,
    currentIndex,
    milestones,
    pairs: [...pairMap.values()],
  };
}

export function getAllGroupCharacterTimelines(s = state, itemId) {
  const { groupId, items, currentIndex } = getGroupOrderedItems(s, itemId);
  if (!groupId) return { groupId: "", items: [], currentIndex: -1, characters: [], totalMilestones: 0 };
  const charMap = new Map();
  const orderedIds = [
    ...(itemId ? [itemId] : []),
    ...items.map((it) => it.id).filter((id) => id !== itemId),
  ];
  for (const id of orderedIds) {
    const entry = s.translateState?.byItem?.[id];
    for (const ent of entry?.entities || []) {
      if (ent.categoryId !== "char") continue;
      const key = String(ent.source || "").trim().toLowerCase();
      if (!key) continue;
      const prev = charMap.get(key);
      const entMs = Array.isArray(ent.milestones) ? ent.milestones.length : 0;
      const prevMs = Array.isArray(prev?.entity?.milestones) ? prev.entity.milestones.length : 0;
      if (!prev || entMs > prevMs) {
        charMap.set(key, { entity: ent, ownerItemId: id });
      }
    }
  }
  let totalMilestones = 0;
  const characters = [...charMap.values()].map(({ entity, ownerItemId }) => {
    const resolved = resolveCharacterAtChapter(s, itemId, entity);
    totalMilestones += resolved.allMilestones.length;
    return { entity, ownerItemId, resolved };
  });
  characters.sort((a, b) => b.resolved.allMilestones.length - a.resolved.allMilestones.length);
  return { groupId, items, currentIndex, characters, totalMilestones };
}

export function buildEffectiveDialogues(s = state, itemId, chapterDialogues = []) {
  const base = Array.isArray(chapterDialogues) ? [...chapterDialogues] : [];
  const { pairs } = getAllGroupRelationTimelines(s, itemId);
  const existingRulePairs = new Set(
    base
      .filter((d) => !String(d.quote || "").trim())
      .map((d) => `${(d.speaker || "").trim().toLowerCase()}::${(d.listener || "").trim().toLowerCase()}`)
  );
  for (const pair of pairs) {
    const active = pair.activeLatest;
    if (!active || existingRulePairs.has(pair.pairKey)) continue;
    base.push({
      id: `grp_rule_${active.id}`,
      quote: "",
      speaker: active.speaker,
      listener: active.listener,
      gender: active.gender || "ไม่ระบุ",
      relation: active.relation || "",
      speechStyle: active.speechStyle || "",
      selfPronoun: active.selfPronoun || "",
      addressTerm: active.addressTerm || "",
      particle: active.particle || "",
      isGroupRule: true,
    });
  }
  return base;
}

export function findBookDialogueProfile(s = state, speaker, listener, itemId = null) {
  const sp = String(speaker || "").trim().toLowerCase();
  const li = String(listener || "").trim().toLowerCase();
  if (!sp || !li) return null;
  const targetItemId = itemId || getActiveItem(s)?.id || "";
  const relTimeline = getRelationMilestonesForPair(s, targetItemId, speaker, listener);
  const activeRel = relTimeline.filter((m) => m.isActive);
  if (activeRel.length > 0) {
    const latest = activeRel[activeRel.length - 1];
    return {
      milestoneId: latest.id,
      fromItemId: latest.fromItemId,
      gender: latest.gender || "ไม่ระบุ",
      relation: latest.relation || "",
      selfPronoun: latest.selfPronoun || "",
      addressTerm: latest.addressTerm || "",
      particle: latest.particle || "",
      speechStyle: latest.speechStyle || "",
      basePreset: latest.basePreset || "",
      styleAddOn: latest.styleAddOn || "",
      fromMilestone: true,
      chapterCode: latest.chapterCode,
    };
  }
  const group = findGroupForItem(s, targetItemId);
  const itemIds = (group?.items || []).map((i) => i.id);
  for (const id of itemIds) {
    const entry = s.translateState?.byItem?.[id];
    for (const d of entry?.dialogues || []) {
      if ((d.speaker || "").trim().toLowerCase() === sp && (d.listener || "").trim().toLowerCase() === li) {
        const chCode = (group?.items || []).find((i) => i.id === id)?.code || id;
        return {
          gender: d.gender || "ไม่ระบุ",
          relation: d.relation || "",
          selfPronoun: d.selfPronoun || "",
          addressTerm: d.addressTerm || "",
          particle: d.particle || "",
          speechStyle: d.speechStyle || "",
          chapterCode: chCode,
        };
      }
    }
  }
  return null;
}

export function getBookDialogueSuggestions(s = state) {
  return {
    relations: s.translateState?.relationPresets || DEFAULT_RELATION_PRESETS,
    speechStyles: s.translateState?.speechStylePresets || DEFAULT_SPEECH_STYLE_PRESETS,
  };
}

export function upsertRelationPreset({ id, label, self = "", addr = "", particle = "", gender = "ไม่ระบุ", style = "" }, { silent = false } = {}) {
  const cleanLabel = String(label || "").trim();
  if (!cleanLabel) return null;
  const list = [...(state.translateState?.relationPresets || DEFAULT_RELATION_PRESETS)];
  const idx = id
    ? list.findIndex((p) => p.id === id)
    : list.findIndex((p) => (p.label || "").trim().toLowerCase() === cleanLabel.toLowerCase());

  const entry = {
    id: idx >= 0 ? list[idx].id : `rel_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    label: cleanLabel,
    self: String(self || "").trim(),
    addr: String(addr || "").trim(),
    particle: String(particle || "").trim(),
    gender: String(gender || "ไม่ระบุ").trim() || "ไม่ระบุ",
    style: String(style || "").trim(),
    isCustom: idx >= 0 ? Boolean(list[idx].isCustom) : true,
  };
  if (idx >= 0) list[idx] = entry;
  else list.unshift(entry);
  setState(
    {
      translateState: {
        ...state.translateState,
        relationPresets: list,
      },
    },
    { notifyListeners: !silent }
  );
  return entry;
}

export function deleteRelationPreset(presetId, { silent = false } = {}) {
  const list = (state.translateState?.relationPresets || DEFAULT_RELATION_PRESETS).filter((p) => p.id !== presetId);
  setState(
    {
      translateState: {
        ...state.translateState,
        relationPresets: list,
      },
    },
    { notifyListeners: !silent }
  );
}

export function upsertSpeechStylePreset({ id, label, desc = "" }, { silent = false } = {}) {
  const cleanLabel = String(label || "").trim();
  if (!cleanLabel) return null;
  const list = [...(state.translateState?.speechStylePresets || DEFAULT_SPEECH_STYLE_PRESETS)];
  const idx = id
    ? list.findIndex((p) => p.id === id)
    : list.findIndex((p) => (p.label || "").trim().toLowerCase() === cleanLabel.toLowerCase());

  const entry = {
    id: idx >= 0 ? list[idx].id : `sty_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
    label: cleanLabel,
    desc: String(desc || "").trim(),
    isCustom: idx >= 0 ? Boolean(list[idx].isCustom) : true,
  };
  if (idx >= 0) list[idx] = entry;
  else list.unshift(entry);
  setState(
    {
      translateState: {
        ...state.translateState,
        speechStylePresets: list,
      },
    },
    { notifyListeners: !silent }
  );
  return entry;
}

export function deleteSpeechStylePreset(presetId, { silent = false } = {}) {
  const list = (state.translateState?.speechStylePresets || DEFAULT_SPEECH_STYLE_PRESETS).filter((p) => p.id !== presetId);
  setState(
    {
      translateState: {
        ...state.translateState,
        speechStylePresets: list,
      },
    },
    { notifyListeners: !silent }
  );
}

export function resetDefaultDialoguePresets() {
  const curRel = state.translateState?.relationPresets || [];
  const curSty = state.translateState?.speechStylePresets || [];
  const relIds = new Set(curRel.map((p) => p.id));
  const styIds = new Set(curSty.map((p) => p.id));
  const nextRel = [...curRel, ...DEFAULT_RELATION_PRESETS.filter((p) => !relIds.has(p.id)).map((p) => structuredClone(p))];
  const nextSty = [...curSty, ...DEFAULT_SPEECH_STYLE_PRESETS.filter((p) => !styIds.has(p.id)).map((p) => structuredClone(p))];
  setState({
    translateState: {
      ...state.translateState,
      relationPresets: nextRel,
      speechStylePresets: nextSty,
    },
  });
}

export function getBookCharacterTags(s = state, itemId) {
  const seen = new Set();
  const out = [];
  const pushFrom = (id) => {
    const entry = s.translateState?.byItem?.[id];
    for (const e of entry?.entities || []) {
      if (e.categoryId !== "char") continue;
      const key = String(e.source || "").trim().toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      out.push(e);
    }
  };
  if (itemId) pushFrom(itemId);
  const group = itemId ? findGroupForItem(s, itemId) : getActiveGroup(s);
  for (const it of group?.items || []) {
    if (it.id !== itemId) pushFrom(it.id);
  }
  return out;
}

export function findCharacterEntity(s = state, itemId, name) {
  const key = String(name || "").trim().toLowerCase();
  if (!key) return null;
  const chars = getBookCharacterTags(s, itemId);
  return (
    chars.find((e) => {
      if ((e.source || "").trim().toLowerCase() === key) return true;
      if ((e.target || "").trim().toLowerCase() === key) return true;
      const aliases = String(e.aliases || "")
        .split(",")
        .map((a) => a.trim().toLowerCase())
        .filter(Boolean);
      return aliases.includes(key);
    }) || null
  );
}

export function addDialogueCard(itemId, initial = {}, options = {}) {
  const speaker = String(initial.speaker ?? "").trim();
  const listener = String(initial.listener ?? "").trim();
  const hasRealNames = Boolean(speaker && listener);
  const saved = hasRealNames ? findBookDialogueProfile(state, speaker, listener, itemId) : null;
  const charEnt = speaker ? findCharacterEntity(state, itemId, speaker) : null;
  const resolvedGender =
    initial.gender && initial.gender !== "ไม่ระบุ"
      ? initial.gender
      : charEnt?.gender && charEnt.gender !== "ไม่ระบุ"
        ? charEnt.gender
        : saved?.gender || "ไม่ระบุ";
  const newId = `dlg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
  const card = {
    id: newId,
    quote: String(initial.quote ?? "").trim(),
    speaker,
    listener,
    gender: resolvedGender.trim(),
    relation: (initial.relation || saved?.relation || "").trim(),
    speechStyle: (initial.speechStyle ?? saved?.speechStyle ?? "").trim(),
    selfPronoun: (initial.selfPronoun ?? saved?.selfPronoun ?? "").trim(),
    addressTerm: (initial.addressTerm ?? saved?.addressTerm ?? "").trim(),
    particle: (initial.particle ?? saved?.particle ?? "").trim(),
  };
  patchTranslateItem(itemId, (data) => ({
    ...data,
    dialogues: [...(data.dialogues || []), card],
  }));
  if (hasRealNames && initial.skipGitSync !== true) {
    syncPairGitCommit(itemId, card, options);
  }
  return newId;
}

export function updateDialogueCard(itemId, cardId, patch, options = {}) {
  let updatedCard = null;
  patchTranslateItem(itemId, (data) => ({
    ...data,
    dialogues: (data.dialogues || []).map((d) => {
      if (d.id !== cardId) return d;
      updatedCard = { ...d, ...patch };
      return updatedCard;
    }),
  }));
  if (updatedCard && options.skipGitSync !== true) {
    syncPairGitCommit(itemId, updatedCard, options);
  }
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
  const translatedParas = srcParas.map((p) => replaceEntitiesSinglePass(p, matcher));

  const aiRawText = translatedParas.join("\n\n");
  const prevFinal = data.finalText || "";
  const nextHistory =
    prevFinal && prevFinal !== aiRawText ? [...(data.history || []).slice(-9), prevFinal] : data.history || [];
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

let activeScanAbort = null;

export function cancelScanStream() {
  if (activeScanAbort) {
    activeScanAbort.abort();
    activeScanAbort = null;
  }
  const job = state.scanJob;
  if (job && job.status === "running") {
    setState(
      {
        aiBusy: false,
        scanJob: {
          ...job,
          status: "cancelled",
          failedOffset: job.completedCount || 0,
        },
      },
      { persist: false }
    );
  }
}

export function clearScanJob() {
  if (state.scanJob?.status === "running") return;
  setState({ scanJob: null }, { persist: false });
}

function mergeScannedBatchIntoItem(
  itemId,
  rawEntities,
  rawDialogues,
  { rawEnrichments = [], modelLabel = "", fallbackParaIdx = null, notifyListeners = true, reason = "state" } = {}
) {
  const curData = getTranslateItemData(state, itemId);
  const existingMap = new Map();
  for (const e of curData.entities || []) {
    const key = String(e.source || "").trim().toLowerCase();
    if (key && !existingMap.has(key)) existingMap.set(key, e);
  }
  const existingSources = new Set(existingMap.keys());
  const enrichCandidates = [];

  const newEntities = [];
  for (const e of Array.isArray(rawEntities) ? rawEntities : []) {
    if (!e?.source || !e?.target) continue;
    const src = String(e.source).trim();
    const key = src.toLowerCase();
    if (existingSources.has(key)) {
      if (existingMap.has(key)) enrichCandidates.push(e);
      continue;
    }
    existingSources.add(key);
    const catId = e.categoryId || "char";
    newEntities.push({
      id: `ent_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
      source: src,
      target: String(e.target).trim(),
      categoryId: catId,
      gender: catId === "char" ? e.gender || "ไม่ระบุ" : "",
      defaultStyle: catId === "char" ? e.defaultStyle || "" : "",
      ...(catId === "char"
        ? {
            defaultSelfPronoun: e.defaultSelfPronoun || "",
            defaultParticle: e.defaultParticle || "",
            preferences: e.preferences || "",
            milestones: [],
          }
        : {}),
      note: e.note || "",
      aliases: "",
      caseSensitive: false,
      scope: "group",
    });
  }

  for (const e of Array.isArray(rawEnrichments) ? rawEnrichments : []) {
    if (e?.source) enrichCandidates.push(e);
  }

  // Fill ONLY blank/unspecified fields on existing character tags (never overwrite existing traits/values)
  const enrichedPatches = [];
  const enrichedSeen = new Set();
  for (const cand of enrichCandidates) {
    const key = String(cand?.source || "").trim().toLowerCase();
    if (!key || enrichedSeen.has(key)) continue;
    const prevEnt = existingMap.get(key);
    if (!prevEnt || prevEnt.categoryId !== "char") continue;
    const patch = {};
    const diffs = [];
    const curG = String(prevEnt.gender || "").trim();
    const incG = String(cand.gender || "").trim();
    if ((!curG || curG === "ไม่ระบุ") && incG && incG !== "ไม่ระบุ") {
      patch.gender = incG;
      diffs.push({ field: "เพศ", text: `ไม่ระบุ → ${incG}` });
    }
    const fieldLabels = [
      ["defaultStyle", "แก่นนิสัย"],
      ["defaultSelfPronoun", "แทนตัวประจำ"],
      ["defaultParticle", "หางเสียงประจำ"],
      ["preferences", "รสนิยม"],
      ["note", "บริบท"],
    ];
    for (const [fKey, fLabel] of fieldLabels) {
      const curVal = String(prevEnt[fKey] || "").trim();
      const incVal = String(cand[fKey] || "").trim();
      if (!curVal && incVal) {
        patch[fKey] = incVal;
        diffs.push({ field: fLabel, text: `(ว่าง) → ${incVal}` });
      }
    }
    if (diffs.length > 0) {
      enrichedSeen.add(key);
      const updatedEnt = { ...prevEnt, ...patch };
      enrichedPatches.push({ key, prevEnt, updatedEnt, patch, diffs });
    }
  }

  const existingQuotes = new Set((curData.dialogues || []).map((d) => (d.quote || "").trim().toLowerCase()));
  const newDialogues = (Array.isArray(rawDialogues) ? rawDialogues : [])
    .filter((d) => d?.quote && !existingQuotes.has(String(d.quote).trim().toLowerCase()))
    .map((d) => {
      const quote = String(d.quote).trim();
      existingQuotes.add(quote.toLowerCase());
      const speaker = String(d.speaker || "?").trim() || "?";
      const listener = String(d.listener || "?").trim() || "?";
      const enrichedSp = enrichedPatches.find((ep) => ep.key === speaker.toLowerCase())?.updatedEnt;
      const charEnt = enrichedSp || (speaker !== "?" ? findCharacterEntity(state, itemId, speaker) : null);
      const savedProf = speaker !== "?" && listener !== "?" ? findBookDialogueProfile(state, speaker, listener, itemId) : null;
      const rawGender = String(d.gender || "ไม่ระบุ").trim();
      const gender =
        rawGender && rawGender !== "ไม่ระบุ"
          ? rawGender
          : charEnt?.gender && charEnt.gender !== "ไม่ระบุ"
            ? charEnt.gender
            : savedProf?.gender || "ไม่ระบุ";
      return {
        id: `dlg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
        quote,
        speaker,
        listener,
        gender,
        relation: String(d.relation || savedProf?.relation || "").trim(),
        speechStyle: String(d.speechStyle ?? savedProf?.speechStyle ?? "").trim(),
        selfPronoun: String(d.selfPronoun ?? savedProf?.selfPronoun ?? "").trim(),
        addressTerm: String(d.addressTerm ?? savedProf?.addressTerm ?? "").trim(),
        particle: String(d.particle ?? savedProf?.particle ?? "").trim(),
      };
    });

  if (newEntities.length === 0 && enrichedPatches.length === 0 && newDialogues.length === 0) {
    return { addedEntities: 0, enrichedEntities: 0, addedDialogues: 0, changedNeedles: [] };
  }

  const changedNeedleSet = new Set();
  for (const e of newEntities) {
    const k = String(e.source || "").trim().toLowerCase();
    if (k) changedNeedleSet.add(k);
  }
  for (const ep of enrichedPatches) {
    const k = String(ep.prevEnt.source || "").trim().toLowerCase();
    if (k) changedNeedleSet.add(k);
    for (const alias of String(ep.prevEnt.aliases || "").split(",")) {
      const ak = alias.trim().toLowerCase();
      if (ak) changedNeedleSet.add(ak);
    }
  }
  for (const d of newDialogues) {
    const qk = String(d.quote || "").trim().toLowerCase();
    if (qk) changedNeedleSet.add(qk);
  }
  const changedNeedles = [...changedNeedleSet];

  const scanGroup = findGroupForItem(state, itemId);
  const nextByItem = { ...state.translateState.byItem };
  const targetIds = scanGroup?.items?.length ? scanGroup.items.map((i) => i.id) : [itemId];
  const groupEnrichMap = new Map(
    enrichedPatches.filter((ep) => ep.prevEnt.scope !== "chapter").map((ep) => [ep.key, ep.patch])
  );
  const localEnrichMap = new Map(enrichedPatches.map((ep) => [ep.key, ep.patch]));

  for (const tid of targetIds) {
    const cur = getTranslateItemData(state, tid);
    const eMap = tid === itemId ? localEnrichMap : groupEnrichMap;
    const baseEntities = (cur.entities || []).map((e) => {
      const patch = eMap.get(String(e.source || "").trim().toLowerCase());
      return patch ? { ...e, ...patch } : e;
    });
    if (tid === itemId) {
      nextByItem[tid] = {
        ...cur,
        entities: [...baseEntities, ...newEntities],
        dialogues: [...(cur.dialogues || []), ...newDialogues],
      };
    } else {
      const curSrc = new Set(baseEntities.map((e) => (e.source || "").toLowerCase()));
      const toAdd = newEntities
        .filter((e) => !curSrc.has(e.source.toLowerCase()))
        .map((e) => ({ ...structuredClone(e), id: `ent_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}` }));
      if (toAdd.length > 0 || baseEntities.some((e, i) => e !== (cur.entities || [])[i])) {
        nextByItem[tid] = { ...cur, entities: [...baseEntities, ...toAdd] };
      }
    }
  }

  const newCommits = scanGroup?.id
    ? [
        ...enrichedPatches.map((ep, i) => ({
          id: `tc_${Date.now().toString(36)}_enr_${i}_${Math.random().toString(36).slice(2, 5)}`,
          groupId: scanGroup.id,
          action: "ai_scan",
          timestamp: Date.now(),
          source: ep.prevEnt.source,
          target: ep.prevEnt.target,
          categoryId: ep.prevEnt.categoryId,
          scope: ep.prevEnt.scope === "chapter" ? "chapter" : "group",
          summary: `AI เติมข้อมูลตัวละครที่ขาด (${ep.diffs.map((d) => d.field).join(" · ")})${modelLabel ? ` · ${modelLabel}` : ""}`,
          diffs: ep.diffs,
          traitDelta: ep.patch.defaultStyle || "",
          skillDelta: "",
          refItemId: itemId,
          refParaIdx: findParaIdxForEntity(curData.sourceText, ep.prevEnt.source, ep.prevEnt.aliases, fallbackParaIdx),
          refQuote: ep.prevEnt.source,
          beforeSnapshot: buildEntitySnapshot(ep.prevEnt),
          afterSnapshot: buildEntitySnapshot(ep.updatedEnt),
        })),
        ...newEntities.map((e, i) => ({
          id: `tc_${Date.now().toString(36)}_scan_${i}_${Math.random().toString(36).slice(2, 5)}`,
          groupId: scanGroup.id,
          action: "ai_scan",
          timestamp: Date.now(),
          source: e.source,
          target: e.target,
          categoryId: e.categoryId,
          scope: e.scope === "chapter" ? "chapter" : "group",
          summary: `AI สแกนเพิ่ม Tag ใหม่${modelLabel ? ` (${modelLabel})` : ""}`,
          diffs: [
            { field: "คำแปล", text: `${e.source} → ${e.target}` },
            ...(e.note ? [{ field: "บริบท", text: e.note }] : []),
          ],
          traitDelta: e.defaultStyle || "",
          skillDelta: "",
          refItemId: itemId,
          refParaIdx: findParaIdxForEntity(curData.sourceText, e.source, e.aliases, fallbackParaIdx),
          refQuote: e.source,
          beforeSnapshot: null,
          afterSnapshot: buildEntitySnapshot(e),
        })),
      ]
    : [];

  setState(
    {
      translateState: {
        ...state.translateState,
        tagCommitsByGroup: appendCommitsToMap(state.translateState.tagCommitsByGroup, scanGroup?.id || "", newCommits),
        byItem: nextByItem,
      },
    },
    { notifyListeners, reason }
  );
  return {
    addedEntities: newEntities.length,
    enrichedEntities: enrichedPatches.length,
    addedDialogues: newDialogues.length,
    changedNeedles,
  };
}

function extractDemoScanCandidates(srcParas, chunkIndices, curEntities, curDialogues) {
  const existingQuotes = new Set((curDialogues || []).map((d) => (d.quote || "").trim().toLowerCase()));
  const chars = (curEntities || []).filter((e) => e.categoryId === "char" && e.source);
  const dialogues = [];
  const enrichments = [];
  const enrichedKeys = new Set();
  const quoteRe = /["“]([^"”]{8,220})["”]|「([^」]{6,220})」/g;

  for (const idx of chunkIndices) {
    const pText = srcParas[idx] || "";
    if (!pText) continue;
    const pLow = pText.toLowerCase();
    for (const c of chars) {
      const cKey = c.source.toLowerCase();
      if (enrichedKeys.has(cKey)) continue;
      if (!pLow.includes(cKey)) continue;
      const g = String(c.gender || "").trim();
      if (!g || g === "ไม่ระบุ") {
        let inferred = "";
        if (/\b(she|her|sister|girl|woman)\b/i.test(pText)) inferred = "หญิง";
        else if (/\b(he|his|brother|boy|man)\b/i.test(pText)) inferred = "ชาย";
        if (inferred) {
          enrichedKeys.add(cKey);
          enrichments.push({ source: c.source, target: c.target, categoryId: "char", gender: inferred });
        }
      }
    }
    let m;
    quoteRe.lastIndex = 0;
    while ((m = quoteRe.exec(pText)) !== null) {
      const quote = (m[1] || m[2] || "").trim();
      const qKey = quote.toLowerCase();
      if (!quote || existingQuotes.has(qKey)) continue;
      existingQuotes.add(qKey);
      const mentioned = chars.filter((c) => pLow.includes(c.source.toLowerCase()));
      const speaker = mentioned[0]?.source || "?";
      const listener = mentioned[1]?.source || "?";
      dialogues.push({
        quote,
        speaker,
        listener,
        gender: mentioned[0]?.gender || "ไม่ระบุ",
        relation: "",
        speechStyle: "",
        selfPronoun: "",
        addressTerm: "",
        particle: "",
      });
    }
  }
  return { entities: [], enrichments, dialogues };
}

export async function runAutoScan(itemId, { paraIndices = null, resume = false } = {}) {
  if (state.aiBusy || state.scanningPara) {
    return { ok: false, message: "⏳ กำลังประมวลผลอยู่ กรุณารอสักครู่หรือกดยกเลิกก่อน" };
  }
  const data = getTranslateItemData(state, itemId);
  const srcParas = splitParagraphs(data.sourceText);
  if (!srcParas.length) {
    return { ok: false, message: "⚠️ กรุณาวางข้อความต้นฉบับก่อนสแกนครับ" };
  }

  const prevJob = state.scanJob;
  const canResume =
    resume &&
    prevJob &&
    prevJob.itemId === itemId &&
    Array.isArray(prevJob.paraIndices) &&
    prevJob.failedOffset > 0 &&
    prevJob.failedOffset < prevJob.paraIndices.length;

  let targetIndices;
  let isSubset = false;
  if (canResume) {
    targetIndices = [...prevJob.paraIndices];
    isSubset = Boolean(prevJob.isSubset);
  } else if (Array.isArray(paraIndices) && paraIndices.length > 0) {
    targetIndices = [...new Set(paraIndices.map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < srcParas.length))].sort((a, b) => a - b);
    isSubset = true;
  } else {
    targetIndices = srcParas.map((_, i) => i);
    isSubset = false;
  }

  if (targetIndices.length === 0) {
    return { ok: false, message: "⚠️ ไม่พบย่อหน้าที่เลือกสำหรับสแกน" };
  }

  const batchSize = isSubset ? 10 : 12;
  const totalTarget = targetIndices.length;
  const totalBatches = Math.ceil(totalTarget / batchSize);
  const startOffset = canResume ? prevJob.failedOffset : 0;
  let addedEntitiesTotal = canResume ? Number(prevJob.addedEntities || 0) : 0;
  let enrichedEntitiesTotal = canResume ? Number(prevJob.enrichedEntities || 0) : 0;
  let addedDialoguesTotal = canResume ? Number(prevJob.addedDialogues || 0) : 0;

  const abortCtrl = new AbortController();
  activeScanAbort = abortCtrl;
  const isDemo = !isGeminiReady(state);
  const activeModel = isDemo ? "Demo Mode" : state.gemini.model;

  setState(
    {
      aiBusy: true,
      scanJob: {
        itemId,
        status: "running",
        demo: isDemo,
        isSubset,
        model: activeModel,
        paraIndices: targetIndices,
        totalTarget,
        completedCount: startOffset,
        currentBatch: Math.floor(startOffset / batchSize) + 1,
        totalBatches,
        fromPara: targetIndices[startOffset] ?? 0,
        toPara: targetIndices[Math.min(startOffset + batchSize, totalTarget) - 1] ?? 0,
        failedOffset: startOffset,
        addedEntities: addedEntitiesTotal,
        enrichedEntities: enrichedEntitiesTotal,
        addedDialogues: addedDialoguesTotal,
        errorMessage: "",
      },
    },
    { persist: false }
  );

  if (isDemo) {
    try {
      for (let offset = startOffset; offset < totalTarget; offset += batchSize) {
        const chunkIndices = targetIndices.slice(offset, offset + batchSize);
        const batchNum = Math.floor(offset / batchSize) + 1;
        setState(
          {
            scanJob: {
              ...state.scanJob,
              status: "running",
              currentBatch: batchNum,
              fromPara: chunkIndices[0],
              toPara: chunkIndices[chunkIndices.length - 1],
              completedCount: offset,
              failedOffset: offset,
            },
          },
          { persist: false, reason: "stream-scan", meta: { itemId, progressOnly: true } }
        );
        await abortableSleep(140, abortCtrl.signal);
        const fresh = getTranslateItemData(state, itemId);
        const demoRes = extractDemoScanCandidates(srcParas, chunkIndices, fresh.entities, fresh.dialogues);
        const merged = mergeScannedBatchIntoItem(itemId, demoRes.entities, demoRes.dialogues, {
          rawEnrichments: demoRes.enrichments,
          modelLabel: "Demo Scan",
          fallbackParaIdx: chunkIndices[0],
          notifyListeners: false,
        });
        addedEntitiesTotal += merged.addedEntities;
        enrichedEntitiesTotal += merged.enrichedEntities;
        addedDialoguesTotal += merged.addedDialogues;
        setState(
          {
            scanJob: {
              ...state.scanJob,
              completedCount: offset + chunkIndices.length,
              failedOffset: offset + chunkIndices.length,
              addedEntities: addedEntitiesTotal,
              enrichedEntities: enrichedEntitiesTotal,
              addedDialogues: addedDialoguesTotal,
            },
          },
          {
            persist: false,
            reason: "stream-scan",
            meta: {
              itemId,
              progressOnly: merged.changedNeedles.length === 0,
              changedNeedles: merged.changedNeedles,
            },
          }
        );
      }
      const latestData = getTranslateItemData(state, itemId);
      const enrichSuffix = enrichedEntitiesTotal > 0 ? ` · เติมข้อมูลตัวละครที่ขาด ${enrichedEntitiesTotal} ตัว` : "";
      const log =
        addedDialoguesTotal > 0 || addedEntitiesTotal > 0 || enrichedEntitiesTotal > 0
          ? `🧪 [Demo Scan] สแกนครบ ${totalTarget} ย่อหน้า · เพิ่มคำเฉพาะ ${addedEntitiesTotal} คำ${enrichSuffix} และบทพูด ${addedDialoguesTotal} ประโยค`
          : `🧪 [Demo Scan] สแกนครบ ${totalTarget} ย่อหน้า — มี Tag ${(latestData.entities || []).length} คำ และคู่สนทนา ${(latestData.dialogues || []).length} บทพูดอยู่แล้ว (ใส่ Gemini API Key เพื่อสแกนด้วย AI จริง)`;
      const isStillViewing = getActiveItem(state)?.id === itemId;
      setState(
        {
          aiBusy: false,
          scanJob: {
            ...state.scanJob,
            status: "done",
            completedCount: totalTarget,
            failedOffset: totalTarget,
            addedEntities: addedEntitiesTotal,
            enrichedEntities: enrichedEntitiesTotal,
            addedDialogues: addedDialoguesTotal,
            errorMessage: "",
          },
          ...(isStillViewing
            ? {
                translateState: {
                  ...state.translateState,
                  autoCheckLog: log,
                },
              }
            : {}),
        },
        { persist: false }
      );
      return { ok: true, demo: true, addedEntities: addedEntitiesTotal, enrichedEntities: enrichedEntitiesTotal, addedDialogues: addedDialoguesTotal, message: log };
    } catch (err) {
      if (err?.name === "AbortError") {
        const doneCount = state.scanJob?.completedCount ?? startOffset;
        setState(
          {
            aiBusy: false,
            scanJob: {
              ...state.scanJob,
              status: "cancelled",
              failedOffset: doneCount,
            },
          },
          { persist: false }
        );
        return {
          ok: false,
          cancelled: true,
          message: `⏹️ หยุดสแกนชั่วคราวแล้ว (เก็บแล้ว +${addedEntitiesTotal} Tag, +${addedDialoguesTotal} บทพูด · สแกนต่อได้)`,
        };
      }
      setState(
        {
          aiBusy: false,
          scanJob: {
            ...state.scanJob,
            status: "error",
            errorMessage: err?.message || "Unknown error",
          },
        },
        { persist: false }
      );
      return { ok: false, message: `❌ สแกนจำลองไม่สำเร็จ: ${err?.message || err}` };
    } finally {
      if (activeScanAbort === abortCtrl) activeScanAbort = null;
    }
  }

  // Real Gemini SSE Streaming Scan
  const meta = findTranslateItemMeta(itemId);
  let lastFailedOffset = startOffset;
  let lastBatchNum = Math.floor(startOffset / batchSize) + 1;

  try {
    const res = await fetch("/api/translate/scan-stream", {
      method: "POST",
      headers: buildApiHeaders(),
      signal: abortCtrl.signal,
      body: JSON.stringify({
        sourceText: data.sourceText,
        language: meta.groupTag || "AUTO",
        existingEntities: getTranslateItemData(state, itemId).entities || [],
        tagCategories: state.translateState?.tagCategories || [],
        traitCatalog: getTraitCatalogPayload(state),
        paraIndices: isSubset ? targetIndices : null,
        startOffset,
        batchSize,
        batchDelayMs: Number(state.preferences?.batchDelayMs || 0),
        model: state.gemini.model,
      }),
    });
    if (!res.ok) throw new Error(await readApiError(res));
    if (!res.body) throw new Error("เบราว์เซอร์ไม่รองรับ Streaming Response");

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let finalOutcome = null;

    const handleEvent = (ev) => {
      if (!ev || typeof ev !== "object") return;
      if (ev.type === "start") {
        setState(
          {
            scanJob: {
              ...state.scanJob,
              status: "running",
              totalTarget: ev.totalTarget || totalTarget,
              totalBatches: ev.totalBatches || totalBatches,
              model: ev.model || activeModel,
            },
          },
          { persist: false }
        );
      } else if (ev.type === "batch_start") {
        lastFailedOffset = ev.completedCount ?? lastFailedOffset;
        lastBatchNum = ev.batch || lastBatchNum;
        setState(
          {
            scanJob: {
              ...state.scanJob,
              status: "running",
              currentBatch: lastBatchNum,
              totalBatches: ev.totalBatches || totalBatches,
              fromPara: ev.fromPara ?? 0,
              toPara: ev.toPara ?? 0,
              completedCount: ev.completedCount ?? state.scanJob?.completedCount ?? 0,
              failedOffset: lastFailedOffset,
            },
          },
          { persist: false, reason: "stream-scan", meta: { itemId, progressOnly: true } }
        );
      } else if (ev.type === "batch_done") {
        const merged = mergeScannedBatchIntoItem(itemId, ev.entities, ev.dialogues, {
          rawEnrichments: ev.enrichedEntities || [],
          modelLabel: ev.model || activeModel,
          fallbackParaIdx: ev.fromPara ?? null,
          notifyListeners: false,
        });
        addedEntitiesTotal += merged.addedEntities;
        enrichedEntitiesTotal += merged.enrichedEntities;
        addedDialoguesTotal += merged.addedDialogues;
        const doneCount = ev.completedCount ?? (lastFailedOffset + (ev.paraIndices?.length || 0));
        lastFailedOffset = doneCount;
        setState(
          {
            scanJob: {
              ...state.scanJob,
              completedCount: doneCount,
              failedOffset: doneCount,
              addedEntities: addedEntitiesTotal,
              enrichedEntities: enrichedEntitiesTotal,
              addedDialogues: addedDialoguesTotal,
            },
          },
          {
            persist: false,
            reason: "stream-scan",
            meta: {
              itemId,
              progressOnly: merged.changedNeedles.length === 0,
              changedNeedles: merged.changedNeedles,
            },
          }
        );
      } else if (ev.type === "error") {
        const failOff = ev.failedOffset ?? lastFailedOffset;
        setState(
          {
            aiBusy: false,
            scanJob: {
              ...state.scanJob,
              status: "error",
              currentBatch: ev.failedBatch || lastBatchNum,
              completedCount: ev.completedCount ?? state.scanJob?.completedCount ?? 0,
              failedOffset: failOff,
              errorMessage: ev.message || "เกิดข้อผิดพลาดระหว่างสแกน",
            },
          },
          { persist: false }
        );
        finalOutcome = {
          ok: false,
          resumable: failOff > 0 && failOff < totalTarget,
          message: `❌ ${ev.message || "สแกนไม่สำเร็จ"}`,
        };
      } else if (ev.type === "complete") {
        const usedModel = ev.model || activeModel;
        const enrichSuffix = enrichedEntitiesTotal > 0 ? ` · เติมข้อมูลตัวละครที่ขาด ${enrichedEntitiesTotal} ตัว` : "";
        const log = `✅ [${usedModel}] สแกนครบ ${totalTarget} ย่อหน้า · เพิ่มคำเฉพาะใหม่ ${addedEntitiesTotal} คำ${enrichSuffix} และบทพูด ${addedDialoguesTotal} ประโยค`;
        const isStillViewing = getActiveItem(state)?.id === itemId;
        setState(
          {
            aiBusy: false,
            scanJob: {
              ...state.scanJob,
              status: "done",
              completedCount: totalTarget,
              failedOffset: totalTarget,
              addedEntities: addedEntitiesTotal,
              enrichedEntities: enrichedEntitiesTotal,
              addedDialogues: addedDialoguesTotal,
              errorMessage: "",
            },
            ...(isStillViewing
              ? {
                  translateState: {
                    ...state.translateState,
                    autoCheckLog: log,
                  },
                }
              : {}),
          },
          { persist: false }
        );
        finalOutcome = {
          ok: true,
          demo: false,
          addedEntities: addedEntitiesTotal,
          enrichedEntities: enrichedEntitiesTotal,
          addedDialogues: addedDialoguesTotal,
          message: log,
        };
      }
    };

    const flushBuffer = (rawBuf) => {
      const blocks = rawBuf.split(/\n\n/);
      const tail = blocks.pop() || "";
      for (const block of blocks) {
        const dataLines = block
          .split("\n")
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5).trim());
        if (!dataLines.length) continue;
        try {
          handleEvent(JSON.parse(dataLines.join("\n")));
        } catch {
          // ignore malformed SSE chunk
        }
      }
      return tail;
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = flushBuffer(buffer);
      if (finalOutcome) break;
    }
    if (!finalOutcome && buffer.trim()) {
      flushBuffer(`${buffer}\n\n`);
    }
    if (finalOutcome) return finalOutcome;

    setState(
      {
        aiBusy: false,
        scanJob: {
          ...state.scanJob,
          status: "error",
          failedOffset: lastFailedOffset,
          errorMessage: "การเชื่อมต่อขาดหายก่อนสแกนจบ — กด 'สแกนต่อ' เพื่อทำต่อจากจุดเดิมได้",
        },
      },
      { persist: false }
    );
    return {
      ok: false,
      resumable: lastFailedOffset > 0 && lastFailedOffset < totalTarget,
      message: "⚠️ การเชื่อมต่อขาดหายก่อนสแกนจบ — กดสแกนต่อได้",
    };
  } catch (err) {
    if (err?.name === "AbortError") {
      setState(
        {
          aiBusy: false,
          scanJob: {
            ...state.scanJob,
            status: "cancelled",
            failedOffset: lastFailedOffset,
          },
        },
        { persist: false }
      );
      return {
        ok: false,
        cancelled: true,
        message: `⏹️ หยุดสแกนชั่วคราว (เก็บแล้ว +${addedEntitiesTotal} Tag, +${addedDialoguesTotal} บทพูด)`,
      };
    }
    setState(
      {
        aiBusy: false,
        scanJob: {
          ...state.scanJob,
          status: "error",
          failedOffset: lastFailedOffset,
          errorMessage: err?.message || "Unknown error",
        },
      },
      { persist: false }
    );
    return {
      ok: false,
      resumable: lastFailedOffset > 0 && lastFailedOffset < totalTarget,
      message: `❌ สแกนด้วย Gemini ไม่สำเร็จ: ${err?.message || err}`,
    };
  } finally {
    if (activeScanAbort === abortCtrl) activeScanAbort = null;
  }
}

export async function runScanSingleParagraph(itemId, paraIdx) {
  if (state.aiBusy || state.scanningPara) {
    return { ok: false, message: "⏳ กรุณารอให้งาน AI ปัจจุบันเสร็จก่อนครับ" };
  }
  const data = getTranslateItemData(state, itemId);
  const srcParas = splitParagraphs(data.sourceText);
  if (!Number.isInteger(paraIdx) || paraIdx < 0 || paraIdx >= srcParas.length) {
    return { ok: false, message: `⚠️ ไม่พบข้อความต้นฉบับในย่อหน้า ¶${paraIdx + 1}` };
  }

  setState({ scanningPara: { itemId, paraIdx } }, { persist: false });

  if (!isGeminiReady(state)) {
    try {
      await new Promise((r) => setTimeout(r, 180));
      const fresh = getTranslateItemData(state, itemId);
      const demoRes = extractDemoScanCandidates(srcParas, [paraIdx], fresh.entities, fresh.dialogues);
      const merged = mergeScannedBatchIntoItem(itemId, demoRes.entities, demoRes.dialogues, {
        rawEnrichments: demoRes.enrichments,
        modelLabel: "Demo Scan",
        fallbackParaIdx: paraIdx,
      });
      setState({ scanningPara: null }, { persist: false });
      const enrichSuffix = merged.enrichedEntities > 0 ? ` · เติมข้อมูล ${merged.enrichedEntities} ตัวละคร` : "";
      return {
        ok: true,
        demo: true,
        ...merged,
        message:
          merged.addedDialogues > 0 || merged.addedEntities > 0 || merged.enrichedEntities > 0
            ? `🧪 สแกนย่อหน้า ¶${paraIdx + 1} เพิ่มคำเฉพาะ ${merged.addedEntities} คำ${enrichSuffix} และบทพูด ${merged.addedDialogues} ประโยค (Demo Mode)`
            : `🧪 สแกนย่อหน้า ¶${paraIdx + 1} แล้ว — ไม่พบบทพูดใหม่ที่ยังไม่ถูกติด Tag (ใส่ Gemini API Key เพื่อสแกนคำเฉพาะใหม่ด้วย AI จริง)`,
      };
    } catch (err) {
      setState({ scanningPara: null }, { persist: false });
      return { ok: false, message: `❌ สแกนย่อหน้าไม่สำเร็จ: ${err?.message || err}` };
    }
  }

  const meta = findTranslateItemMeta(itemId);
  try {
    const res = await fetch("/api/translate/scan-stream", {
      method: "POST",
      headers: buildApiHeaders(),
      body: JSON.stringify({
        sourceText: data.sourceText,
        language: meta.groupTag || "AUTO",
        existingEntities: data.entities || [],
        tagCategories: state.translateState?.tagCategories || [],
        traitCatalog: getTraitCatalogPayload(state),
        paraIndices: [paraIdx],
        startOffset: 0,
        model: state.gemini.model,
      }),
    });
    if (!res.ok) throw new Error(await readApiError(res));
    if (!res.body) throw new Error("เบราว์เซอร์ไม่รองรับ Streaming Response");

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let addedEntities = 0;
    let enrichedEntities = 0;
    let addedDialogues = 0;
    let usedModel = state.gemini.model;
    let errMsg = "";

    const handleFrame = (ev) => {
      if (!ev || typeof ev !== "object") return;
      if (ev.type === "start" && ev.model) usedModel = ev.model;
      else if (ev.type === "batch_done") {
        const merged = mergeScannedBatchIntoItem(itemId, ev.entities, ev.dialogues, {
          rawEnrichments: ev.enrichedEntities || [],
          modelLabel: usedModel,
          fallbackParaIdx: paraIdx,
        });
        addedEntities += merged.addedEntities;
        enrichedEntities += merged.enrichedEntities;
        addedDialogues += merged.addedDialogues;
      } else if (ev.type === "error") {
        errMsg = ev.message || "สแกนไม่สำเร็จ";
      }
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split(/\n\n/);
      buffer = blocks.pop() || "";
      for (const block of blocks) {
        const dataLines = block.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim());
        if (!dataLines.length) continue;
        try { handleFrame(JSON.parse(dataLines.join("\n"))); } catch {}
      }
    }
    if (buffer.trim()) {
      const dataLines = buffer.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trim());
      if (dataLines.length) {
        try { handleFrame(JSON.parse(dataLines.join("\n"))); } catch {}
      }
    }

    setState({ scanningPara: null }, { persist: false });
    if (errMsg) {
      return { ok: false, message: `❌ สแกนย่อหน้า ¶${paraIdx + 1} ไม่สำเร็จ: ${errMsg}` };
    }
    const enrichSuffix = enrichedEntities > 0 ? ` · เติมข้อมูล ${enrichedEntities} ตัวละคร` : "";
    return {
      ok: true,
      demo: false,
      addedEntities,
      enrichedEntities,
      addedDialogues,
      message: `✅ [${usedModel}] สแกนย่อหน้า ¶${paraIdx + 1} เสร็จ · เพิ่มคำเฉพาะ ${addedEntities} คำ${enrichSuffix} และบทพูด ${addedDialogues} ประโยค`,
    };
  } catch (err) {
    setState({ scanningPara: null }, { persist: false });
    return { ok: false, message: `❌ สแกนย่อหน้า ¶${paraIdx + 1} ไม่สำเร็จ: ${err?.message || err}` };
  }
}

let activeTranslateAbort = null;
let activeBatchParaAbort = null;

export function cancelBatchParaJob() {
  if (activeBatchParaAbort) {
    activeBatchParaAbort.abort();
    activeBatchParaAbort = null;
  }
  const job = state.batchParaJob;
  if (job && job.status === "running") {
    setState(
      {
        aiBusy: false,
        batchParaJob: null,
      },
      { persist: false }
    );
  }
}

function abortableSleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

async function runBoundedChunks(totalChunks, concurrency, signal, workerFn) {
  const workerCount = Math.max(1, Math.min(concurrency, totalChunks));
  let nextChunk = 0;
  let firstError = null;

  const worker = async () => {
    while (!firstError) {
      const c = nextChunk++;
      if (c >= totalChunks) return;
      if (signal?.aborted) {
        firstError = new DOMException("Aborted", "AbortError");
        return;
      }
      try {
        await workerFn(c);
      } catch (err) {
        if (!firstError) firstError = err;
        return;
      }
    }
  };

  await Promise.all(Array.from({ length: workerCount }, () => worker()));
  if (firstError) throw firstError;
}

function buildResolvedEntities(s, itemId, entities) {
  return (entities || []).map((ent) => {
    if (ent.categoryId !== "char") return ent;
    const res = resolveCharacterAtChapter(s, itemId, ent);
    const resolvedSkills = [
      ...res.positiveSkills.map((sk) => `+${sk}`),
      ...res.negativeSkills.map((sk) => `-${sk}`),
    ].join(" ");
    return {
      ...ent,
      resolvedStyle: res.formattedStyle,
      resolvedSkills,
    };
  });
}

function getTraitCatalogPayload(s) {
  return (s.translateState?.speechStylePresets || DEFAULT_SPEECH_STYLE_PRESETS).map((p) => ({
    label: p.label,
    desc: p.desc || "",
  }));
}

function patchTranslatedParagraph(itemId, paraIdx, newParaText) {
  patchTranslateItem(itemId, (d) => {
    const srcCount = splitParagraphs(d.sourceText).length;
    const baseFinal = splitParagraphs(d.finalText || d.aiRawText || "");
    const baseRaw = splitParagraphs(d.aiRawText || d.finalText || "");
    const targetLen = Math.max(baseFinal.length, baseRaw.length, paraIdx + 1, srcCount);
    while (baseFinal.length < targetLen) baseFinal.push("(ยังไม่แปล)");
    while (baseRaw.length < targetLen) baseRaw.push("(ยังไม่แปล)");
    const prevFull = splitParagraphs(d.finalText || d.aiRawText || "").join("\n\n");
    const cleaned = String(newParaText || "").trim();
    baseFinal[paraIdx] = cleaned || "—";
    baseRaw[paraIdx] = cleaned || "—";
    const nextFinal = baseFinal.join("\n\n");
    const nextRaw = baseRaw.join("\n\n");
    return {
      ...d,
      history: prevFull && prevFull !== nextFinal ? [...(d.history || []).slice(-9), prevFull] : d.history || [],
      redoStack: [],
      aiRawText: nextRaw,
      finalText: nextFinal,
    };
  });
}

export function cancelTranslateStream() {
  if (activeTranslateAbort) {
    activeTranslateAbort.abort();
    activeTranslateAbort = null;
  }
  const job = state.translateJob;
  if (job && job.status === "running") {
    setState(
      {
        aiBusy: false,
        translateJob: {
          ...job,
          status: "cancelled",
          failedStartIndex: job.completedParas || 0,
        },
      },
      { persist: false }
    );
  }
}

export function clearTranslateJob() {
  if (state.translateJob?.status === "running") return;
  setState({ translateJob: null }, { persist: false });
}

export async function runTranslate(itemId, { resume = false } = {}) {
  if (state.aiBusy) return { ok: false, message: "⏳ กำลังประมวลผลอยู่ กรุณารอสักครู่หรือกดยกเลิกก่อน" };
  const data = getTranslateItemData(state, itemId);
  const srcParas = splitParagraphs(data.sourceText);
  if (!srcParas.length) {
    return { ok: false, message: "⚠️ กรุณาวางข้อความต้นฉบับก่อนกดแปลครับ" };
  }

  const totalParas = srcParas.length;
  const batchSize = [5, 10, 15].includes(Number(state.preferences?.translateBatchSize))
    ? Number(state.preferences.translateBatchSize)
    : 10;
  const batchDelayMs = Number(state.preferences?.batchDelayMs || 0);
  const styleRule = String(state.preferences?.globalStyleRule || "").trim();
  const totalBatches = Math.ceil(totalParas / batchSize);
  const prevJob = state.translateJob;
  const canResume =
    resume &&
    prevJob &&
    prevJob.itemId === itemId &&
    prevJob.failedStartIndex > 0 &&
    prevJob.failedStartIndex < totalParas;
  const startIndex = canResume ? prevJob.failedStartIndex : 0;

  // Save pre-translation text ONCE on a fresh run so Undo works cleanly
  const prevFinal = data.finalText || "";
  if (startIndex === 0 && prevFinal.trim()) {
    patchTranslateItem(itemId, (d) => ({
      ...d,
      history: [...(d.history || []).slice(-9), prevFinal],
      redoStack: [],
    }));
  }

  const existingParas = startIndex > 0 ? splitParagraphs(data.aiRawText || data.finalText || "") : [];
  const workingParas = startIndex > 0 ? existingParas.slice(0, startIndex) : [];
  while (workingParas.length < startIndex) workingParas.push("(ยังไม่แปล)");

  const abortCtrl = new AbortController();
  activeTranslateAbort = abortCtrl;
  const isDemo = !isGeminiReady(state);
  const activeModel = isDemo ? "Demo Mode" : state.gemini.model;

  setState(
    {
      aiBusy: true,
      translateJob: {
        itemId,
        status: "running",
        demo: isDemo,
        model: activeModel,
        totalParas,
        completedParas: workingParas.length,
        currentBatch: Math.floor(startIndex / batchSize) + 1,
        totalBatches,
        fromPara: startIndex,
        toPara: Math.min(startIndex + batchSize, totalParas) - 1,
        failedStartIndex: startIndex,
        errorMessage: "",
      },
    },
    { persist: false }
  );

  if (isDemo) {
    try {
      const matcher = buildEntityMatcher(data.entities);
      for (let start = startIndex; start < totalParas; start += batchSize) {
        const end = Math.min(start + batchSize, totalParas);
        const batchNum = Math.floor(start / batchSize) + 1;
        setState(
          {
            translateJob: {
              ...state.translateJob,
              status: "running",
              currentBatch: batchNum,
              fromPara: start,
              toPara: end - 1,
              completedParas: workingParas.length,
              failedStartIndex: start,
            },
          },
          { persist: false, reason: "stream-translate", meta: { itemId, progressOnly: true } }
        );
        await abortableSleep(140, abortCtrl.signal);
        const batchOut = srcParas.slice(start, end).map((p) => replaceEntitiesSinglePass(p, matcher));
        workingParas.push(...batchOut);
        const partialText = workingParas.join("\n\n");
        patchTranslateItem(
          itemId,
          (d) => ({
            ...d,
            aiRawText: partialText,
            finalText: partialText,
          }),
          { notifyListeners: false }
        );
        setState(
          {
            translateJob: {
              ...state.translateJob,
              completedParas: workingParas.length,
              failedStartIndex: workingParas.length,
            },
          },
          {
            persist: false,
            reason: "stream-translate",
            meta: { itemId, progressOnly: false, fromPara: start, toPara: end - 1 },
          }
        );
      }
      const report = `🧪 แปลจำลองเสร็จ ${totalParas} ย่อหน้า (Demo Mode) · ใส่ Gemini API Key เพื่อแปลจริงด้วย AI · Regex Guard ล็อกชื่อเฉพาะ ${(data.entities || []).length} คำ`;
      patchTranslateItem(itemId, (d) => ({
        ...d,
        regexReport: report,
      }));
      setState(
        {
          aiBusy: false,
          translateJob: {
            ...state.translateJob,
            status: "done",
            completedParas: totalParas,
            failedStartIndex: totalParas,
            errorMessage: "",
          },
        },
        { persist: false }
      );
      return { ok: true, demo: true, hadPreviousFinal: Boolean(startIndex === 0 && prevFinal.trim()), message: report };
    } catch (err) {
      if (err?.name === "AbortError") {
        setState(
          {
            aiBusy: false,
            translateJob: {
              ...state.translateJob,
              status: "cancelled",
              completedParas: workingParas.length,
              failedStartIndex: workingParas.length,
            },
          },
          { persist: false }
        );
        return {
          ok: false,
          cancelled: true,
          message: `⏹️ หยุดแปลชั่วคราวแล้ว (เก็บแล้ว ${workingParas.length}/${totalParas} ย่อหน้า)`,
        };
      }
      setState(
        {
          aiBusy: false,
          translateJob: {
            ...state.translateJob,
            status: "error",
            completedParas: workingParas.length,
            failedStartIndex: workingParas.length,
            errorMessage: err?.message || "Unknown error",
          },
        },
        { persist: false }
      );
      return { ok: false, message: `❌ แปลจำลองไม่สำเร็จ: ${err?.message || err}` };
    } finally {
      if (activeTranslateAbort === abortCtrl) activeTranslateAbort = null;
    }
  }

  // Real Gemini SSE Streaming Mode
  const meta = findTranslateItemMeta(itemId);
  const resolvedEntities = buildResolvedEntities(state, itemId, data.entities);
  const traitCatalog = getTraitCatalogPayload(state);
  let lastBatchFailedStart = startIndex;
  let lastBatchNum = Math.floor(startIndex / batchSize) + 1;

  try {
    const res = await fetch("/api/translate/run-stream", {
      method: "POST",
      headers: buildApiHeaders(),
      signal: abortCtrl.signal,
      body: JSON.stringify({
        sourceText: data.sourceText,
        language: meta.groupTag || "AUTO",
        entities: resolvedEntities,
        dialogues: buildEffectiveDialogues(state, itemId, data.dialogues || []),
        traitCatalog,
        styleRule,
        batchSize,
        batchDelayMs,
        model: state.gemini.model,
        startIndex,
        existingTranslated: workingParas,
      }),
    });
    if (!res.ok) throw new Error(await readApiError(res));
    if (!res.body) throw new Error("เบราว์เซอร์ไม่รองรับ Streaming Response");

    const reader = res.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";
    let finalOutcome = null;

    const handleEvent = (ev) => {
      if (!ev || typeof ev !== "object") return;
      if (ev.type === "start") {
        setState(
          {
            translateJob: {
              ...state.translateJob,
              status: "running",
              totalParas: ev.totalParas || totalParas,
              totalBatches: ev.totalBatches || totalBatches,
              model: ev.model || activeModel,
            },
          },
          { persist: false }
        );
      } else if (ev.type === "batch_start") {
        lastBatchFailedStart = ev.fromPara ?? workingParas.length;
        lastBatchNum = ev.batch || lastBatchNum;
        setState(
          {
            translateJob: {
              ...state.translateJob,
              status: "running",
              currentBatch: lastBatchNum,
              totalBatches: ev.totalBatches || totalBatches,
              fromPara: ev.fromPara ?? 0,
              toPara: ev.toPara ?? 0,
              completedParas: ev.completedParas ?? workingParas.length,
              failedStartIndex: lastBatchFailedStart,
            },
          },
          { persist: false, reason: "stream-translate", meta: { itemId, progressOnly: true } }
        );
      } else if (ev.type === "batch_done") {
        const fromIdx = Number(ev.fromPara || 0);
        const batchParas = Array.isArray(ev.paragraphs) ? ev.paragraphs : [];
        for (let i = 0; i < batchParas.length; i++) {
          workingParas[fromIdx + i] = batchParas[i];
        }
        const toIdx = batchParas.length > 0 ? fromIdx + batchParas.length - 1 : fromIdx;
        lastBatchFailedStart = workingParas.length;
        const partialText = workingParas.join("\n\n");
        patchTranslateItem(
          itemId,
          (d) => ({
            ...d,
            aiRawText: partialText,
            finalText: partialText,
          }),
          { notifyListeners: false }
        );
        setState(
          {
            translateJob: {
              ...state.translateJob,
              completedParas: workingParas.length,
              failedStartIndex: workingParas.length,
            },
          },
          {
            persist: false,
            reason: "stream-translate",
            meta: { itemId, progressOnly: batchParas.length === 0, fromPara: fromIdx, toPara: toIdx },
          }
        );
      } else if (ev.type === "error") {
        const failIdx = ev.failedStartIndex ?? lastBatchFailedStart;
        setState(
          {
            aiBusy: false,
            translateJob: {
              ...state.translateJob,
              status: "error",
              currentBatch: ev.failedBatch || lastBatchNum,
              completedParas: workingParas.length,
              failedStartIndex: failIdx,
              errorMessage: ev.message || "เกิดข้อผิดพลาดระหว่างแปล",
            },
          },
          { persist: false }
        );
        finalOutcome = {
          ok: false,
          resumable: failIdx > 0 && failIdx < totalParas,
          message: `❌ ${ev.message || "แปลไม่สำเร็จ"}`,
        };
      } else if (ev.type === "complete") {
        const aiRawText = ev.aiRawText || workingParas.join("\n\n");
        patchTranslateItem(itemId, (d) => ({
          ...d,
          aiRawText,
          finalText: aiRawText,
          regexReport: ev.regexReport || "",
        }));
        updateItemStatusMeta(itemId, "draft", "แปลร่างแล้ว");
        setState(
          {
            aiBusy: false,
            translateJob: {
              ...state.translateJob,
              status: "done",
              completedParas: totalParas,
              failedStartIndex: totalParas,
              errorMessage: "",
            },
          },
          { persist: false }
        );
        finalOutcome = {
          ok: true,
          demo: false,
          hadPreviousFinal: Boolean(startIndex === 0 && prevFinal && prevFinal !== aiRawText),
          message: ev.regexReport || "✅ แปลเสร็จเรียบร้อยแล้ว",
        };
      }
    };

    const flushBuffer = (rawBuf) => {
      const blocks = rawBuf.split(/\n\n/);
      const tail = blocks.pop() || "";
      for (const block of blocks) {
        const dataLines = block
          .split("\n")
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5).trim());
        if (!dataLines.length) continue;
        try {
          handleEvent(JSON.parse(dataLines.join("\n")));
        } catch {
          // ignore malformed event frames
        }
      }
      return tail;
    };

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      buffer = flushBuffer(buffer);
      if (finalOutcome) break;
    }
    if (!finalOutcome && buffer.trim()) {
      flushBuffer(`${buffer}\n\n`);
    }
    if (finalOutcome) return finalOutcome;

    // Stream closed unexpectedly before complete/error
    setState(
      {
        aiBusy: false,
        translateJob: {
          ...state.translateJob,
          status: "error",
          completedParas: workingParas.length,
          failedStartIndex: workingParas.length,
          errorMessage: "การเชื่อมต่อขาดหายก่อนแปลจบตอน — กด 'แปลต่อ' เพื่อทำต่อจากจุดเดิมได้",
        },
      },
      { persist: false }
    );
    return {
      ok: false,
      resumable: workingParas.length > 0 && workingParas.length < totalParas,
      message: "⚠️ การเชื่อมต่อขาดหายก่อนแปลจบตอน — กดแปลต่อได้",
    };
  } catch (err) {
    if (err?.name === "AbortError") {
      setState(
        {
          aiBusy: false,
          translateJob: {
            ...state.translateJob,
            status: "cancelled",
            completedParas: workingParas.length,
            failedStartIndex: workingParas.length,
          },
        },
        { persist: false }
      );
      return {
        ok: false,
        cancelled: true,
        message: `⏹️ หยุดแปลชั่วคราว (บันทึกแล้ว ${workingParas.length}/${totalParas} ย่อหน้า)`,
      };
    }
    setState(
      {
        aiBusy: false,
        translateJob: {
          ...state.translateJob,
          status: "error",
          completedParas: workingParas.length,
          failedStartIndex: workingParas.length,
          errorMessage: err?.message || "Unknown error",
        },
      },
      { persist: false }
    );
    return {
      ok: false,
      resumable: workingParas.length > 0 && workingParas.length < totalParas,
      message: `❌ แปลด้วย Gemini ไม่สำเร็จ: ${err?.message || err}`,
    };
  } finally {
    if (activeTranslateAbort === abortCtrl) activeTranslateAbort = null;
  }
}

export async function runRetranslateParagraph(itemId, paraIdx, { instruction = "" } = {}) {
  if (state.aiBusy || state.retranslatingPara) {
    return { ok: false, message: "⏳ กรุณารอให้งาน AI ปัจจุบันเสร็จก่อนครับ" };
  }
  const data = getTranslateItemData(state, itemId);
  const srcParas = splitParagraphs(data.sourceText);
  const sourcePara = srcParas[paraIdx] || "";
  if (!sourcePara.trim()) {
    return { ok: false, message: `⚠️ ไม่พบข้อความต้นฉบับในย่อหน้า ¶${paraIdx + 1}` };
  }

  setState({ retranslatingPara: { itemId, paraIdx } }, { persist: false });

  if (!isGeminiReady(state)) {
    try {
      await new Promise((r) => setTimeout(r, 220));
      const matcher = buildEntityMatcher(data.entities);
      const out = replaceEntitiesSinglePass(sourcePara, matcher);
      patchTranslatedParagraph(itemId, paraIdx, out);
      setState({ retranslatingPara: null }, { persist: false });
      return {
        ok: true,
        demo: true,
        paraIdx,
        message: `🧪 แปลใหม่ย่อหน้า ¶${paraIdx + 1} แล้ว (Demo Mode · กด Undo ย้อนกลับได้)`,
      };
    } catch (err) {
      setState({ retranslatingPara: null }, { persist: false });
      return { ok: false, message: `❌ แปลใหม่ไม่สำเร็จ: ${err?.message || err}` };
    }
  }

  const meta = findTranslateItemMeta(itemId);
  const resolvedEntities = buildResolvedEntities(state, itemId, data.entities);
  const traitCatalog = getTraitCatalogPayload(state);
  const existingTranslated = splitParagraphs(data.finalText || data.aiRawText || "");
  const prevContext = existingTranslated.slice(Math.max(0, paraIdx - 2), paraIdx).filter(Boolean);
  const nextSourceHint = (srcParas[paraIdx + 1] || "").slice(0, 160);

  try {
    const res = await fetch("/api/translate/retranslate-paragraph", {
      method: "POST",
      headers: buildApiHeaders(),
      body: JSON.stringify({
        sourcePara,
        paraIndex: paraIdx,
        language: meta.groupTag || "AUTO",
        entities: resolvedEntities,
        dialogues: buildEffectiveDialogues(state, itemId, data.dialogues || []),
        traitCatalog,
        prevContext,
        nextSourceHint,
        instruction,
        styleRule: String(state.preferences?.globalStyleRule || "").trim(),
        model: state.gemini.model,
      }),
    });
    if (!res.ok) throw new Error(await readApiError(res));
    const result = await res.json();
    patchTranslatedParagraph(itemId, paraIdx, result.text || "");
    setState({ retranslatingPara: null }, { persist: false });
    return {
      ok: true,
      demo: false,
      paraIdx,
      message: `✅ [${result.model}] แปลย่อหน้า ¶${paraIdx + 1} ใหม่เรียบร้อยแล้ว (กด Undo ย้อนกลับได้)`,
    };
  } catch (err) {
    setState({ retranslatingPara: null }, { persist: false });
    return { ok: false, message: `❌ แปลย่อหน้า ¶${paraIdx + 1} ไม่สำเร็จ: ${err?.message || err}` };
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
        after: before,
        promptLabel: `${label} · Demo Mode`,
      },
    };
  }

  const resolvedEntities = (data.entities || []).map((ent) => {
    if (ent.categoryId !== "char") return ent;
    const res = resolveCharacterAtChapter(state, itemId, ent);
    return {
      ...ent,
      resolvedStyle: res.formattedStyle,
    };
  });
  setState({ aiBusy: true }, { persist: false });
  const polishModel = state.gemini.polishModel || state.gemini.model || "gemini-2.5-flash";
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
        styleRule: String(state.preferences?.globalStyleRule || "").trim(),
        entities: resolvedEntities,
        model: polishModel,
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

export async function runPolishParagraphs(itemId, paraIndices, { tightness, mood, customInstruction }) {
  if (state.aiBusy || state.retranslatingPara || state.batchParaJob?.status === "running") {
    return { ok: false, message: "⏳ กรุณารอให้งาน AI ปัจจุบันเสร็จก่อนครับ" };
  }
  const data = getTranslateItemData(state, itemId);
  const paras = splitParagraphs(data.finalText || data.aiRawText);
  const srcParas = splitParagraphs(data.sourceText);
  const indices = [...new Set((paraIndices || []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < paras.length && paras[n]?.trim()))].sort((a, b) => a - b);
  if (indices.length === 0) {
    return { ok: false, message: "⚠️ ยังไม่มีข้อความในย่อหน้าที่เลือกให้ปรับครับ" };
  }

  const label = (customInstruction || "").trim() || `กระชับ ${tightness}% · อารมณ์ ${mood}%`;
  const CHUNK_SIZE = 6;
  const totalChunks = Math.ceil(indices.length / CHUNK_SIZE);
  const abortCtrl = new AbortController();
  activeBatchParaAbort = abortCtrl;
  const collected = [];

  setState(
    {
      aiBusy: true,
      batchParaJob: {
        itemId,
        mode: "polish",
        status: "running",
        completed: 0,
        total: indices.length,
        currentChunk: 1,
        totalChunks,
      },
    },
    { persist: false }
  );

  try {
    if (!isGeminiReady(state)) {
      for (let c = 0; c < totalChunks; c++) {
        const chunk = indices.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE);
        setState(
          {
            batchParaJob: {
              ...state.batchParaJob,
              currentChunk: c + 1,
              completed: collected.length,
            },
          },
          { persist: false }
        );
        await abortableSleep(140, abortCtrl.signal);
        for (const idx of chunk) {
          const before = paras[idx] || "";
          collected.push({ paraIdx: idx, before, after: before, checked: true });
        }
      }
      setState({ aiBusy: false, batchParaJob: null }, { persist: false });
      return {
        ok: true,
        demo: true,
        pending: {
          mode: "polish",
          promptLabel: `${label} · Demo Mode`,
          items: collected,
        },
      };
    }

    const resolvedEntities = buildResolvedEntities(state, itemId, data.entities);
    const polishModel = state.gemini.polishModel || state.gemini.model || "gemini-2.5-flash";
    const styleRule = String(state.preferences?.globalStyleRule || "").trim();
    const batchDelayMs = Number(state.preferences?.batchDelayMs || 0);
    if (indices.length === 1) {
      const idx = indices[0];
      const before = paras[idx] || "";
      const res = await fetch("/api/translate/polish", {
        method: "POST",
        headers: buildApiHeaders(),
        signal: abortCtrl.signal,
        body: JSON.stringify({
          beforeText: before,
          sourcePara: srcParas[idx] || "",
          tightness,
          mood,
          customInstruction: customInstruction || "",
          styleRule,
          entities: resolvedEntities,
          model: polishModel,
        }),
      });
      if (!res.ok) throw new Error(await readApiError(res));
      const result = await res.json();
      setState({ aiBusy: false, batchParaJob: null }, { persist: false });
      return {
        ok: true,
        demo: false,
        pending: {
          mode: "polish",
          promptLabel: `${label} · ${result.model}`,
          items: [{ paraIdx: idx, before: result.before || before, after: result.after || before, checked: true }],
        },
      };
    }

    let modelUsed = polishModel;
    const concurrency = batchDelayMs > 0 ? 1 : Math.min(2, totalChunks);
    let startedChunks = 0;
    await runBoundedChunks(totalChunks, concurrency, abortCtrl.signal, async (c) => {
      if (concurrency === 1 && c > 0 && batchDelayMs > 0) {
        await abortableSleep(batchDelayMs, abortCtrl.signal);
      }
      const chunk = indices.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE);
      startedChunks += 1;
      if (state.batchParaJob?.status === "running") {
        setState(
          {
            batchParaJob: {
              ...state.batchParaJob,
              currentChunk: Math.min(startedChunks, totalChunks),
              completed: collected.length,
            },
          },
          { persist: false }
        );
      }
      const res = await fetch("/api/translate/polish-batch", {
        method: "POST",
        headers: buildApiHeaders(),
        signal: abortCtrl.signal,
        body: JSON.stringify({
          items: chunk.map((idx) => ({
            paraIndex: idx,
            beforeText: paras[idx] || "",
            sourcePara: srcParas[idx] || "",
          })),
          tightness,
          mood,
          customInstruction: customInstruction || "",
          styleRule,
          entities: resolvedEntities,
          model: polishModel,
        }),
      });
      if (!res.ok) throw new Error(await readApiError(res));
      const result = await res.json();
      modelUsed = result.model || modelUsed;
      for (const r of result.results || []) {
        collected.push({
          paraIdx: Number(r.paraIndex),
          before: r.before ?? paras[r.paraIndex] ?? "",
          after: r.after ?? paras[r.paraIndex] ?? "",
          checked: true,
        });
      }
      if (state.batchParaJob?.status === "running") {
        setState(
          { batchParaJob: { ...state.batchParaJob, completed: collected.length } },
          { persist: false }
        );
      }
    });
    collected.sort((a, b) => a.paraIdx - b.paraIdx);
    setState({ aiBusy: false, batchParaJob: null }, { persist: false });
    return {
      ok: true,
      demo: false,
      pending: {
        mode: "polish",
        promptLabel: `${label} · ${modelUsed}`,
        items: collected,
      },
    };
  } catch (err) {
    collected.sort((a, b) => a.paraIdx - b.paraIdx);
    setState({ aiBusy: false, batchParaJob: null }, { persist: false });
    if (err?.name === "AbortError") {
      if (collected.length > 0) {
        return {
          ok: true,
          cancelled: true,
          pending: {
            mode: "polish",
            promptLabel: `${label} (ทำได้ ${collected.length}/${indices.length})`,
            items: collected,
          },
          message: `⏹️ หยุดแล้ว — แสดงผล ${collected.length}/${indices.length} ย่อหน้าที่เสร็จแล้วให้เลือกนำไปใช้ได้`,
        };
      }
      return { ok: false, cancelled: true, message: "⏹️ ยกเลิกการปรับสำนวนแล้ว" };
    }
    if (collected.length > 0) {
      return {
        ok: true,
        partialError: true,
        pending: {
          mode: "polish",
          promptLabel: `${label} (ทำได้ ${collected.length}/${indices.length})`,
          items: collected,
        },
        message: `⚠️ หยุดกลางคัน (${err?.message || err}) — เก็บผลลัพธ์ ${collected.length}/${indices.length} ย่อหน้าที่เสร็จแล้วไว้ให้ครับ`,
      };
    }
    return { ok: false, message: `❌ ปรับจูนด้วย Gemini ไม่สำเร็จ: ${err?.message || err}` };
  } finally {
    if (activeBatchParaAbort === abortCtrl) activeBatchParaAbort = null;
  }
}

export async function runRetranslateParagraphs(itemId, paraIndices, { instruction = "" } = {}) {
  if (state.aiBusy || state.retranslatingPara || state.batchParaJob?.status === "running") {
    return { ok: false, message: "⏳ กรุณารอให้งาน AI ปัจจุบันเสร็จก่อนครับ" };
  }
  const data = getTranslateItemData(state, itemId);
  const srcParas = splitParagraphs(data.sourceText);
  const curFinalParas = splitParagraphs(data.finalText || data.aiRawText || "");
  const indices = [...new Set((paraIndices || []).map(Number).filter((n) => Number.isInteger(n) && n >= 0 && n < srcParas.length && srcParas[n]?.trim()))].sort((a, b) => a - b);
  if (indices.length === 0) {
    return { ok: false, message: "⚠️ ไม่พบข้อความต้นฉบับในย่อหน้าที่เลือก" };
  }

  const CHUNK_SIZE = 6;
  const totalChunks = Math.ceil(indices.length / CHUNK_SIZE);
  const abortCtrl = new AbortController();
  activeBatchParaAbort = abortCtrl;
  const collected = [];
  const collectedMap = new Map();

  setState(
    {
      aiBusy: true,
      batchParaJob: {
        itemId,
        mode: "retranslate",
        status: "running",
        completed: 0,
        total: indices.length,
        currentChunk: 1,
        totalChunks,
      },
    },
    { persist: false }
  );

  try {
    if (!isGeminiReady(state)) {
      const matcher = buildEntityMatcher(data.entities);
      for (let c = 0; c < totalChunks; c++) {
        const chunk = indices.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE);
        setState(
          { batchParaJob: { ...state.batchParaJob, currentChunk: c + 1, completed: collected.length } },
          { persist: false }
        );
        await abortableSleep(140, abortCtrl.signal);
        for (const idx of chunk) {
          const out = replaceEntitiesSinglePass(srcParas[idx], matcher);
          collected.push({ paraIdx: idx, before: curFinalParas[idx] || "", after: out, checked: true });
          collectedMap.set(idx, out);
        }
      }
      setState({ aiBusy: false, batchParaJob: null }, { persist: false });
      return {
        ok: true,
        demo: true,
        pending: {
          mode: "retranslate",
          promptLabel: "แปลใหม่จากต้นฉบับ · Demo Mode",
          items: collected,
        },
      };
    }

    const meta = findTranslateItemMeta(itemId);
    const resolvedEntities = buildResolvedEntities(state, itemId, data.entities);
    const traitCatalog = getTraitCatalogPayload(state);
    const batchDelayMs = Number(state.preferences?.batchDelayMs || 0);
    let modelUsed = state.gemini.model;
    const concurrency = batchDelayMs > 0 ? 1 : Math.min(2, totalChunks);
    let startedChunks = 0;

    await runBoundedChunks(totalChunks, concurrency, abortCtrl.signal, async (c) => {
      if (concurrency === 1 && c > 0 && batchDelayMs > 0) {
        await abortableSleep(batchDelayMs, abortCtrl.signal);
      }
      const chunk = indices.slice(c * CHUNK_SIZE, (c + 1) * CHUNK_SIZE);
      const firstIdx = chunk[0];
      const lastIdx = chunk[chunk.length - 1];
      const prevContext = [firstIdx - 2, firstIdx - 1]
        .filter((i) => i >= 0)
        .map((i) => collectedMap.get(i) || curFinalParas[i] || "")
        .filter(Boolean);
      const nextSourceHint = (srcParas[lastIdx + 1] || "").slice(0, 160);

      startedChunks += 1;
      if (state.batchParaJob?.status === "running") {
        setState(
          {
            batchParaJob: {
              ...state.batchParaJob,
              currentChunk: Math.min(startedChunks, totalChunks),
              completed: collected.length,
            },
          },
          { persist: false }
        );
      }
      const res = await fetch("/api/translate/retranslate-batch", {
        method: "POST",
        headers: buildApiHeaders(),
        signal: abortCtrl.signal,
        body: JSON.stringify({
          items: chunk.map((idx) => ({ paraIndex: idx, sourcePara: srcParas[idx] })),
          language: meta.groupTag || "AUTO",
          entities: resolvedEntities,
          dialogues: buildEffectiveDialogues(state, itemId, data.dialogues || []),
          traitCatalog,
          prevContext,
          nextSourceHint,
          instruction,
          styleRule: String(state.preferences?.globalStyleRule || "").trim(),
          model: state.gemini.model,
        }),
      });
      if (!res.ok) throw new Error(await readApiError(res));
      const result = await res.json();
      modelUsed = result.model || modelUsed;
      for (const r of result.results || []) {
        const idx = Number(r.paraIndex);
        const text = r.text || "";
        collected.push({ paraIdx: idx, before: curFinalParas[idx] || "", after: text, checked: true });
        collectedMap.set(idx, text);
      }
      if (state.batchParaJob?.status === "running") {
        setState(
          { batchParaJob: { ...state.batchParaJob, completed: collected.length } },
          { persist: false }
        );
      }
    });

    collected.sort((a, b) => a.paraIdx - b.paraIdx);
    setState({ aiBusy: false, batchParaJob: null }, { persist: false });
    return {
      ok: true,
      demo: false,
      pending: {
        mode: "retranslate",
        promptLabel: `แปลใหม่จากต้นฉบับ · ${modelUsed}`,
        items: collected,
      },
    };
  } catch (err) {
    collected.sort((a, b) => a.paraIdx - b.paraIdx);
    setState({ aiBusy: false, batchParaJob: null }, { persist: false });
    if (err?.name === "AbortError") {
      if (collected.length > 0) {
        return {
          ok: true,
          cancelled: true,
          pending: {
            mode: "retranslate",
            promptLabel: `แปลใหม่ (ทำได้ ${collected.length}/${indices.length})`,
            items: collected,
          },
          message: `⏹️ หยุดแล้ว — แสดงผล ${collected.length}/${indices.length} ย่อหน้าที่แปลใหม่เสร็จแล้วให้เลือกนำไปใช้ได้`,
        };
      }
      return { ok: false, cancelled: true, message: "⏹️ ยกเลิกการแปลใหม่แล้ว" };
    }
    if (collected.length > 0) {
      return {
        ok: true,
        partialError: true,
        pending: {
          mode: "retranslate",
          promptLabel: `แปลใหม่ (ทำได้ ${collected.length}/${indices.length})`,
          items: collected,
        },
        message: `⚠️ หยุดกลางคัน (${err?.message || err}) — เก็บผลลัพธ์ ${collected.length}/${indices.length} ย่อหน้าที่เสร็จแล้วไว้ให้ครับ`,
      };
    }
    return { ok: false, message: `❌ แปลใหม่หลายย่อหน้าไม่สำเร็จ: ${err?.message || err}` };
  } finally {
    if (activeBatchParaAbort === abortCtrl) activeBatchParaAbort = null;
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
