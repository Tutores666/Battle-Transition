export const NS = "com.slf.battle-cutscene";
export const CH_PLAY = `${NS}/play`;
export const META_STATE = `${NS}/state`;
export const META_PLAYER = `${NS}/player`;
export const CH_START = `${NS}/start`;
export const AUDIO_ID = `${NS}/audio-host`;
export const AUDIO_FLAG = `${NS}/audio-host-alive`;
export const CH_FX = `${NS}/token-fx`;
export const MODAL_ID = `${NS}/overlay`;

export type FxType = "none" | "shockwave" | "flash" | "aura" | "burst" | "beam" | "magic" | "slash" | "rays" | "heal";
// การปรากฏตัวของ token: ป๊อป / ตกลงมา / พุ่งเข้ามาจากข้าง / หมุนเข้ามา
export type EntranceType = "none" | "pop" | "drop" | "dash" | "spin";

// ตั้งค่าเอฟเฟกต์ของ token แต่ละตัว (เล่นหลังทรานซิชันจบ)
export interface FxSettings {
  effect: FxType;
  entrance?: EntranceType;
  color: string;
  duration: number; // วินาที
  delay: number; // วินาที หลังทรานซิชันจบ
  size: number; // ตัวคูณขนาด
}

export interface TokenFx extends Omit<FxSettings, "effect"> {
  effect: FxType | "dust" | "streak"; // dust/streak ใช้ภายในเท่านั้น
  tokenId: string;
  dir?: number; // ใช้ภายใน (ทิศของเส้นความเร็ว)
}

export interface Fighter {
  tokenId?: string; // token บนแมพที่จะให้เล่นเอฟเฟกต์
  fx?: FxSettings;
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

export type BattleStyle = "crack" | "reveal"; // crack = ร้าวก่อนแล้วเผยตัวละคร, reveal = โชว์ตัวละครก่อนแล้วกระแทกจนแตก

export interface PlayPayload {
  style?: BattleStyle;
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
