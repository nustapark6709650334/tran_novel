/**
 * Deterministic ~8,000-word fantasy chapter generator (80 paragraphs x ~100 words)
 * for stress-testing paragraph alignment, Quick-Tag popover, 1-pane quick swap,
 * and smooth scrolling on long chapters.
 */

const SCENES = [
  {
    enTitle: "Dawn over Eldora",
    thTitle: "รุ่งอรุณเหนือเอลโดร่า",
    enLocation: "the terraced harbor avenues of Eldora",
    thLocation: "ถนนลาดริมท่าเรือแห่งเอลโดร่า",
    enDetail: "Lantern keepers extinguished the amber streetlamps one by one while sea mist drifted between the slate roofs and timber balconies.",
    thDetail: "คนเฝ้าตะเกียงทยอยดับไฟสีอำพันริมทางทีละดวง ขณะที่หมอกทะเลลอยเอื่อยแทรกผ่านหลังคากระเบื้องและระเบียงไม้เก่าแก่",
  },
  {
    enTitle: "The Old Clocktower Plaza",
    thTitle: "ลานหอนาฬิกาโบราณ",
    enLocation: "the circular courtyard beneath the bronze clocktower",
    thLocation: "ลานวงกลมใต้หอนาฬิกาสำริด",
    enDetail: "Bakers rolled out carts of rye bread and dried figs, filling the damp air with warmth as bells chimed the sixth hour.",
    thDetail: "คนทำขนมปังเข็นรถขนมปังข้าวไรย์และลูกมะเดื่ออบแห้งออกมา ส่งกลิ่นอุ่นคลุ้งไปทั่วอากาศชื้นเมื่อเสียงระฆังบอกเวลาหกนาฬิกาดังก้อง",
  },
  {
    enTitle: "The Northern Gatehouse",
    thTitle: "ป้อมประตูทิศเหนือ",
    enLocation: "the granite archway guarding the road out of Eldora",
    thLocation: "ซุ้มประตูหินแกรนิตที่เฝ้าเส้นทางออกจากเอลโดร่า",
    enDetail: "Watchmen checked iron wax seals on merchant ledgers and stamped travel passes while horses stamped impatiently on the wet cobbles.",
    thDetail: "ทหารยามตรวจตราครั่งเหล็กบนสมุดบัญชีพ่อค้าและประทับตราใบผ่านทาง ขณะที่ม้าลากเกวียนย่ำกีบอย่างใจร้อนบนพื้นหินเปียกชื้น",
  },
  {
    enTitle: "Edge of Whispering Pinewood",
    thTitle: "ชายขอบป่าสนกระซิบ",
    enLocation: "the mossy boundary markers of Whispering Pinewood",
    thLocation: "หลักเขตปกคลุมมอสส์บริเวณชายป่าสนกระซิบ",
    enDetail: "Tall resinous trunks rose like cathedral pillars, and every gust of wind carried a low melodic hum through the needles overhead.",
    thDetail: "ลำต้นสนสูงตระหง่านเรียงรายราวเสาวิหาร และทุกกระแสลมที่พัดผ่านล้วนพัดพาเสียงฮัมทุ้มต่ำดังกังวานมาจากยอดใบเหนือศีรษะ",
  },
  {
    enTitle: "The Sunken Waystation",
    thTitle: "สถานีพักแรมโบราณกลางหุบ",
    enLocation: "the overgrown stone ruins beside the narrow ravine",
    thLocation: "ซากปรักหักพังหินที่รกครึ้มข้างหุบเหวแคบ",
    enDetail: "Carved trail markers half-buried in fern fronds still pointed toward the high ridge where older caravans once traded silver ore.",
    thDetail: "หลักบอกทางแกะสลักที่จมอยู่ใต้ดงเฟิร์นไปครึ่งหนึ่งยังคงชี้ขึ้นไปยังสันเขาสูง ซึ่งเป็นเส้นทางที่กองคาราวานยุคเก่าเคยใช้ขนแร่เงิน",
  },
  {
    enTitle: "Crossing the Mist Stream",
    thTitle: "ข้ามลำธารสายหมอก",
    enLocation: "the timber footbridge above the rushing cold stream",
    thLocation: "สะพานไม้ข้ามลำธารน้ำเย็นที่ไหลเชี่ยว",
    enDetail: "White foam swirled around dark river stones, and faint silver reflections danced whenever sunlight broke through the canopy.",
    thDetail: "ฟองน้ำสีขาวหมุนวนรอบก้อนหินสีเข้มกลางลำธาร และแสงสะท้อนสีเงินจางๆ พลิ้วไหวทุกครั้งที่แสงแดดส่องลอดเรือนยอดไม้ลงมา",
  },
  {
    enTitle: "Twilight Hollow",
    thTitle: "แอ่งหุบเขายามสนธยา",
    enLocation: "the sheltered clearing ringed by ancient cedar roots",
    thLocation: "ลานโล่งกำบังลมที่ล้อมรอบด้วยรากสนซีดาร์โบราณ",
    enDetail: "Long violet shadows stretched across the pine needles as the temperature dropped and fireflies began hovering near the damp creek.",
    thDetail: "เงายาวสีม่วงหม่นทอดตัวพาดผ่านพื้นใบสนขณะที่อุณหภูมิลดต่ำลง และหิ่งห้อยเริ่มลอยเรืองแสงอยู่เหนือริมลำห้วยชื้น",
  },
  {
    enTitle: "The Starlight Overlook",
    thTitle: "ผาชมดาวปลายเส้นทาง",
    enLocation: "the high stone ledge overlooking the entire valley of Eldora",
    thLocation: "ชะง่อนผาหินสูงที่มองเห็นหุบเขาแห่งเอลโดร่าได้ทั้งผืน",
    enDetail: "Far below, harbor lights shimmered like scattered constellations while the night wind carried the distant ring of the city bells.",
    thDetail: "เบื้องล่างไกลออกไป แสงไฟจากท่าเรือระยิบระยับราวหมู่ดาวที่โปรยปราย ขณะที่ลมกลางคืนพัดพาเสียงระฆังเมืองแผ่วเบามาแต่ไกล",
  },
];

const EXTRA_BEATS_EN = [
  "Arthur checked the hairline needle of the Brass Compass against the faded ink lines of their grandfather's map, noting how the metallic pointer steadied whenever they stayed close to the northern ridge trail.",
  "Beside him, Elina tapped the iron ferrule of her Wooden Staff against the damp earth to test for hidden roots, keeping her footing steady even where fallen pine needles made the slope slick and unpredictable.",
  "Every few dozen paces they paused to listen to the shifting rhythm of Whispering Pinewood, distinguishing the ordinary rustle of mountain jays from the deeper creak of ancient branches bending in the wind.",
  "Their leather satchels felt heavier with each mile, packed with chalk markers, folded parchment charts, dried apples, and spare flint, yet neither traveler suggested turning back toward the comfort of Eldora.",
  "Small details along the road told stories of earlier journeys: weathered cairns stacked by surveyors, notches carved into birch bark, and rusted lantern hooks left behind by winter couriers.",
];

const EXTRA_BEATS_RAW_TH = [
  "อาร์เธอร์ตรวจเข็มเล็กๆ ของเข็มทิศทองเหลืองเทียบกับเส้นหมึกจางๆ บนแผนที่ของปู่ สังเกตว่าเข็มโลหะนิ่งขึ้นทุกครั้งที่พวกเขาเดินเกาะเส้นทางสันเขาทางเหนือ",
  "ข้างๆ เขา เอลิน่าเคาะปลายเหล็กของคทาไม้เก่าลงกับดินชื้นเพื่อหยั่งรากไม้ที่ซ่อนอยู่ รักษาการทรงตัวให้มั่นคงแม้ช่วงที่ใบสนร่วงทำให้ทางลาดลื่นและคาดเดายาก",
  "ทุกๆ ไม่กี่สิบก้าว พวกเขาหยุดฟังจังหวะเสียงที่เปลี่ยนไปของป่าสนกระซิบ แยกแยะเสียงขยับธรรมดาของนกภูเขาออกจากเสียงกิ่งไม้เก่าแก่ที่ลั่นเอี๊ยดตามแรงลม",
  "กระเป๋าหนังของทั้งคู่หนักขึ้นทุกไมล์ที่ผ่านไป ด้านในบรรจุชอล์กทำสัญลักษณ์ แผนที่กระดาษพับ แอปเปิลอบแห้ง และหินเหล็กไฟสำรอง แต่ไม่มีใครเอ่ยปากขอหันหลังกลับเอลโดร่า",
  "รายละเอียดเล็กๆ ริมทางบอกเล่าเรื่องราวของนักเดินทางยุคก่อน ทั้งกองหินที่ช่างสำรวจเรียงไว้ รอยบากบนเปลือกไม้ และตะขอแขวนตะเกียงขึ้นสนิมที่คนส่งสารฤดูหนาวทิ้งไว้",
];

const EXTRA_BEATS_FINAL_TH = [
  "อาร์เธอร์ก้มตรวจเข็มเรียวเล็กของเข็มทิศทองเหลืองเทียบกับลายหมึกจางบนแผนที่ของปู่ พลางสังเกตว่าปลายเข็มโลหะจะนิ่งสนิททุกครั้งที่ทั้งคู่เดินเลียบแนวสันเขาด้านทิศเหนือ",
  "เคียงข้างกัน เอลิน่าใช้ปลายหุ้มเหล็กของคทาไม้เก่ากระทุ้งพื้นดินชื้นเพื่อหยั่งหารากไม้ที่ซ่อนตัวอยู่ รักษาฝีเท้าให้มั่นคงแม้ยามที่พรมใบสนเปียกจะทำให้ทางลาดลื่นเกินคาดเดา",
  "ทุกไม่กี่สิบก้าว ทั้งสองจะหยุดเงี่ยหูฟังจังหวะลมหายใจของป่าสนกระซิบ แยกแยะเสียงกระพือปีกธรรมดาของนกภูเขาออกจากเสียงลั่นลึกของกิ่งไม้โบราณที่โอนเอนตามกระแสลม",
  "ย่ามหนังบนบ่าดูจะหนักอึ้งขึ้นตามระยะทางที่ทอดยาว ทั้งชอล์กทำเครื่องหมาย แผนที่หนังพับเก็บ แอปเปิลแห้ง และหินเหล็กไฟสำรอง ทว่าไม่มีผู้ใดเอ่ยชวนให้หันหลังกลับคืนสู่ความอบอุ่นแห่งเอลโดร่า",
  "ร่องรอยเล็กน้อยสองข้างทางต่างบอกเล่าเรื่องราวของนักเดินทางรุ่นก่อน ไม่ว่าจะเป็นกองหินบอกแนวของช่างสำรวจ รอยบากบนเปลือกไม้ หรือตะขอตะเกียงขึ้นสนิมที่ผู้ส่งสารฤดูหนาวทิ้งไว้เบื้องหลัง",
];

export function buildLongDemoChapter() {
  const enParas = [];
  const rawThParas = [];
  const finalThParas = [];

  const totalParas = 80; // 80 paragraphs x ~100 words ≈ 8,000 English words
  for (let i = 0; i < totalParas; i++) {
    const scene = SCENES[Math.floor(i / 10) % SCENES.length];
    const stepInScene = (i % 10) + 1;
    const beatA = EXTRA_BEATS_EN[i % EXTRA_BEATS_EN.length];
    const beatB = EXTRA_BEATS_EN[(i + 2) % EXTRA_BEATS_EN.length];
    const rawA = EXTRA_BEATS_RAW_TH[i % EXTRA_BEATS_RAW_TH.length];
    const rawB = EXTRA_BEATS_RAW_TH[(i + 2) % EXTRA_BEATS_RAW_TH.length];
    const finA = EXTRA_BEATS_FINAL_TH[i % EXTRA_BEATS_FINAL_TH.length];
    const finB = EXTRA_BEATS_FINAL_TH[(i + 2) % EXTRA_BEATS_FINAL_TH.length];

    let dialogueEn = "";
    let dialogueRaw = "";
    let dialogueFinal = "";

    if (i === 1) {
      dialogueEn = ' "Hey bro, are you sure the northern ridge path still holds after the autumn rain?" Elina asked softly.';
      dialogueRaw = ' "พี่ชาย แน่ใจนะว่าเส้นทางสันเขาเหนือยังเดินได้หลังฝนฤดูใบไม้ร่วง?" เอลิน่าถามเบาๆ';
      dialogueFinal = ' "พี่ชาย แน่ใจนะคะว่าเส้นทางสันเขาเหนือยังเดินผ่านได้หลังฝนฤดูใบไม้ร่วง?" เอลิน่าเอ่ยถามเสียงแผ่ว';
    } else if (i === 39) {
      dialogueEn = ' "Stay close to my lantern, Elina, the mist around the ravine gets thicker before dusk," Arthur replied calmly.';
      dialogueRaw = ' "อยู่ใกล้ๆ ตะเกียงของพี่ไว้นะเอลิน่า หมอกรอบหุบเหวจะหนาขึ้นก่อนพลบค่ำ" อาร์เธอร์ตอบอย่างใจเย็น';
      dialogueFinal = ' "เดินชิดแสงตะเกียงพี่ไว้นะเอลิน่า หมอกริมหุบเหวจะลงจัดก่อนพลบค่ำ" อาร์เธอร์ตอบกลับด้วยน้ำเสียงสุขุม';
    } else if (i === 78) {
      dialogueEn = ' "Look down at the harbor lights of Eldora, bro—we actually made it all the way to the overlook!" she whispered with a grin.';
      dialogueRaw = ' "ดูแสงไฟท่าเรือของเอลโดร่าข้างล่างสิพี่ชาย—พวกเรามาถึงผาชมดาวจนได้!" เธอกระซิบพร้อมรอยยิ้ม';
      dialogueFinal = ' "ดูแสงไฟท่าเรือเอลโดร่าข้างล่างนั่นสิคะพี่ชาย—พวกเราเดินมาถึงผาชมดาวจนได้!" เธอกระซิบพลางยิ้มกว้าง';
    }

    enParas.push(
      `[Section ${Math.floor(i / 10) + 1}.${stepInScene} · ${scene.enTitle}] Moving steadily across ${scene.enLocation}, Arthur and Elina measured their pace against the shifting light of the valley. ${scene.enDetail} ${beatA} ${beatB}${dialogueEn}`
    );

    rawThParas.push(
      `[ช่วง ${Math.floor(i / 10) + 1}.${stepInScene} · ${scene.thTitle}] ขณะเดินอย่างสม่ำเสมอผ่าน${scene.thLocation} อาร์เธอร์กับเอลิน่ากะจังหวะฝีเท้าตามแสงของหุบเขาที่เปลี่ยนไป ${scene.thDetail} ${rawA} ${rawB}${dialogueRaw}`
    );

    finalThParas.push(
      `[ช่วง ${Math.floor(i / 10) + 1}.${stepInScene} · ${scene.thTitle}] ทั้งอาร์เธอร์และเอลิน่าก้าวเดินอย่างมั่นคงไปตาม${scene.thLocation} คอยกะจังหวะฝีเท้าให้สอดรับกับแสงเงาในหุบเขาที่แปรเปลี่ยน ${scene.thDetail} ${finA} ${finB}${dialogueFinal}`
    );
  }

  return {
    sourceText: enParas.join("\n\n"),
    aiRawText: rawThParas.join("\n\n"),
    finalText: finalThParas.join("\n\n"),
    regexReport: "✅ บททดสอบขนาดยาว 80 ย่อหน้า (~8,000 คำ) · ตรวจคำเฉพาะ 6 คำครบทุกย่อหน้าเรียบร้อย",
    history: [],
    redoStack: [],
    entities: [
      { id: "el_1", source: "Eldora", target: "เอลโดร่า", categoryId: "place", note: "เมืองหลวงท่าเรือ ขุนนางเยอะ ใช้ภาษาบรรยายสุภาพหรูหรา", scope: "group" },
      { id: "el_2", source: "Arthur", target: "อาร์เธอร์", categoryId: "char", gender: "ชาย", defaultSelfPronoun: "ผม", defaultParticle: "ไม่ใส่", defaultStyle: "+สุขุม +อบอุ่น +พึ่งพาได้ -พูดหยาบ", preferences: "+สุภาพ +อ่อนโยน -กดดัน", note: "พี่ชายเอลิน่า ดูแลน้องอย่างใจเย็น", scope: "group", milestones: [] },
      {
        id: "el_3",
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
      { id: "el_4", source: "Whispering Pinewood", target: "ป่าสนกระซิบ", categoryId: "place", note: "ป่านอกประตูเหนือ บรรยากาศลึกลับเงียบสงัด", scope: "group" },
      { id: "el_5", source: "Wooden Staff", target: "คทาไม้เก่า", categoryId: "skill", note: "อาวุธเริ่มต้น", scope: "chapter" },
      { id: "el_6", source: "Brass Compass", target: "เข็มทิศทองเหลือง", categoryId: "skill", note: "ของดูต่างหน้าปู่", scope: "chapter" },
    ],
    dialogues: [
      {
        id: "dl_1",
        quote: "Hey bro, are you sure the northern ridge path still holds after the autumn rain?",
        speaker: "Elina",
        listener: "Arthur",
        gender: "หญิง",
        relation: "น้อง → พี่ชาย",
        speechStyle: "+ขี้อ้อน +อ่อนโยน -ทางการ",
        selfPronoun: "หนู",
        addressTerm: "bro → พี่ชาย",
        particle: "คะ / ค่ะ",
      },
      {
        id: "dl_2",
        quote: "Stay close to my lantern, Elina, the mist around the ravine gets thicker before dusk,",
        speaker: "Arthur",
        listener: "Elina",
        gender: "ชาย",
        relation: "พี่ → น้อง",
        speechStyle: "+อบอุ่น +พึ่งพาได้",
        selfPronoun: "พี่",
        addressTerm: "เอลิน่า",
        particle: "ไม่ใส่",
      },
      {
        id: "dl_3",
        quote: "Look down at the harbor lights of Eldora, bro—we actually made it all the way to the overlook!",
        speaker: "Elina",
        listener: "Arthur",
        gender: "หญิง",
        relation: "น้อง → พี่ชาย",
        speechStyle: "+ขี้อ้อน +ร่าเริง -ทางการ",
        selfPronoun: "หนู",
        addressTerm: "bro → พี่ชาย",
        particle: "คะ / ค่ะ",
      },
    ],
  };
}
