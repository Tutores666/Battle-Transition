import OBR, { buildImage, buildShape } from "@owlbear-rodeo/sdk";
import { EntranceType, TokenFx, TokenSnap } from "./shared";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
const easeOutBack = (x: number, c1 = 1.70158) => {
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
// ตัวสุ่มที่ได้ค่าเดิมเสมอจากเลขลำดับ (ใช้กับประกาย ควัน ฟ้าผ่า)
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
function mix(hex: string, to: string, k: number) {
  const p = (h: string) => { const v = h.replace("#", ""); return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) || 0); };
  const a = p(hex), b = p(to);
  return "#" + a.map((x, i) => Math.round(lerp(x, b[i], k)).toString(16).padStart(2, "0")).join("");
}
const lighten = (hex: string, k: number) => mix(hex, "#ffffff", k);

// ---------------------------------------------------------------
//  เอฟเฟกต์รอบ token (ภาพชั่วคราวในเครื่องของแต่ละคน ไม่แตะข้อมูลแมพ)
// ---------------------------------------------------------------
interface Upd { x: number; y: number; w: number; h: number; fo: number; so: number; sw: number; rot?: number; }
interface PartDef { kind: "circle" | "rect"; update: (u: number) => Upd; color?: string; dash?: number[]; }

function partsFor(fx: TokenFx, c: { x: number; y: number }, size: number): PartDef[] {
  const m = fx.size || 1;
  const px = size / 140; // หน่วยความหนาเส้นตามขนาด token
  const col = fx.color || "#8f7bff";
  const hi = lighten(col, 0.6);
  const W = "#ffffff";
  const parts: PartDef[] = [];
  const none = (x = c.x, y = c.y): Upd => ({ x, y, w: 0, h: 0, fo: 0, so: 0, sw: 0 });
  const circle = (x: number, y: number, d: number, fo: number, so = 0, sw = 0, rot = 0): Upd => ({ x, y, w: d, h: d, fo, so, sw, rot });
  const bar = (cx: number, cy: number, len: number, th: number, deg: number, fo: number): Upd => ({ x: cx, y: cy, w: len, h: th, fo, so: 0, sw: 0, rot: deg });
  const add = (kind: "circle" | "rect", update: (u: number) => Upd, color?: string, dash?: number[]) => parts.push({ kind, update, color, dash });

  switch (fx.effect) {
    case "shockwave": {
      add("circle", (u) => { const p = clamp((u - 0.0) / 0.8); return p <= 0 ? none() : circle(c.x, c.y, size * (0.9 + 1.6 * p) * m, 0.32 * Math.pow(1 - p, 2)); }, col);
      [0, 0.16].forEach((dl) => add("circle", (u) => {
        const p = clamp((u - dl) / (0.84 - dl));
        return p <= 0 ? none() : circle(c.x, c.y, size * (0.5 + 2.8 * easeOut(p)) * m, 0, (1 - p) * 0.95, (3 + 9 * (1 - p)) * px);
      }, col));
      add("circle", (u) => {
        const p = clamp((u - 0.05) / 0.8);
        return p <= 0 ? none() : circle(c.x, c.y, size * (0.5 + 2.8 * easeOut(p)) * m * 0.97, 0, (1 - p) * 0.9, (1.5 + 3 * (1 - p)) * px);
      }, W);
      break;
    }
    case "flash":
      add("circle", (u) => circle(c.x, c.y, size * (1.5 + 2.2 * u) * m, 0.5 * Math.pow(1 - u, 2)), col);
      add("circle", (u) => circle(c.x, c.y, size * (0.8 + 1.3 * u) * m, 0.9 * Math.pow(1 - u, 2.5)), W);
      break;
    case "aura": {
      for (let k = 0; k < 3; k++) {
        add("circle", (u) => circle(c.x, c.y, size * (1.4 + 0.28 * k + 0.1 * Math.sin(u * 16 + k)) * m, 0.15 * Math.sin(Math.PI * u)), col);
      }
      add("circle", (u) => circle(c.x, c.y, size * 1.1 * m, 0.14 * Math.sin(Math.PI * u)), hi);
      add("circle", (u) => circle(c.x, c.y + size * 0.42, size * (1.15 + 0.12 * Math.sin(u * 14)) * m, 0, 0.75 * Math.sin(Math.PI * u), 3 * px), hi);
      for (let k = 0; k < 8; k++) {
        add("circle", (u) => {
          const q = (u * 1.5 + k * 0.13) % 1;
          return circle(c.x + (k / 8 - 0.5) * size * 1.1 * m + Math.sin(q * 6 + k) * size * 0.05, c.y + size * 0.4 - q * size * 1.4 * m, size * 0.07 * m, 0.85 * Math.sin(Math.PI * q) * Math.sin(Math.PI * u));
        }, hi);
      }
      break;
    }
    case "burst": {
      const N = 16;
      for (let k = 0; k < N; k++) {
        const a = (k / N) * Math.PI * 2 + k * 0.3;
        const dd = 0.8 + hash(k) * 0.5;
        add("circle", (u) => {
          const dist = size * (0.3 + 1.5 * easeOut(u)) * m * dd;
          return circle(c.x + Math.cos(a) * dist, c.y + Math.sin(a) * dist, size * (k % 2 ? 0.1 : 0.17) * m * (1 - 0.5 * u), (1 - u) * 0.95);
        }, k % 2 ? W : col);
        add("circle", (u) => {
          const dist = size * (0.3 + 1.5 * easeOut(Math.max(0, u - 0.08))) * m * dd * 0.85;
          return circle(c.x + Math.cos(a) * dist, c.y + Math.sin(a) * dist, size * 0.09 * m * (1 - 0.6 * u), (1 - u) * 0.5);
        }, k % 2 ? hi : col);
      }
      break;
    }
    case "beam": {
      const H = size * 9;
      add("rect", (u) => ({ x: c.x, y: c.y + size * 0.35 - H / 2, w: size * 1.25 * m * (1 - 0.4 * u), h: H, fo: 0.55 * Math.pow(1 - u, 1.5) * Math.min(1, u * 8), so: 0, sw: 0 }), col);
      add("rect", (u) => ({ x: c.x, y: c.y + size * 0.35 - H / 2, w: size * 0.5 * m * (1 - 0.6 * u), h: H, fo: 0.9 * Math.pow(1 - u, 1.4) * Math.min(1, u * 8), so: 0, sw: 0 }), W);
      add("circle", (u) => (u < 0.05 ? none() : circle(c.x, c.y, size * (0.9 + 1.2 * u) * m, 0.7 * Math.pow(1 - u, 2))), hi);
      add("circle", (u) => (u < 0.05 ? none() : circle(c.x, c.y + size * 0.4, size * (0.8 + 2 * easeOut(u)) * m, 0, 0.8 * (1 - u), 5 * px * (1 - u))), W);
      break;
    }
    case "magic": { // วงเวทมนตร์หมุนรอบ token แบบการอัญเชิญใน JRPG
      const env = (u: number) => (u < 0.2 ? easeOut(u / 0.2) : u > 0.8 ? 1 - (u - 0.8) / 0.2 : 1);
      const grow = (u: number) => 0.4 + 0.6 * easeOut(Math.min(1, u / 0.35));
      add("circle", (u) => circle(c.x, c.y, size * 2.3 * m * grow(u), 0.2 * env(u)), col);
      add("circle", (u) => circle(c.x, c.y, size * 1.4 * m * grow(u), 0.16 * env(u)), W);
      add("circle", (u) => circle(c.x, c.y, size * 2.4 * m * grow(u), 0, 0.95 * env(u), 3 * px), col);
      add("circle", (u) => circle(c.x, c.y, size * 2.52 * m * grow(u), 0, 0.7 * env(u), 1.5 * px), W);
      add("circle", (u) => circle(c.x, c.y, size * 1.9 * m * grow(u), 0, 0.9 * env(u), 2.5 * px, u * 160), hi, [size * 0.12, size * 0.08]);
      add("circle", (u) => circle(c.x, c.y, size * 1.3 * m * grow(u), 0, 0.9 * env(u), 2 * px, -u * 220), col, [size * 0.05, size * 0.05]);
      for (let k = 0; k < 8; k++) {
        add("rect", (u) => {
          const a = (k / 8) * Math.PI * 2 + (u * 160 * Math.PI) / 180;
          const r = size * 1.2 * m * grow(u);
          return bar(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r, size * 0.2 * m, size * 0.05 * m, (a * 180) / Math.PI, 0.85 * env(u));
        }, hi);
      }
      for (let k = 0; k < 8; k++) {
        add("circle", (u) => {
          const q = clamp((u - 0.35) / 0.65);
          const a = (k / 8) * Math.PI * 2;
          return circle(c.x + Math.cos(a) * size * 0.8 * m, c.y + Math.sin(a) * size * 0.3 * m - q * size * 1.6 * m * (0.6 + hash(k)), size * 0.06 * m, q > 0 ? 0.9 * Math.sin(Math.PI * q) : 0);
        }, W);
      }
      break;
    }
    case "slash": {
      [-38, 32, -88].forEach((deg, i) => {
        const f = (u: number) => clamp((u - i * 0.14) / 0.4);
        add("rect", (u) => { const p = f(u); return p <= 0 || p >= 1 ? none() : bar(c.x, c.y, size * 3.4 * m * easeOut(p), size * 0.1 * m * (1 - 0.7 * p) + 3, deg, 0.8 * Math.pow(1 - p, 0.8)); }, col);
        add("rect", (u) => { const p = f(u); return p <= 0 || p >= 1 ? none() : bar(c.x, c.y, size * 3.5 * m * easeOut(p), size * 0.035 * m * (1 - 0.7 * p) + 1.5, deg, Math.pow(1 - p, 0.7)); }, W);
      });
      break;
    }
    case "rays": {
      const N = 14;
      for (let k = 0; k < N; k++) {
        add("rect", (u) => {
          const a = (k / N) * Math.PI * 2 + u * 0.6;
          const r0 = size * 0.7 * m, len = size * (0.6 + 1.8 * easeOut(u)) * m * (k % 2 ? 0.8 : 1);
          const rc = r0 + len / 2;
          return bar(c.x + Math.cos(a) * rc, c.y + Math.sin(a) * rc, len, size * (k % 2 ? 0.03 : 0.06) * (1 - 0.5 * u), (a * 180) / Math.PI, 0.85 * Math.pow(1 - u, 1.2) * Math.min(1, u * 6));
        }, k % 2 ? W : col);
      }
      break;
    }
    case "heal": {
      const N = 14;
      for (let k = 0; k < N; k++) {
        const px2 = (u: number) => c.x + (k / N - 0.5) * size * 1.4 * m + Math.sin(u * 6 + k) * size * 0.06;
        const py2 = (u: number) => c.y + size * 0.5 * m - u * size * (1.4 + (k % 3) * 0.3) * m;
        add("circle", (u) => circle(px2(u), py2(u), size * (0.09 + 0.04 * (k % 3)) * m, Math.sin(Math.PI * u) * 0.85), col);
        add("circle", (u) => circle(px2(u), py2(u), size * 0.04 * m, Math.sin(Math.PI * u)), W);
      }
      break;
    }
    case "dust": { // ฝุ่นตอนตกถึงพื้น (ใช้ภายใน)
      for (let k = 0; k < 10; k++) {
        const side = k < 5 ? -1 : 1;
        add("circle", (u) => circle(
          c.x + side * size * (0.3 + 0.95 * easeOut(u)) * (0.55 + 0.17 * (k % 5)),
          c.y + size * 0.45 - Math.sin(Math.PI * u) * size * 0.16,
          size * (0.2 + 0.32 * u) * (0.8 + 0.4 * hash(k)), 0.6 * (1 - u)), "#cdbb9d");
      }
      break;
    }
    case "streak": { // เส้นความเร็วตอนพุ่งเข้ามา (ใช้ภายใน)
      const dir = fx.dir || 1;
      for (let k = 0; k < 6; k++) {
        add("rect", (u) => bar(c.x + dir * (size * 0.9 + size * 0.4 * k), c.y + (k - 2.5) * size * 0.16, size * (1.7 - 0.2 * k), size * (k % 2 ? 0.03 : 0.055), 0, 0.75 * (1 - u)), k % 2 ? W : hi);
      }
      break;
    }
    case "lightning": { // ฟ้าผ่าลงมาที่ token (ใช้ภายใน)
      const seed = (fx.tokenId || "x").split("").reduce((a, ch) => a + ch.charCodeAt(0), 0);
      const N = 9;
      const top = { x: c.x + (hash(seed) - 0.5) * size * 1.4, y: c.y - size * 6.5 };
      const pts = [top];
      for (let i = 1; i < N; i++) {
        const f = i / N;
        pts.push({ x: lerp(top.x, c.x, f) + (hash(seed + i) - 0.5) * size * 0.7 * (1 - f * 0.6), y: lerp(top.y, c.y, f) });
      }
      pts.push({ x: c.x, y: c.y });
      const vis = (u: number) => (u > 0.38 ? 0 : (u < 0.12 ? 1 : 0.55 + 0.45 * Math.sin(u * 110)) * (1 - clamp((u - 0.22) / 0.16)));
      for (let i = 0; i < pts.length - 1; i++) {
        const A = pts[i], B = pts[i + 1];
        const len = Math.hypot(B.x - A.x, B.y - A.y) + size * 0.06;
        const deg = (Math.atan2(B.y - A.y, B.x - A.x) * 180) / Math.PI;
        const mx = (A.x + B.x) / 2, my = (A.y + B.y) / 2;
        add("rect", (u) => bar(mx, my, len, size * 0.2, deg, 0.5 * vis(u)), col);
        add("rect", (u) => bar(mx, my, len, size * 0.06, deg, vis(u)), W);
      }
      add("circle", (u) => (u < 0.1 ? none() : circle(c.x, c.y, size * (1.2 + 2.4 * u) * m, 0.8 * Math.pow(1 - clamp((u - 0.1) / 0.6), 2))), W);
      add("circle", (u) => (u < 0.1 ? none() : circle(c.x, c.y, size * (0.6 + 2.4 * easeOut(clamp((u - 0.1) / 0.7))) * m, 0, 0.9 * (1 - clamp((u - 0.1) / 0.7)), 6 * px)), col);
      break;
    }
    case "smoke": { // ควันดำผุดจากพื้น (ใช้ภายใน)
      add("circle", (u) => circle(c.x, c.y, size * (1.7 + 0.7 * u) * m, 0.3 * Math.sin(Math.PI * clamp(u * 1.05))), "#221c2e");
      for (let k = 0; k < 16; k++) {
        const bx = (k / 16 - 0.5) * size * 1.3 * m;
        const rise = 0.5 + hash(k + 3) * 0.9;
        const sc = 0.7 + hash(k + 9) * 0.6;
        add("circle", (u) => circle(
          c.x + bx + Math.sin(u * 5 + k) * size * 0.08, c.y + size * 0.35 - u * size * rise * m,
          size * (0.3 + 0.55 * u) * sc * m, 0.45 * Math.sin(Math.PI * clamp(u * 1.08))), k % 3 ? "#2b2433" : "#4a3f5a");
      }
      break;
    }
  }
  return parts;
}

// ---------------------------------------------------------------
//  การปรากฏตัวของ token: ใช้ภาพสำเนาในเครื่องแต่ละคนเคลื่อนไหวเอง (ลื่น ไม่ซิงก์ทีละเฟรม)
//  ส่วน token จริง GM ซ่อนไว้ตอนเริ่ม แล้วเปิดให้เห็นครั้งเดียวตอนจบ
// ---------------------------------------------------------------
interface Geom { c: { x: number; y: number }; size: number; w: number; h: number; kx: number; off: { x: number; y: number }; img: TokenSnap["image"]; dpi: number; gridDpi: number; scale: number; }

function geomOf(snap: TokenSnap, dpi: number): Geom {
  const img = snap.image;
  const gridDpi = snap.grid?.dpi || img.width;
  const kx = (dpi / gridDpi) * snap.scale.x;
  const off = snap.grid?.offset ?? { x: img.width / 2, y: img.height / 2 };
  return {
    c: { x: snap.position.x + (img.width / 2 - off.x) * kx, y: snap.position.y + (img.height / 2 - off.y) * (dpi / gridDpi) * snap.scale.y },
    size: img.width * kx, w: img.width * kx, h: img.height * (dpi / gridDpi) * snap.scale.y,
    kx, off, img, dpi, gridDpi, scale: snap.scale.x,
  };
}

interface Pose { cx: number; cy: number; sx: number; sy: number; rot: number; }

const ENT_DUR: Record<string, number> = { pop: 0.7, drop: 1.1, slide: 0.75, spin: 0.9, rise: 1.1, warp: 0.9, lightning: 1.0, smoke: 1.5, beamin: 1.0 };
// จังหวะกระแทก (สัดส่วนของเวลา) ไว้สั่นหน้าจอ
const ENT_IMPACT: Record<string, number> = { drop: 0.5, warp: 0.3, lightning: 0.13, rise: 0.72, smoke: 0.75, beamin: 0.3 };

function poseFor(kind: EntranceType, u: number, g: Geom, idx: number, rot0: number): Pose {
  const P: Pose = { cx: g.c.x, cy: g.c.y, sx: 1, sy: 1, rot: rot0 };
  const size = g.size;
  const hide = () => { P.sx = P.sy = 0.001; };
  switch (kind) {
    case "pop": {
      const s = Math.max(0.001, easeOutBack(clamp(u / 0.85), 2.4));
      P.sx = P.sy = s;
      P.rot = rot0 + Math.sin(u * 16) * (1 - u) * 9;
      break;
    }
    case "drop": {
      const H0 = size * 5;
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
      P.rot = rot0 - 720 * (1 - e);
      P.cy = g.c.y - Math.sin(Math.PI * u) * size * 0.55;
      const s = Math.max(0.001, easeOutBack(clamp(u / 0.8), 1.3));
      P.sx = P.sy = s;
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

// ตำแหน่งของ item ภาพ จากจุดกึ่งกลางและท่าทาง
function imgPos(g: Geom, P: Pose) {
  const ox = (g.img.width / 2 - g.off.x) * (g.dpi / g.gridDpi) * g.scale * P.sx;
  const oy = (g.img.height / 2 - g.off.y) * (g.dpi / g.gridDpi) * g.scale * P.sy;
  const th = (P.rot * Math.PI) / 180;
  return { x: P.cx - (ox * Math.cos(th) - oy * Math.sin(th)), y: P.cy - (ox * Math.sin(th) + oy * Math.cos(th)) };
}

// สั่นหน้าจอสั้นๆ ในเครื่องตัวเอง (ไม่ซิงก์กับใคร) ตอน token กระแทก
async function cameraShake(amp: number, ms: number) {
  try {
    const pos = await OBR.viewport.getPosition();
    const t0 = performance.now();
    const id = window.setInterval(() => {
      const k = (performance.now() - t0) / ms;
      if (k >= 1) { window.clearInterval(id); OBR.viewport.setPosition(pos); return; }
      const a = amp * (1 - k) * (1 - k);
      OBR.viewport.setPosition({ x: pos.x + (Math.random() - 0.5) * 2 * a, y: pos.y + (Math.random() - 0.5) * 2 * a });
    }, 16);
  } catch {}
}

async function isGM() {
  try { return (await OBR.player.getRole()) === "GM"; } catch { return false; }
}

// ซ่อน/แสดง token จริง (เฉพาะ GM)
export async function setTokensVisible(ids: string[], visible: boolean) {
  try {
    if (ids.length === 0 || !(await OBR.scene.isReady())) return;
    await OBR.scene.items.updateItems(ids, (its: any[]) => { for (const it of its) it.visible = visible; });
  } catch {}
}

// ถ่ายข้อมูล token ไว้ใช้วาดเอฟเฟกต์ (GM อ่านได้แม้ token ถูกซ่อน)
export async function snapshotTokens(ids: string[]): Promise<Map<string, TokenSnap>> {
  const out = new Map<string, TokenSnap>();
  try {
    const items: any[] = await OBR.scene.items.getItems(ids);
    for (const it of items) {
      if (!it.image) continue;
      out.set(it.id, {
        image: { width: it.image.width, height: it.image.height, mime: it.image.mime, url: it.image.url },
        grid: { dpi: it.grid?.dpi || it.image.width, offset: { ...(it.grid?.offset ?? { x: it.image.width / 2, y: it.image.height / 2 }) } },
        position: { ...it.position }, scale: { ...it.scale }, rotation: it.rotation || 0, layer: it.layer || "CHARACTER",
      });
    }
  } catch {}
  return out;
}

const hiddenByUs = new Set<string>();

// เรียกตอนทรานซิชันเริ่ม: ซ่อน token ที่จะปรากฏตัว (เฉพาะ GM) ให้ไปโผล่หลังกระจกแตก
export async function prepareEntrances(list?: TokenFx[]) {
  try {
    const ents = (list || []).filter((f) => f.entrance && f.entrance !== "none");
    if (ents.length === 0 || !(await isGM())) return;
    const ids = ents.map((f) => f.tokenId);
    ids.forEach((i) => hiddenByUs.add(i));
    await setTokensVisible(ids, false);
    // กันค้าง: ถ้าเอฟเฟกต์ไม่ถูกเล่นภายใน 25 วินาที ให้ token กลับมาเห็นเอง
    window.setTimeout(async () => {
      const left = ids.filter((i) => hiddenByUs.has(i));
      left.forEach((i) => hiddenByUs.delete(i));
      await setTokensVisible(left, true);
    }, 25000);
  } catch {}
}

// ---------------------------------------------------------------
interface FxJob {
  type: "fx"; fx: TokenFx; parts: PartDef[]; ids: string[];
  start: number; dur: number; created: boolean; done: boolean;
}
interface EntJob {
  type: "ent"; fx: TokenFx; snap: TokenSnap; geom: Geom; kind: EntranceType; idx: number;
  start: number; dur: number; imgId: string; created: boolean; hid: boolean; revealed: boolean; shook: boolean; endAt: number; done: boolean;
}
type Job = FxJob | EntJob;
type Up = { t: "shape"; u: Upd; kind: "circle" | "rect" } | { t: "img"; pos: { x: number; y: number }; sx: number; sy: number; rot: number };

export async function runTokenFx(list: TokenFx[]) {
  try {
    const todo = (list || []).filter((f) => (f.effect && f.effect !== "none") || (f.entrance && f.entrance !== "none"));
    if (todo.length === 0 || !(await OBR.scene.isReady())) return;
    const gm = await isGM();
    const dpi: number = await OBR.scene.grid.getDpi();
    // ถ้าไม่มีข้อมูลที่ส่งมา ลองอ่านจากแมพ
    const missing = todo.filter((f) => !f.snap).map((f) => f.tokenId);
    const fallback = missing.length ? await snapshotTokens(missing) : new Map<string, TokenSnap>();

    const t0 = performance.now();
    const jobs: Job[] = [];
    const addFx = (fx: TokenFx, g: Geom, delayMs: number) => {
      const parts = partsFor(fx, g.c, g.size);
      if (parts.length) jobs.push({ type: "fx", fx, parts, ids: [], start: t0 + delayMs, dur: Math.max(300, (fx.duration || 1.2) * 1000), created: false, done: false });
    };

    todo.forEach((fx, idx) => {
      const snap = fx.snap || fallback.get(fx.tokenId);
      if (!snap) return;
      const g = geomOf(snap, dpi);
      const delay = Math.max(0, fx.delay || 0) * 1000;
      const base = { ...fx };

      if (fx.entrance && fx.entrance !== "none") {
        const dur = (ENT_DUR[fx.entrance] || 0.8) * 1000;
        jobs.push({ type: "ent", fx, snap, geom: g, kind: fx.entrance, idx, start: t0 + delay, dur, imgId: "", created: false, hid: false, revealed: false, shook: false, endAt: 0, done: false });
        // เอฟเฟกต์ประกอบการปรากฏตัวแต่ละแบบ
        switch (fx.entrance) {
          case "pop": addFx({ ...base, effect: "shockwave", duration: 0.7, size: 0.8 }, g, delay + dur * 0.15); break;
          case "drop":
            addFx({ ...base, effect: "dust", duration: 0.8 }, g, delay + dur * 0.5);
            addFx({ ...base, effect: "shockwave", duration: 0.7, size: 0.9 }, g, delay + dur * 0.5);
            break;
          case "slide":
            addFx({ ...base, effect: "streak", duration: 0.5, dir: idx % 2 === 0 ? -1 : 1 }, g, delay);
            addFx({ ...base, effect: "dust", duration: 0.7 }, g, delay + dur * 0.62);
            break;
          case "rise": addFx({ ...base, effect: "magic", duration: 1.5, size: 1.0 }, g, delay); break;
          case "warp":
            addFx({ ...base, effect: "flash", duration: 0.5, size: 1.5 }, g, delay + dur * 0.28);
            addFx({ ...base, effect: "shockwave", duration: 0.7, size: 1.0 }, g, delay + dur * 0.3);
            break;
          case "spin": addFx({ ...base, effect: "aura", duration: 0.9, size: 1.0 }, g, delay); break;
          case "lightning":
            addFx({ ...base, effect: "lightning", duration: 1.0 }, g, delay);
            addFx({ ...base, effect: "shockwave", duration: 0.8, size: 1.1 }, g, delay + dur * 0.13);
            break;
          case "smoke": addFx({ ...base, effect: "smoke", duration: 1.5 }, g, delay); break;
          case "beamin":
            addFx({ ...base, effect: "beam", duration: 1.0, size: 1.0 }, g, delay);
            addFx({ ...base, effect: "shockwave", duration: 0.8, size: 1.0 }, g, delay + dur * 0.3);
            break;
        }
      }
      if (fx.effect && fx.effect !== "none") addFx(fx, g, delay);
    });
    if (jobs.length === 0) return;

    let busy = false;
    const timer = window.setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        const now = performance.now();
        const toAdd: any[] = [];
        const toDel: string[] = [];
        const ups = new Map<string, Up>();
        const hideIds: string[] = [];
        const showIds: string[] = [];

        for (const job of jobs) {
          if (job.done) continue;
          const u = (now - job.start) / job.dur;
          if (u < 0) continue;

          if (job.type === "ent") {
            if (!job.created) {
              const P0 = poseFor(job.kind, 0, job.geom, job.idx, job.snap.rotation);
              const img = buildImage(job.snap.image, job.snap.grid)
                .position(imgPos(job.geom, P0))
                .scale({ x: job.snap.scale.x * P0.sx, y: job.snap.scale.y * P0.sy })
                .rotation(P0.rot)
                .layer(job.snap.layer).locked(true).disableHit(true)
                .build();
              job.imgId = img.id;
              toAdd.push(img);
              job.created = true;
              if (gm && !job.hid) { hideIds.push(job.fx.tokenId); job.hid = true; }
            }
            if (!job.shook && job.fx.shake !== false && ENT_IMPACT[job.kind] !== undefined && u >= ENT_IMPACT[job.kind]) {
              job.shook = true;
              cameraShake(9 * Math.min(2, Math.max(0.6, job.geom.size / 140 * 0.6 + 0.5)), 320);
            }
            const uu = clamp(u);
            const P = poseFor(job.kind, uu, job.geom, job.idx, job.snap.rotation);
            ups.set(job.imgId, { t: "img", pos: imgPos(job.geom, P), sx: job.snap.scale.x * P.sx, sy: job.snap.scale.y * P.sy, rot: P.rot });
            if (u >= 1 && !job.revealed) {
              job.revealed = true;
              job.endAt = now + 160;
              if (gm) { showIds.push(job.fx.tokenId); hiddenByUs.delete(job.fx.tokenId); }
            }
            if (job.revealed && now >= job.endAt) { toDel.push(job.imgId); job.done = true; }
            continue;
          }

          if (!job.created) {
            const shapes = job.parts.map((p) => {
              const up = p.update(0);
              const col = p.color || job.fx.color;
              let b = buildShape()
                .shapeType(p.kind === "circle" ? "CIRCLE" : "RECTANGLE")
                .width(Math.max(1, up.w)).height(Math.max(1, up.h))
                .position(p.kind === "circle" ? { x: up.x, y: up.y } : { x: up.x - up.w / 2, y: up.y - up.h / 2 })
                .fillColor(col).fillOpacity(0)
                .strokeColor(col).strokeOpacity(0).strokeWidth(0)
                .layer("ATTACHMENT").locked(true).disableHit(true);
              if (p.dash) b = b.strokeDash(p.dash);
              return b.build();
            });
            job.ids = shapes.map((s: any) => s.id);
            toAdd.push(...shapes);
            job.created = true;
          }
          if (u >= 1) { toDel.push(...job.ids); job.done = true; continue; }
          job.parts.forEach((p, i) => ups.set(job.ids[i], { t: "shape", u: p.update(u), kind: p.kind }));
        }

        // ส่งเข้าแมพรวมเป็นชุดเดียว (ลดจำนวนครั้งที่คุยกับ Owlbear ให้ลื่นที่สุด)
        if (toAdd.length) await OBR.scene.local.addItems(toAdd);
        if (ups.size) {
          await OBR.scene.local.updateItems([...ups.keys()], (its: any[]) => {
            for (const it of its) {
              const up = ups.get(it.id);
              if (!up) continue;
              if (up.t === "img") {
                it.position = up.pos;
                it.scale = { x: up.sx, y: up.sy };
                it.rotation = up.rot;
              } else {
                const w = Math.max(1, up.u.w), h = Math.max(1, up.u.h);
                it.width = w; it.height = h;
                if (up.kind === "circle") it.position = { x: up.u.x, y: up.u.y };
                else {
                  const th = ((up.u.rot || 0) * Math.PI) / 180;
                  it.position = {
                    x: up.u.x - ((w / 2) * Math.cos(th) - (h / 2) * Math.sin(th)),
                    y: up.u.y - ((w / 2) * Math.sin(th) + (h / 2) * Math.cos(th)),
                  };
                }
                it.rotation = up.u.rot || 0;
                it.style.fillOpacity = clamp(up.u.fo);
                it.style.strokeOpacity = clamp(up.u.so);
                it.style.strokeWidth = up.u.sw;
              }
            }
          });
        }
        if (hideIds.length) await setTokensVisible(hideIds, false);
        if (showIds.length) await setTokensVisible(showIds, true);
        if (toDel.length) await OBR.scene.local.deleteItems(toDel);
        if (jobs.every((j) => j.done)) window.clearInterval(timer);
      } catch {
        // ข้ามเฟรมที่พัง ไม่ให้กระทบส่วนอื่น
      } finally {
        busy = false;
      }
    }, 16);

    // กันค้าง: ถ้ายังมี token ที่ซ่อนอยู่หลังเอฟเฟกต์ควรจบแล้ว ให้คืนค่า
    const lastEnd = Math.max(...todo.map((f) => (f.delay || 0) * 1000)) + 6000;
    window.setTimeout(async () => {
      if (!gm) return;
      const left = todo.map((f) => f.tokenId).filter((i) => hiddenByUs.has(i));
      left.forEach((i) => hiddenByUs.delete(i));
      await setTokensVisible(left, true);
    }, lastEnd);
  } catch {}
}
