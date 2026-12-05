export const NS = "com.slf.battle-cutscene";
export const CH_PLAY = `${NS}/play`;
export const META_STATE = `${NS}/state`;
export const META_PLAYER = `${NS}/player`;
export const MODAL_ID = `${NS}/overlay`;

export interface Fighter {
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

export interface PlayPayload {
  fighters: Fighter[];
  title: string;
  subtitle: string;
  sound: boolean;
}

// จังหวะเวลาของเอฟเฟกต์ (วินาที) ใช้ร่วมกันระหว่างภาพกับเสียง
export const T = {
  fly: 0.5, // เศษกระจกเริ่มพุ่งเข้า
  slam: 1.15, // เศษกระจกชนกัน
  panels: 1.15, // ภาพตัวละครสไลด์เข้า
  title: 2.0, // ข้อความขึ้น
  exit: 4.4, // กระจกแตกออก
  end: 5.6, // จบ
};
