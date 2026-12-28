export const NS = "com.slf.battle-cutscene";
export const CH_PLAY = `${NS}/play`;
export const META_STATE = `${NS}/state`;
export const META_PLAYER = `${NS}/player`;
export const CH_START = `${NS}/start`;
export const AUDIO_ID = `${NS}/audio-host`;
export const AUDIO_FLAG = `${NS}/audio-host-alive`;
export const CH_FX = `${NS}/token-fx`;
export const FX_MODAL_ID = `${NS}/fx-overlay`;
export const FX_JOB_KEY = `${NS}/fx-job`;
export const CH_FXC = `${NS}/token-fx-chained`; // ส่งต่อจากทรานซิชัน (ไม่ติดล็อกว่ากำลังเล่น)
export const CH_STOP = `${NS}/stop`;
export const BUSY_KEY = `${NS}/busy-until`;
export const ORIG_KEY = `${NS}/orig-scale`; // เก็บขนาดเดิมไว้ในตัว token เอง กันขนาดหาย
export const STYLE_END: Record<string, number> = { crack: 5.6, reveal: 5.5, slash: 5.0, radiant: 5.5, banner: 3.4 };
export const MODAL_ID = `${NS}/overlay`;

export type FxType = "none" | "shockwave" | "flash" | "aura" | "burst" | "beam" | "magic" | "slash" | "rays" | "heal";
// การปรากฏตัวของ token: ป๊อป / ตกลงมา / พุ่งเข้ามาจากข้าง / หมุนเข้ามา / ผุดขึ้นจากพื้น / วาร์ป
export type EntranceType = "none" | "pop" | "drop" | "slide" | "spin" | "rise" | "warp" | "lightning" | "smoke" | "beamin";

// ข้อมูลของ token ที่ใช้วาดเอฟเฟกต์ (ส่งไปกับข้อความ เพราะ token ที่ GM ซ่อนอยู่ผู้เล่นจะอ่านไม่ได้)
export interface TokenSnap {
  image: { width: number; height: number; mime: string; url: string };
  grid: { dpi: number; offset: { x: number; y: number } };
  position: { x: number; y: number };
  scale: { x: number; y: number };
  rotation: number;
  layer: string;
}

// token ที่ตั้งเอฟเฟกต์ไว้ (เลือกจากแมพได้ทุกตัว ไม่ต้องอยู่ในรายชื่อทรานซิชัน)
export interface TokenEntry {
  tokenId: string;
  name: string;
  img: string;
  trigger: "transition" | "manual"; // เล่นหลังทรานซิชัน หรือเล่นด้วยปุ่มเอง (เช่นเปิดตัวศัตรู)
  fx: FxSettings;
  banner?: { enabled: boolean; title: string; subtitle: string }; // แบนเนอร์ชื่อก่อนเปิดตัว (เช่นศัตรู)
  hiddenScale?: { x: number; y: number }; // ขนาดเดิมของ token ที่ถูกซ่อนไว้ (ซ่อนด้วยการย่อให้เล็กมาก)
}

// ตั้งค่าเอฟเฟกต์ของ token แต่ละตัว (เล่นหลังทรานซิชันจบ)
export interface FxSettings {
  effect: FxType;
  entrance?: EntranceType;
  shake?: boolean; // สั่นหน้าจอ (เฉพาะเครื่องตัวเอง) ตอนกระแทก
  kind?: "auto" | "normal" | "full"; // ชนิดรูป token: อัตโนมัติ / ทั่วไป / เต็มตัว
  groundY?: number; // ตำแหน่งพื้น (เท้า) เป็นสัดส่วนความสูงรูป นับจากกึ่งกลางลงมา
  color: string;
  duration: number; // วินาที
  delay: number; // วินาที หลังทรานซิชันจบ
  size: number; // ตัวคูณขนาด
}

export interface TokenFx extends Omit<FxSettings, "effect"> {
  effect: FxType | "dust" | "streak" | "lightning" | "smoke" | "crack" | "debris" | "impact" | "marker"; // dust/streak/lightning/smoke ใช้ภายในเท่านั้น
  tokenId: string;
  dir?: number; // ใช้ภายใน (ทิศของเส้นความเร็ว)
  snap?: TokenSnap;
}

export interface Fighter {
  line?: string; // คำพูดสั้นๆ ใต้ชื่อ
  fx?: number; fy?: number; zoom?: number; // ตำแหน่งและซูมของรูป (fx,fy = 0..1)
  id: string;
  name: string;
  img: string; // รูป portrait หรือรูป token
  custom?: string; // ลิงก์รูปที่ GM ใส่ทับเอง
  playerId?: string; // ถ้ามาจากผู้เล่น จะอัปเดตรูปล่าสุดให้ทุกครั้งที่กดเล่น
}

export interface PlayerProfile {
  name: string;
  img: string;
}

export type BattleStyle = "crack" | "reveal" | "slash" | "radiant" | "banner"; // crack = ร้าวก่อนแล้วเผยตัวละคร, reveal = โชว์ตัวละครก่อนแล้วกระแทกจนแตก, slash = ฟันตัดสไตล์ Persona, radiant = แสงทองสไตล์ Final Fantasy

export interface PlayPayload {
  style?: BattleStyle;
  speed?: number; // 0.6 - 1.6
  volume?: number; // 0 - 1
  introUrl?: string; // เพลง/เสียงที่เล่นตั้งแต่เริ่มทรานซิชัน
  accent?: string; // สีเน้นของแบนเนอร์
  tokenFx?: TokenFx[];
  fighters: Fighter[];
  title: string;
  subtitle: string;
  sound: boolean;
  shatterUrl?: string; // ลิงก์ไฟล์เสียงกระจกแตกของตัวเอง (ไม่ใส่ = ใช้เสียงสังเคราะห์)
}

// จังหวะเวลาของเอฟเฟกต์ (วินาที) ใช้ร่วมกันระหว่างภาพกับเสียง
export const T = {
  slam: 0.75, // รอยร้าวแผ่เต็มจอ แล้วกระจกแตกเป็นเศษอยู่กับที่
  panels: 0.8, // ภาพตัวละครสไลด์เข้า
  title: 1.6, // ข้อความขึ้น
  exit: 3.9, // กระจกแตกกระจายออก
  end: 5.1, // จบ
};
