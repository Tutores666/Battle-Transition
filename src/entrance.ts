import { EntranceType, TokenSnap } from "./shared";

export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
export const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
export const easeOutBack = (x: number, c1 = 1.70158) => {
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
// ตัวสุ่มที่ได้ค่าเดิมเสมอจากเลขลำดับ
export const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

// ---------------------------------------------------------------
//  ท่าทางการปรากฏตัวของ token แต่ละแบบ (คำนวณจากเวลา u = 0..1)
// ---------------------------------------------------------------
export interface Geom { anchor: { x: number; y: number }; tall: boolean; ground: { x: number; y: number }; body: number; c: { x: number; y: number }; size: number; w: number; h: number; kx: number; off: { x: number; y: number }; img: TokenSnap["image"]; dpi: number; gridDpi: number; scale: number; }

export function geomOf(snap: TokenSnap, dpi: number, opt?: { kind?: string; groundY?: number }): Geom {
  const img = snap.image;
  const gridDpi = snap.grid?.dpi || img.width;
  const kx = (dpi / gridDpi) * snap.scale.x;
  const off = snap.grid?.offset ?? { x: img.width / 2, y: img.height / 2 };
  const w = img.width * kx, h = img.height * (dpi / gridDpi) * snap.scale.y;
  // ชนิดรูป: auto = ดูจากสัดส่วน, full = เต็มตัว (ยืนบนพื้น), normal = token ทั่วไป
  const tall = opt?.kind === "full" ? true : opt?.kind === "normal" ? false : h > w * 1.3;
  const cc = { x: snap.position.x + (img.width / 2 - off.x) * kx, y: snap.position.y + (img.height / 2 - off.y) * (dpi / gridDpi) * snap.scale.y };
  return {
    anchor: { ...snap.position }, tall, body: tall ? Math.max(w, h * 0.5) : w,
    // จุดวางเท้า: ใกล้ขอบล่างของรูปเสมอ (ไม่ผูกกับจุดยึดที่ผู้ใช้ตั้งไว้ เพราะบางคนตั้งไว้กลางรูป)
    ground: { x: cc.x, y: cc.y + h * (opt?.groundY ?? (tall ? 0.46 : 0.42)) },
    c: { x: snap.position.x + (img.width / 2 - off.x) * kx, y: snap.position.y + (img.height / 2 - off.y) * (dpi / gridDpi) * snap.scale.y },
    size: img.width * kx, w: img.width * kx, h: img.height * (dpi / gridDpi) * snap.scale.y,
    kx, off, img, dpi, gridDpi, scale: snap.scale.x,
  };
}

export interface Pose { cx: number; cy: number; sx: number; sy: number; rot: number; }

export const ENT_DUR: Record<string, number> = { pop: 0.7, drop: 1.1, slide: 0.75, spin: 0.9, rise: 1.1, warp: 0.9, lightning: 1.0, smoke: 1.5, beamin: 1.0 };
// จังหวะกระแทก (สัดส่วนของเวลา) ไว้สั่นหน้าจอ
export const ENT_IMPACT: Record<string, number> = { drop: 0.5, warp: 0.3, lightning: 0.13, rise: 0.72, smoke: 0.75, beamin: 0.3 };

export function poseFor(kind: EntranceType, u: number, g: Geom, idx: number, rot0: number): Pose {
  const P: Pose = { cx: g.c.x, cy: g.c.y, sx: 1, sy: 1, rot: rot0 };
  const size = g.size;
  const hide = () => { P.sx = P.sy = 0.001; };
  switch (kind) {
    case "pop": {
      const s = Math.max(0.001, easeOutBack(clamp(u / 0.85), 2.4));
      P.sx = P.sy = s;
      P.rot = rot0 + Math.sin(u * 16) * (1 - u) * (g.tall ? 3 : 9);
      if (g.tall) P.cy = g.c.y + (g.h * (1 - s)) / 2;
      break;
    }
    case "drop": {
      const H0 = Math.max(size * 5, g.h * 2.4);
      if (u < 0.5) {
        const f = u / 0.5;
        P.cy = g.c.y - H0 * (1 - f * f);
        P.sy = 1 + 0.14 * f; P.sx = 1 - 0.08 * f;
      } else {
        let lift = 0;
        if (u < 0.74) lift = Math.sin((Math.PI * (u - 0.5)) / 0.24) * size * 0.22;
        else if (u < 0.88) lift = Math.sin((Math.PI * (u - 0.74)) / 0.14) * size * 0.07;
        P.cy = g.c.y - lift;
        const sq = Math.max(0, 1 - (u - 0.5) / 0.12);
        const sq2 = u > 0.74 && u < 0.8 ? 1 - (u - 0.74) / 0.06 : 0;
        const q = Math.max(sq, sq2 * 0.4);
        P.sy = 1 - 0.24 * q; P.sx = 1 + 0.2 * q;
        P.cy += (g.h * (1 - P.sy)) / 2;
      }
      break;
    }
    case "slide": {
      const from = idx % 2 === 0 ? -1 : 1;
      const e = easeOutBack(clamp(u / 0.9), 1.1);
      P.cx = g.c.x + from * size * 6 * (1 - e);
      P.rot = rot0 - from * 14 * Math.pow(1 - u, 2);
      P.sx = 1 + 0.3 * Math.pow(1 - u, 3);
      P.sy = 1 - 0.1 * Math.pow(1 - u, 3);
      break;
    }
    case "spin": {
      const e = easeOut(u);
      const s = Math.max(0.001, easeOutBack(clamp(u / 0.8), 1.3));
      if (g.tall) {
        // ตัวสูง: หมุนตัวแบบ 3 มิติ (พลิกซ้าย-ขวา) แทนการหมุนล้ม
        const th = (1 - e) * Math.PI * 6;
        P.sx = s * Math.max(0.04, Math.abs(Math.cos(th)));
        P.sy = s;
        P.cy = g.c.y + (g.h * (1 - s)) / 2 - Math.sin(Math.PI * u) * size * 0.35;
      } else {
        P.rot = rot0 - 720 * (1 - e);
        P.cy = g.c.y - Math.sin(Math.PI * u) * size * 0.55;
        P.sx = P.sy = s;
      }
      break;
    }
    case "rise": {
      const e = clamp(u / 0.85);
      P.sy = Math.max(0.01, easeOutBack(e, 1.6));
      P.sx = 0.55 + 0.45 * easeOut(e);
      P.cy = g.c.y + (g.h * (1 - P.sy)) / 2;
      break;
    }
    case "warp": {
      if (u < 0.3) { hide(); break; }
      const e = easeOut((u - 0.3) / 0.7);
      P.sx = 0.15 + 0.85 * e; P.sy = 1.9 - 0.9 * e;
      P.cy = g.c.y + (g.h * (1 - P.sy)) / 2;
      break;
    }
    case "lightning": { // ฟ้าผ่า: โผล่ทันทีที่ฟ้าฟาด สั่นสะท้านแล้วนิ่ง
      if (u < 0.13) { hide(); break; }
      const k = u - 0.13;
      const j = Math.exp(-k * 12) * size * 0.06;
      P.cx = g.c.x + Math.sin(k * 520) * j;
      P.cy = g.c.y + Math.cos(k * 430) * j * 0.6;
      const s = 1 + 0.12 * Math.exp(-k * 9);
      P.sx = P.sy = s;
      break;
    }
    case "smoke": { // ควัน: ค่อยๆ ผุดขึ้นอย่างหนักแน่น แกว่งเล็กน้อย
      const e = clamp(u / 0.9);
      P.sy = Math.max(0.01, easeOut(e));
      P.sx = 0.85 + 0.15 * easeOut(e);
      P.cx = g.c.x + Math.sin(u * 10) * size * 0.04 * (1 - u);
      P.cy = g.c.y + (g.h * (1 - P.sy)) / 2;
      break;
    }
    case "beamin": { // ลำแสงหย่อนลงมา token ปรากฏในแสง
      if (u < 0.28) { hide(); break; }
      const e = clamp((u - 0.28) / 0.72);
      const s = lerp(0.85, 1, easeOutBack(e, 1.6));
      P.sx = s; P.sy = s * (1 + 0.25 * Math.pow(1 - easeOut(e), 2));
      P.cy = g.c.y + (g.h * (1 - P.sy)) / 2;
      break;
    }
  }
  return P;
}

