import OBR from "@owlbear-rodeo/sdk";
import { FX_JOB_KEY, FX_MODAL_ID, TokenFx, TokenSnap } from "./shared";
import { clamp, easeOut, hash, lerp, Geom, geomOf, poseFor, Pose, ENT_DUR, ENT_IMPACT } from "./entrance";
import { hideTokens, markRevealed, showTokens } from "./tokenFx";

// หน้าโปร่งใสเต็มจอ วาดการปรากฏตัวและเอฟเฟกต์ของ token ด้วย canvas (ลื่น 60 เฟรม)
const canvas = document.getElementById("c") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
const TAU = Math.PI * 2;
let W = 0, H = 0, DPR = 1;
const view = { ox: 0, oy: 0, s: 1 }; // พิกัดแมพ -> พิกัดหน้าจอ

type RGB = [number, number, number];
const hexRgb = (h: string): RGB => {
  const v = (h || "#8f7bff").replace("#", "");
  return [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) || 0) as RGB;
};
const mixRgb = (a: RGB, b: RGB, k: number): RGB => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)].map(Math.round) as RGB;
const WHITE: RGB = [255, 255, 255];
const rgba = (c: RGB, a: number) => `rgba(${c[0]},${c[1]},${c[2]},${clamp(a)})`;

// ---------- ตัวช่วยวาด ----------
function glow(x: number, y: number, r: number, c: RGB, a: number) {
  if (a <= 0.004 || r <= 0.5) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, rgba(c, a));
  g.addColorStop(0.4, rgba(c, a * 0.45));
  g.addColorStop(1, rgba(c, 0));
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
}
function glowEllipse(x: number, y: number, rx: number, ry: number, c: RGB, a: number) {
  if (a <= 0.004 || rx <= 0.5) return;
  ctx.save();
  ctx.translate(x, y); ctx.scale(1, ry / rx);
  glow(0, 0, rx, c, a);
  ctx.restore();
}
function ringEllipse(x: number, y: number, rx: number, c: RGB, a: number, lw: number, rot = 0, dash?: number[], dashOff = 0, half?: "back" | "front") {
  if (a <= 0.004 || rx <= 0.5) return;
  // half: วาดเฉพาะครึ่งวงด้านหลัง (ครึ่งบน) หรือด้านหน้า (ครึ่งล่าง) เพื่อให้ token ยืนอยู่ "ในวง"
  const a0 = half === "back" ? Math.PI : half === "front" ? 0 : rot;
  const a1 = half === "back" ? TAU : half === "front" ? Math.PI : rot + TAU;
  ctx.save();
  ctx.translate(x, y); ctx.scale(1, 0.38);
  if (dash) { ctx.setLineDash(dash); ctx.lineDashOffset = dashOff; }
  for (const [w, col, al] of [[lw * 3.2, c, a * 0.22], [lw, c, a * 0.95], [lw * 0.35, WHITE, a * 0.9]] as [number, RGB, number][]) {
    ctx.strokeStyle = rgba(col, al);
    ctx.lineWidth = w / 0.69;
    ctx.beginPath(); ctx.arc(0, 0, rx, a0, a1); ctx.stroke();
  }
  ctx.restore();
}
function star4(x: number, y: number, r: number, rot: number) {
  ctx.save();
  ctx.translate(x, y); ctx.rotate(rot);
  ctx.beginPath();
  ctx.moveTo(0, -r); ctx.quadraticCurveTo(r * 0.12, -r * 0.12, r, 0); ctx.quadraticCurveTo(r * 0.12, r * 0.12, 0, r);
  ctx.quadraticCurveTo(-r * 0.12, r * 0.12, -r, 0); ctx.quadraticCurveTo(-r * 0.12, -r * 0.12, 0, -r);
  ctx.closePath(); ctx.fill();
  ctx.restore();
}
const S = (v: number) => v * view.s;

// ---------- งาน ----------
type Kind = TokenFx["effect"];
interface Eff { kind: Kind; color: string; start: number; dur: number; m: number; dir: number; seed: number; }
interface Job {
  fx: TokenFx; snap: TokenSnap; g: Geom; idx: number;
  img: HTMLImageElement | null; sil: HTMLCanvasElement | null;
  start: number; entDur: number; effs: Eff[];
  trail: { t: number; p: Pose }[];
  revealed: boolean; shook: boolean; end: number;
}
const jobs: Job[] = [];
let gm = false;
let shakeEv: { t: number; amp: number }[] = [];

function makeSilhouette(img: HTMLImageElement): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = img.naturalWidth || 150; c.height = img.naturalHeight || 150;
  const g = c.getContext("2d")!;
  g.drawImage(img, 0, 0, c.width, c.height);
  g.globalCompositeOperation = "source-in";
  g.fillStyle = "#ffffff";
  g.fillRect(0, 0, c.width, c.height);
  return c;
}

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url) return resolve(null);
    const im = new Image();
    const timer = setTimeout(() => resolve(null), 4000);
    im.onload = () => { clearTimeout(timer); resolve(im); };
    im.onerror = () => { clearTimeout(timer); resolve(null); };
    im.src = url;
  });
}

// ---------- เอฟเฟกต์ ----------
// อยู่หลัง token ทั้งหมด: วงเวท รัศมีแสง ควัน รอยแตกบนพื้น เส้นความเร็ว
const BACK: Kind[] = ["magic", "rays", "smoke", "crack", "streak"];
// แยกสองชั้น: ครึ่งวงด้านหลัง/พื้นเรืองแสงอยู่หลัง token ส่วนครึ่งวงด้านหน้า/ประกายอยู่หน้า
const MIXED: Kind[] = ["shockwave", "aura", "heal", "lightning", "beam"];

function drawEff(e: Eff, job: Job, u: number, layer: "back" | "front") {
  if (!MIXED.includes(e.kind) && (layer === "back") !== BACK.includes(e.kind)) return;
  const B = layer === "back", F = layer === "front";
  const g = job.g, m = e.m;
  const base = hexRgb(e.color);
  const hi = mixRgb(base, WHITE, 0.6);
  const [cx, cy] = [view.ox + g.c.x * view.s, view.oy + g.c.y * view.s];
  const Sz = S(g.size), Bd = S(g.body), Hh = S(g.h);
  const gx = view.ox + g.ground.x * view.s; // จุดวางเอฟเฟกต์บนพื้น (ของ token เต็มตัวคือตำแหน่งเท้า)
  const fy = view.oy + g.ground.y * view.s;
  ctx.save();
  ctx.globalCompositeOperation = "lighter";
  ctx.lineCap = "round"; ctx.lineJoin = "round";

  switch (e.kind) {
    case "shockwave": {
      const p0 = clamp(u / 0.25);
      if (B) {
        glow(gx, fy, Sz * 1.1 * m, hi, 0.65 * (1 - p0));
        glowEllipse(gx, fy, Sz * (0.8 + 1.4 * easeOut(u)) * m, Sz * 0.3 * m, base, 0.35 * Math.pow(1 - u, 2));
      }
      for (let i = 0; i < 3; i++) {
        const p = clamp((u - i * 0.12) / 0.78);
        if (p <= 0) continue;
        const rx = Sz * (0.35 + 2.0 * easeOut(p)) * m;
        const a = Math.pow(1 - p, 1.4);
        ringEllipse(gx, fy, rx, i === 2 ? hi : base, a, Sz * 0.09 * (1 - p) + 2, 0, undefined, 0, B ? "back" : "front");
      }
      break;
    }
    case "flash": {
      glow(cx, cy, Bd * (1.2 + 2.2 * u) * m, base, 0.6 * Math.pow(1 - u, 2));
      glow(cx, cy, Bd * (0.7 + 1.1 * u) * m, WHITE, 0.95 * Math.pow(1 - u, 2.5));
      const w = Bd * (2 + 5 * easeOut(u)) * m, h = Bd * 0.07 * (1 - u) + 1;
      const lg = ctx.createLinearGradient(cx - w, 0, cx + w, 0);
      lg.addColorStop(0, rgba(WHITE, 0)); lg.addColorStop(0.5, rgba(WHITE, 0.9 * (1 - u))); lg.addColorStop(1, rgba(WHITE, 0));
      ctx.fillStyle = lg; ctx.fillRect(cx - w, cy - h / 2, w * 2, h);
      break;
    }
    case "aura": {
      const env = Math.sin(Math.PI * u);
      const rr = Sz * (0.95 + 0.06 * Math.sin(u * 16)) * m;
      if (B) {
        glowEllipse(gx, fy, Sz * 1.5 * m, Sz * 0.5 * m, base, 0.5 * env);
        ringEllipse(gx, fy, rr, hi, 0.8 * env, Sz * 0.03 + 1, 0, undefined, 0, "back");
      } else {
        ringEllipse(gx, fy, rr, hi, 0.8 * env, Sz * 0.03 + 1, 0, undefined, 0, "front");
        for (let k = 0; k < 28; k++) {
          const q = (u * 1.7 + hash(k) * 1.3) % 1;
          const x = gx + (hash(k + 40) - 0.5) * Sz * 1.1 * m + Math.sin(q * 7 + k) * Sz * 0.06;
          const y = fy - q * Math.max(Sz * 1.7, Hh * 1.05) * m;
          const a = Math.sin(Math.PI * q) * env;
          glow(x, y, Sz * (0.05 + 0.07 * hash(k + 9)) * m * (1 - q * 0.4), k % 3 ? base : hi, a * 0.9);
        }
      }
      break;
    }
    case "burst": {
      const N = 40;
      for (let k = 0; k < N; k++) {
        const a = hash(k) * TAU;
        const v = Bd * (1.2 + hash(k + 7) * 2.2) * m;
        const tt = u * 0.9;
        const pos = (t: number) => ({ x: cx + Math.cos(a) * v * t, y: cy + Math.sin(a) * v * t + Bd * 2.4 * t * t });
        const p1 = pos(tt), p2 = pos(Math.max(0, tt - 0.07));
        const al = Math.pow(1 - u, 1.2);
        ctx.strokeStyle = rgba(k % 2 ? hi : base, al * 0.85);
        ctx.lineWidth = Bd * 0.03 * (1 - 0.6 * u) + 1;
        ctx.beginPath(); ctx.moveTo(p2.x, p2.y); ctx.lineTo(p1.x, p1.y); ctx.stroke();
        glow(p1.x, p1.y, Bd * 0.07 * m * (1 - u * 0.5), k % 2 ? WHITE : hi, al);
      }
      glow(cx, cy, Bd * (0.5 + 1.2 * u) * m, hi, 0.5 * Math.pow(1 - u, 2));
      break;
    }
    case "beam": {
      const w = Sz * 0.62 * m * (1 - 0.35 * u);
      const env = Math.pow(1 - u, 1.3) * Math.min(1, u * 9);
      if (B) {
      const hg = ctx.createLinearGradient(cx - w, 0, cx + w, 0);
      hg.addColorStop(0, rgba(base, 0)); hg.addColorStop(0.3, rgba(base, 0.55 * env)); hg.addColorStop(0.5, rgba(WHITE, 0.95 * env));
      hg.addColorStop(0.7, rgba(base, 0.55 * env)); hg.addColorStop(1, rgba(base, 0));
      // ค่อยๆ จางด้านบน
      const steps = 14;
      for (let i = 0; i < steps; i++) {
        const y0 = lerp(Math.max(0, cy - Sz * 9), fy, i / steps), y1 = lerp(Math.max(0, cy - Sz * 9), fy, (i + 1) / steps);
        ctx.globalAlpha = Math.pow((i + 1) / steps, 0.9);
        ctx.fillStyle = hg;
        ctx.fillRect(cx - w, y0, w * 2, y1 - y0 + 1);
      }
      ctx.globalAlpha = 1;
      for (let k = 0; k < 20; k++) {
        const q = (u * 2 + hash(k) * 1.4) % 1;
        glow(cx + (hash(k + 3) - 0.5) * w * 1.6, fy - q * Math.max(Sz * 4, Hh * 1.8), Sz * 0.05 * m, hi, Math.sin(Math.PI * q) * env);
      }
      glowEllipse(gx, fy, Sz * (1.1 + 0.9 * u) * m, Sz * 0.38 * m, hi, 0.8 * env);
      }
      ringEllipse(gx, fy, Sz * (0.6 + 2 * easeOut(u)) * m, WHITE, 0.8 * (1 - u), Sz * 0.05 * (1 - u) + 1, 0, undefined, 0, B ? "back" : "front");
      break;
    }
    case "magic": {
      const env = u < 0.18 ? easeOut(u / 0.18) : u > 0.82 ? 1 - (u - 0.82) / 0.18 : 1;
      const grow = 0.45 + 0.55 * easeOut(Math.min(1, u / 0.35));
      const R = Sz * 1.35 * m * grow;
      const lw = Sz * 0.022 + 1;
      glowEllipse(gx, fy, R * 1.25, R * 0.5, base, 0.55 * env);
      // วงนอกกับวงในสวนทางกัน มีลายขีดวิ่ง
      ringEllipse(gx, fy, R, base, env, lw);
      ringEllipse(gx, fy, R * 1.07, hi, env * 0.8, lw * 0.5);
      ringEllipse(gx, fy, R * 0.78, hi, env * 0.9, lw * 0.8, 0, [R * 0.18, R * 0.1], -u * R * 2.4);
      ringEllipse(gx, fy, R * 0.52, base, env * 0.9, lw * 0.7, 0, [R * 0.08, R * 0.08], u * R * 2);
      // รูปดาวหกแฉก + ลายสัญลักษณ์ หมุนบนพื้น
      ctx.save();
      ctx.translate(gx, fy); ctx.scale(1, 0.38);
      ctx.rotate(u * 2.2);
      for (let tri = 0; tri < 2; tri++) {
        ctx.beginPath();
        for (let k = 0; k < 3; k++) {
          const a = tri * Math.PI / 3 + (k * TAU) / 3 - Math.PI / 2;
          const px = Math.cos(a) * R * 0.76, py = Math.sin(a) * R * 0.76;
          if (k) ctx.lineTo(px, py); else ctx.moveTo(px, py);
        }
        ctx.closePath();
        ctx.strokeStyle = rgba(base, env * 0.35); ctx.lineWidth = lw * 3.5; ctx.stroke();
        ctx.strokeStyle = rgba(hi, env * 0.95); ctx.lineWidth = lw * 0.9; ctx.stroke();
      }
      for (let k = 0; k < 12; k++) {
        const a = (k / 12) * TAU;
        ctx.fillStyle = rgba(WHITE, env * 0.9);
        ctx.save(); ctx.translate(Math.cos(a) * R * 0.93, Math.sin(a) * R * 0.93); ctx.rotate(a);
        ctx.fillRect(-R * 0.025, -R * 0.07, R * 0.05, R * 0.14);
        ctx.restore();
      }
      ctx.restore();
      // แสงพุ่งขึ้นจากวง
      for (let k = 0; k < 8; k++) glowEllipse(cx, fy - k * Math.max(Sz * 0.28, Hh * 0.14), R * 0.5, R * 0.2, hi, 0.13 * env * (1 - k / 8));
      for (let k = 0; k < 22; k++) {
        const q = (u * 1.6 + hash(k) * 1.2) % 1;
        const a = hash(k + 5) * TAU, rr = hash(k + 11) * R * 0.7;
        glow(gx + Math.cos(a) * rr, fy + Math.sin(a) * rr * 0.38 - q * Math.max(Sz * 2, Hh * 1.2), Sz * 0.045, k % 2 ? WHITE : hi, Math.sin(Math.PI * q) * env);
      }
      break;
    }
    case "slash": {
      const L = Bd * 2.6 * m;
      [-38, 30, -85].forEach((deg, i) => {
        const p = clamp((u - i * 0.13) / 0.4);
        if (p <= 0 || p >= 1) return;
        const a = (deg * Math.PI) / 180;
        const reveal = easeOut(Math.min(1, p * 1.6));
        const fade = 1 - clamp((p - 0.5) / 0.5);
        const x0 = cx - Math.cos(a) * L / 2, y0 = cy - Math.sin(a) * L / 2;
        const x1 = cx + Math.cos(a) * L / 2, y1 = cy + Math.sin(a) * L / 2;
        const nx = -Math.sin(a), ny = Math.cos(a);
        const bend = L * 0.1;
        ctx.setLineDash([L * 1.2 * reveal, L * 3]);
        for (const [w, col, al] of [[Bd * 0.16, base, 0.35], [Bd * 0.07, base, 0.9], [Bd * 0.03, WHITE, 1]] as [number, RGB, number][]) {
          ctx.strokeStyle = rgba(col, al * fade);
          ctx.lineWidth = w * (1 - 0.5 * p);
          ctx.beginPath(); ctx.moveTo(x0, y0);
          ctx.quadraticCurveTo(cx + nx * bend, cy + ny * bend, x1, y1);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        glow(lerp(x0, x1, reveal), lerp(y0, y1, reveal), Bd * 0.3, hi, 0.7 * fade);
      });
      break;
    }
    case "rays": {
      const env = Math.sin(Math.PI * clamp(u * 1.05));
      const N = 16;
      for (let k = 0; k < N; k++) {
        const a = (k / N) * TAU + u * 0.5;
        const L = Bd * (1.2 + 3.2 * easeOut(u)) * m * (k % 2 ? 0.75 : 1);
        const wdt = (k % 2 ? 0.035 : 0.06);
        const gr = ctx.createRadialGradient(cx, cy, Bd * 0.3, cx, cy, L);
        gr.addColorStop(0, rgba(k % 2 ? WHITE : base, 0.75 * env)); gr.addColorStop(1, rgba(base, 0));
        ctx.fillStyle = gr;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + Math.cos(a - wdt) * L, cy + Math.sin(a - wdt) * L);
        ctx.lineTo(cx + Math.cos(a + wdt) * L, cy + Math.sin(a + wdt) * L);
        ctx.closePath(); ctx.fill();
      }
      glow(cx, cy, Bd * 1.4 * m, hi, 0.5 * env);
      break;
    }
    case "heal": {
      const env = Math.sin(Math.PI * u);
      if (B) { glowEllipse(gx, fy, Sz * 1.2 * m, Sz * 0.4 * m, base, 0.4 * env); break; }
      for (let k = 0; k < 22; k++) {
        const q = (u * 1.4 + hash(k) * 1.2) % 1;
        const x = gx + (hash(k + 30) - 0.5) * Sz * 1.3 * m + Math.sin(q * 6 + k) * Sz * 0.07;
        const y = fy + Sz * 0.1 - q * Math.max(Sz * 1.9, Hh * 1.15) * m;
        const a = Math.sin(Math.PI * q) * env;
        glow(x, y, Sz * 0.12 * m, base, a * 0.7);
        ctx.fillStyle = rgba(WHITE, a);
        star4(x, y, Sz * (0.05 + 0.05 * hash(k + 2)) * m, q * 3 + k);
      }
      break;
    }
    case "dust": {
      ctx.globalCompositeOperation = "source-over";
      for (let k = 0; k < 14; k++) {
        const side = k < 7 ? -1 : 1;
        const sp = 0.4 + hash(k + 20) * 0.8;
        const x = gx + side * Sz * (0.25 + 1.1 * easeOut(u)) * sp;
        const y = fy - Math.sin(Math.PI * u) * Sz * 0.12 * hash(k);
        const r = Sz * (0.14 + 0.3 * u) * (0.7 + hash(k + 9) * 0.6);
        glow(x, y, r, [205, 190, 160], 0.55 * (1 - u));
      }
      break;
    }
    case "streak": {
      const dir = e.dir || 1;
      for (let k = 0; k < 8; k++) {
        const y = cy + (k - 3.5) * Sz * 0.14;
        const len = Sz * (1.6 + hash(k) * 1.4);
        const x0 = cx + dir * Sz * (0.7 + hash(k + 4) * 0.6);
        const lg = ctx.createLinearGradient(x0, 0, x0 + dir * len, 0);
        lg.addColorStop(0, rgba(k % 2 ? WHITE : hi, 0.85 * (1 - u))); lg.addColorStop(1, rgba(base, 0));
        ctx.fillStyle = lg;
        ctx.fillRect(Math.min(x0, x0 + dir * len), y - Sz * 0.012, len, Sz * (k % 2 ? 0.025 : 0.045));
      }
      break;
    }
    case "lightning": {
      const vis = u > 0.4 ? 0 : (u < 0.12 ? 1 : 0.55 + 0.45 * Math.sin(u * 110)) * (1 - clamp((u - 0.24) / 0.16));
      if (F && vis > 0.01) {
        const sx = cx + (hash(e.seed) - 0.5) * Bd * 1.4;
        const ty = g.tall ? cy - Hh * 0.2 : cy;
        const pts: { x: number; y: number }[] = [{ x: sx, y: -20 }];
        const N = 14;
        for (let i = 1; i < N; i++) {
          const f = i / N;
          pts.push({ x: lerp(sx, cx, f) + (hash(e.seed + i * 3) - 0.5) * Bd * 0.8 * (1 - f * 0.7), y: lerp(-20, ty, f) });
        }
        pts.push({ x: cx, y: ty });
        const stroke = (w: number, col: RGB, al: number) => {
          ctx.strokeStyle = rgba(col, al * vis); ctx.lineWidth = w;
          ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y))); ctx.stroke();
        };
        stroke(Bd * 0.3, base, 0.25); stroke(Bd * 0.12, base, 0.7); stroke(Bd * 0.045, WHITE, 1);
        // กิ่งแตก
        for (let b = 0; b < 4; b++) {
          const p0 = pts[3 + b * 2];
          const dx = (hash(e.seed + b * 11) - 0.5) * Bd * 1.8, dy = Bd * (0.6 + hash(e.seed + b) * 0.8);
          ctx.strokeStyle = rgba(hi, 0.9 * vis); ctx.lineWidth = Bd * 0.03;
          ctx.beginPath(); ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p0.x + dx * 0.5, p0.y + dy * 0.5 + (hash(b) - 0.5) * Bd * 0.2);
          ctx.lineTo(p0.x + dx, p0.y + dy); ctx.stroke();
        }
      }
      if (u > 0.1) {
        const k = clamp((u - 0.1) / 0.6);
        if (F) {
          glow(cx, cy, Bd * (1.2 + 2.6 * k) * m, WHITE, 0.55 * Math.pow(1 - k, 2));
          glow(cx, cy, Bd * (1.6 + 3.0 * k) * m, base, 0.5 * Math.pow(1 - k, 2));
        }
        ringEllipse(gx, fy, Bd * (0.4 + 2.2 * easeOut(k)) * m, hi, (1 - k) * 0.9, Bd * 0.08 * (1 - k) + 1, 0, undefined, 0, B ? "back" : "front");
      }
      break;
    }
    case "smoke": {
      ctx.globalCompositeOperation = "source-over";
      const env = Math.sin(Math.PI * clamp(u * 1.05));
      glowEllipse(gx, fy, Sz * 1.7 * m, Sz * 0.55 * m, [34, 28, 46], 0.7 * env);
      for (let k = 0; k < 22; k++) {
        const bx = (hash(k) - 0.5) * Sz * 1.4 * m;
        const rise = 0.5 + hash(k + 3) * 1.0;
        const sc = 0.7 + hash(k + 9) * 0.7;
        const x = gx + bx + Math.sin(u * 5 + k) * Sz * 0.1;
        const y = fy - u * Math.max(Sz, Hh * 0.6) * rise * m;
        const r = Sz * (0.3 + 0.6 * u) * sc * m;
        glow(x, y, r, k % 3 ? [43, 36, 51] : [74, 63, 90], 0.55 * env);
      }
      break;
    }
    case "marker": { // แสดงตำแหน่งที่ระบบใช้วางเอฟเฟกต์ เพื่อปรับให้ตรง
      ctx.globalCompositeOperation = "source-over";
      const w = S(g.w), h = S(g.h);
      const al = Math.min(1, u * 8) * (1 - clamp((u - 0.85) / 0.15));
      ctx.setLineDash([8, 6]);
      ctx.strokeStyle = rgba(WHITE, 0.85 * al); ctx.lineWidth = 2;
      ctx.strokeRect(cx - w / 2, cy - h / 2, w, h);
      ctx.setLineDash([]);
      // จุดกลางรูป (เหลือง) = ที่ที่ออร่า/แฟลช/ฟ้าผ่าตกลง
      ctx.strokeStyle = rgba([255, 214, 74], al); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(cx - 16, cy); ctx.lineTo(cx + 16, cy); ctx.moveTo(cx, cy - 16); ctx.lineTo(cx, cy + 16); ctx.stroke();
      // จุดพื้น/เท้า (ฟ้า) = ที่ที่วงกระแทก วงเวท รอยแตก ฝุ่น ตกลง
      ctx.save(); ctx.translate(gx, fy); ctx.scale(1, 0.38);
      ctx.strokeStyle = rgba([90, 220, 255], al); ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(0, 0, Sz * 0.5, 0, TAU); ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = rgba([90, 220, 255], al); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(gx - 14, fy); ctx.lineTo(gx + 14, fy); ctx.moveTo(gx, fy - 14); ctx.lineTo(gx, fy + 14); ctx.stroke();
      ctx.font = "bold 15px system-ui, sans-serif"; ctx.textAlign = "left";
      ctx.lineWidth = 4; ctx.strokeStyle = `rgba(0,0,0,${0.8 * al})`;
      ctx.strokeText("กลางตัว", cx + 20, cy - 6); ctx.fillStyle = rgba([255, 214, 74], al); ctx.fillText("กลางตัว", cx + 20, cy - 6);
      ctx.strokeText(g.tall ? "พื้น/เท้า (เต็มตัว)" : "พื้น/เท้า", gx + 20, fy + 20); ctx.fillStyle = rgba([90, 220, 255], al); ctx.fillText(g.tall ? "พื้น/เท้า (เต็มตัว)" : "พื้น/เท้า", gx + 20, fy + 20);
      break;
    }
    case "crack": { // รอยแตกบนพื้นตอนกระแทก
      ctx.globalCompositeOperation = "source-over";
      const grow = easeOut(clamp(u / 0.25)), fade = 1 - clamp((u - 0.55) / 0.45);
      ctx.save();
      ctx.translate(gx, fy); ctx.scale(1, 0.38);
      for (let k = 0; k < 11; k++) {
        const L = Sz * (0.7 + hash(e.seed + k + 30) * 1.2) * m * grow;
        let x = 0, y = 0, ang = hash(e.seed + k) * TAU;
        ctx.beginPath(); ctx.moveTo(0, 0);
        for (let i = 1; i <= 5; i++) { ang += (hash(e.seed + k * 7 + i) - 0.5) * 0.9; x += Math.cos(ang) * L / 5; y += Math.sin(ang) * L / 5; ctx.lineTo(x, y); }
        ctx.strokeStyle = `rgba(20,14,10,${0.8 * fade})`; ctx.lineWidth = Sz * 0.04 + 1; ctx.stroke();
        ctx.globalCompositeOperation = "lighter";
        ctx.strokeStyle = rgba(base, 0.55 * fade * (1 - clamp((u - 0.3) / 0.4))); ctx.lineWidth = Sz * 0.014 + 1; ctx.stroke();
        ctx.globalCompositeOperation = "source-over";
      }
      ctx.restore();
      break;
    }
    case "debris": { // เศษหินกระเด็น
      ctx.globalCompositeOperation = "source-over";
      const al = 1 - clamp((u - 0.6) / 0.4);
      for (let k = 0; k < 18; k++) {
        const a = -Math.PI / 2 + (hash(k) - 0.5) * 2.3;
        const v = Sz * (1.2 + hash(k + 9) * 1.7) * m;
        const x = gx + Math.cos(a) * v * u, y = fy + Math.sin(a) * v * u + Sz * 3.6 * u * u;
        const r = Sz * (0.035 + hash(k + 4) * 0.055);
        ctx.save(); ctx.translate(x, y); ctx.rotate(hash(k + 2) * TAU + u * 9 * (hash(k) - 0.5));
        ctx.fillStyle = rgba(k % 3 ? [96, 82, 66] : [146, 130, 110], al);
        ctx.beginPath(); ctx.moveTo(-r, r * 0.6); ctx.lineTo(r * 1.1, 0); ctx.lineTo(-r * 0.3, -r); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
      break;
    }
    case "impact": { // เส้นพุ่งออกแบบอนิเมะ ตอนกระแทก
      const a = 1 - u;
      ctx.globalCompositeOperation = "source-over";
      for (let k = 0; k < 32; k++) {
        const ang = hash(k) * TAU;
        const r0 = Bd * (0.4 + hash(k + 3) * 0.25) * m * (1 + u * 1.4);
        const r1 = r0 + Bd * (0.5 + hash(k + 8) * 1.4) * m * (1 - u * 0.3);
        ctx.strokeStyle = rgba(WHITE, 0.92 * a);
        ctx.lineWidth = 1 + hash(k + 1) * 3 * a;
        ctx.beginPath(); ctx.moveTo(cx + Math.cos(ang) * r0, cy + Math.sin(ang) * r0); ctx.lineTo(cx + Math.cos(ang) * r1, cy + Math.sin(ang) * r1); ctx.stroke();
      }
      ctx.globalCompositeOperation = "lighter";
      glow(cx, cy, Bd * 0.9 * m, WHITE, 0.45 * a);
      break;
    }
  }
  ctx.restore();
}

// ---------- การวาด token ----------
function drawToken(job: Job, p: Pose, alpha: number, glowC: RGB | null, glowBlur: number, flash: number) {
  const g = job.g;
  const x = view.ox + p.cx * view.s, y = view.oy + p.cy * view.s;
  const w = S(g.w) * p.sx, h = S(g.h) * p.sy;
  if (w < 0.8 || h < 0.8 || alpha <= 0.002) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate((p.rot * Math.PI) / 180);
  ctx.globalAlpha = alpha;
  if (glowBlur > 0.5 && glowC) { ctx.shadowColor = rgba(glowC, 0.95); ctx.shadowBlur = glowBlur; }
  if (job.img) ctx.drawImage(job.img, -w / 2, -h / 2, w, h);
  else { ctx.fillStyle = "#6a7fb3"; ctx.beginPath(); ctx.ellipse(0, 0, w / 2, h / 2, 0, 0, TAU); ctx.fill(); }
  if (flash > 0.01 && job.sil) {
    ctx.shadowBlur = 0;
    ctx.globalAlpha = alpha * clamp(flash);
    ctx.drawImage(job.sil, -w / 2, -h / 2, w, h);
  }
  ctx.restore();
}

function drawShadow(job: Job, p: Pose) {
  const g = job.g;
  const fx = view.ox + g.ground.x * view.s, fy = view.oy + g.ground.y * view.s;
  const height = clamp((g.c.y - p.cy) / (Math.max(g.size, g.h * 0.7) * 3));
  const rx = S(g.w) * 0.46 * (1 - 0.45 * height) * Math.min(1, Math.max(p.sx, 0));
  if (rx < 1) return;
  ctx.save();
  ctx.translate(fx, fy); ctx.scale(1, 0.3);
  const gr = ctx.createRadialGradient(0, 0, 0, 0, 0, rx);
  gr.addColorStop(0, `rgba(0,0,0,${0.5 * (1 - 0.7 * height)})`); gr.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, rx, 0, TAU); ctx.fill();
  ctx.restore();
}

// ---------- วนเฟรม ----------
function frame(now: number): boolean {
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  // หรี่แสงรอบๆ เล็กน้อยให้เอฟเฟกต์เด่นขึ้น (เหมือนสปอตไลต์)
  {
    let dim = 0, sx = 0, sy = 0, n = 0;
    for (const j of jobs) {
      const s0 = j.start - 60, e0 = j.end;
      if (now >= s0 && now <= e0) {
        dim = Math.max(dim, clamp((now - s0) / 180) * clamp((e0 - now) / 350));
        sx += view.ox + j.g.c.x * view.s; sy += view.oy + j.g.c.y * view.s; n++;
      }
    }
    if (dim > 0.01 && n) {
      const gxv = sx / n, gyv = sy / n;
      const rg = ctx.createRadialGradient(gxv, gyv, S(150), gxv, gyv, Math.hypot(W, H) * 0.75);
      rg.addColorStop(0, `rgba(0,0,0,${0.06 * dim})`); rg.addColorStop(1, `rgba(0,0,0,${0.4 * dim})`);
      ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);
    }
  }
  // สั่นเบาๆ ตอนกระแทก
  let amp = 0;
  for (const ev of shakeEv) { const dt = (now - ev.t) / 1000; if (dt >= 0 && dt < 0.5) amp += ev.amp * Math.exp(-dt * 9); }
  ctx.save();
  if (amp > 0.2) ctx.translate((Math.random() - 0.5) * amp, (Math.random() - 0.5) * amp);

  let allDone = true;
  let flashScreen = 0;
  for (const job of jobs) {
    const kind = job.fx.entrance && job.fx.entrance !== "none" ? job.fx.entrance : null;
    const uEnt = kind ? (now - job.start) / job.entDur : 2;
    if (now < job.start && !(job.effs.some((e) => now >= e.start))) { allDone = false; continue; }

    // เอฟเฟกต์ชั้นหลัง
    for (const e of job.effs) { const u = (now - e.start) / e.dur; if (u >= 0 && u < 1) drawEff(e, job, u, "back"); }

    // ตัว token (เฉพาะกรณีมีการปรากฏตัว)
    if (kind && uEnt >= 0) {
      const u = clamp(uEnt);
      const pose = poseFor(kind, u, job.g, job.idx, job.snap.rotation);
      job.trail.push({ t: now, p: pose });
      while (job.trail.length > 40) job.trail.shift();
      if (uEnt < 1 + 0.16 / (job.entDur / 1000)) {
        const fade = uEnt > 1 ? 1 - clamp((uEnt - 1) * (job.entDur / 1000) / 0.16) : 1;
        let alpha = (kind === "pop" ? clamp(u / 0.1) : kind === "smoke" ? clamp(u / 0.3) : 1) * fade;
        let flash = 0;
        switch (kind) {
          case "pop": flash = 0.85 * (1 - clamp(u / 0.3)); break;
          case "drop": flash = u > 0.5 ? 0.7 * (1 - clamp((u - 0.5) / 0.14)) : 0; break;
          case "rise": flash = 0.9 * (1 - clamp(u / 0.35)); break;
          case "warp": flash = 1 - clamp((u - 0.3) / 0.25); break;
          case "lightning": flash = u > 0.13 ? 1 - clamp((u - 0.13) / 0.22) : 0; break;
          case "beamin": flash = u > 0.28 ? 1 - clamp((u - 0.28) / 0.3) : 0; break;
          case "slide": flash = 0.4 * (1 - u); break;
          case "spin": flash = 0.3 * (1 - u); break;
        }
        if (kind !== "warp" || u >= 0.3) drawShadow(job, pose);
        // ภาพเงาตามหลังตอนเคลื่อนที่เร็ว (ลากเงา)
        if ((kind === "slide" || kind === "spin" || (kind === "drop" && u < 0.5)) && u < 0.85) {
          for (const age of [0.1, 0.07, 0.04]) {
            const old = job.trail.find((q) => now - q.t >= age * 1000 - 8) ? [...job.trail].reverse().find((q) => now - q.t >= age * 1000) : null;
            if (old) drawToken(job, old.p, 0.22 * (1 - age * 4) * alpha, null, 0, 0);
          }
        }
        const base = hexRgb(job.fx.color);
        const gl = (1 - clamp(u / 0.65)) * S(job.g.size) * 0.22;
        drawToken(job, pose, alpha, mixRgb(base, WHITE, 0.4), gl, flash);
      }
      // เปิดให้เห็น token จริง (GM) ตอนท่าจบ
      if (uEnt >= 1 && !job.revealed) {
        job.revealed = true;
        if (gm) { showTokens([{ id: job.fx.tokenId, scale: job.snap.scale }]); }
        markRevealed([job.fx.tokenId]);
      }
      if (!job.shook && job.fx.shake !== false && ENT_IMPACT[kind] !== undefined && u >= ENT_IMPACT[kind]) {
        job.shook = true;
        shakeEv.push({ t: now, amp: 9 * Math.min(2.2, Math.max(0.7, S(job.g.size) / 90)) });
      }
      if (kind === "lightning" && uEnt >= 0 && uEnt < 0.4) flashScreen = Math.max(flashScreen, uEnt < 0.14 ? 0.3 * (uEnt / 0.14) : 0.3 * (1 - (uEnt - 0.14) / 0.26));
      if (kind === "warp" && uEnt > 0.25 && uEnt < 0.55) flashScreen = Math.max(flashScreen, 0.35 * (1 - (uEnt - 0.25) / 0.3));
    }

    // เอฟเฟกต์ชั้นหน้า
    for (const e of job.effs) { const u = (now - e.start) / e.dur; if (u >= 0 && u < 1) drawEff(e, job, u, "front"); }

    if (now < job.end) allDone = false;
  }
  ctx.restore();

  if (flashScreen > 0.01) { ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = `rgba(255,255,255,${flashScreen})`; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  return allDone;
}

// ---------- เริ่มงาน ----------
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  canvas.width = Math.round(W * DPR); canvas.height = Math.round(H * DPR);
}

async function refreshView() {
  try {
    const a = await OBR.viewport.transformPoint({ x: 0, y: 0 });
    const b = await OBR.viewport.transformPoint({ x: 1000, y: 0 });
    view.ox = a.x; view.oy = a.y; view.s = (b.x - a.x) / 1000 || 1;
  } catch {}
}

function demoSnap(idx: number): TokenSnap {
  const tall = new URLSearchParams(location.search).get("tall") === "1";
  if (tall) return demoTall(idx);
  const c = document.createElement("canvas");
  c.width = 300; c.height = 300;
  const g = c.getContext("2d")!;
  const gr = g.createLinearGradient(0, 0, 0, 300);
  gr.addColorStop(0, "#7aa0e0"); gr.addColorStop(1, "#27457f");
  g.fillStyle = gr; g.beginPath(); g.arc(150, 150, 140, 0, TAU); g.fill();
  g.fillStyle = "#f2d2b0"; g.beginPath(); g.arc(150, 120, 55, 0, TAU); g.fill();
  g.fillStyle = "#1c2c55"; g.beginPath(); g.ellipse(150, 250, 90, 70, 0, 0, TAU); g.fill();
  const custom = new URLSearchParams(location.search).get("img");
  return {
    image: { width: 300, height: 300, mime: "image/png", url: custom || c.toDataURL() },
    grid: { dpi: 300, offset: { x: 150, y: 150 } },
    position: { x: W / 2 + (idx - 1) * 260, y: H / 2 }, scale: { x: 1, y: 1 }, rotation: 0, layer: "CHARACTER",
  };
}

// token เต็มตัวสำหรับทดสอบ: ภาพสูง จุดยึดอยู่ที่เท้า (เหมือนที่ Owlbear ตั้งให้)
function demoTall(idx: number): TokenSnap {
  const center = new URLSearchParams(location.search).get("anchor") === "center"; // จุดยึดอยู่กลางรูป (เหมือน token ทั่วไป)
  const c = document.createElement("canvas");
  c.width = 300; c.height = 600;
  const g = c.getContext("2d")!;
  g.fillStyle = "#2c4a86"; g.beginPath(); g.moveTo(80, 210); g.lineTo(220, 210); g.lineTo(250, 560); g.lineTo(50, 560); g.closePath(); g.fill();
  g.fillStyle = "#e9c8a2"; g.beginPath(); g.arc(150, 130, 58, 0, TAU); g.fill();
  g.fillStyle = "#5a3b22"; g.beginPath(); g.arc(150, 112, 62, Math.PI, 0); g.fill();
  g.fillStyle = "#c93a4a"; g.fillRect(60, 300, 180, 26);
  g.fillStyle = "#1c2c55"; g.fillRect(95, 560, 45, 30); g.fillRect(165, 560, 45, 30);
  return {
    image: { width: 300, height: 600, mime: "image/png", url: c.toDataURL() },
    grid: { dpi: 300, offset: center ? { x: 150, y: 300 } : { x: 150, y: 450 } },
    position: { x: W / 2 + (idx - 1) * 300, y: center ? H * 0.5 : H * 0.72 }, scale: { x: 1, y: 1 }, rotation: 0, layer: "CHARACTER",
  };
}

async function run() {
  resize();
  let list: TokenFx[] = [];
  const q = new URLSearchParams(location.search);
  if (!OBR.isAvailable) {
    // โหมดทดสอบ: /token-fx.html?entrance=drop&effect=magic
    for (let i = 0; i < 3; i++) {
      list.push({ tokenId: "demo" + i, effect: (q.get("effect") as any) || "shockwave", entrance: (q.get("entrance") as any) || "drop",
        color: ["#8f7bff", "#ff5d8f", "#ffd24a"][i], duration: 1.4, delay: i * 0.25, size: 1, snap: demoSnap(i),
        kind: (q.get("kind") as any) || undefined, groundY: q.get("groundy") ? Number(q.get("groundy")) : undefined });
    }
  } else {
    try { list = JSON.parse(localStorage.getItem(FX_JOB_KEY) || "[]"); } catch {}
    try { gm = (await OBR.player.getRole()) === "GM"; } catch {}
    await refreshView();
  }
  if (list.length === 0) return finish();

  const dpi = OBR.isAvailable ? await OBR.scene.grid.getDpi().catch(() => 150) : 300;
  // ซ่อน token จริงที่จะมีการปรากฏตัว ไม่ให้เห็นซ้อนกับภาพที่วาด
  if (gm) await hideTokens(list.filter((f) => f.entrance && f.entrance !== "none").map((f) => f.tokenId));

  const t0 = performance.now() + 60;
  const loaded = await Promise.all(list.map(async (fx, idx) => {
    const snap = fx.snap!;
    const img = await loadImage(snap.image.url);
    const g = geomOf(snap, dpi, { kind: fx.kind, groundY: fx.groundY });
    const delay = Math.max(0, fx.delay || 0) * 1000;
    const entDur = (fx.entrance && fx.entrance !== "none" ? (ENT_DUR[fx.entrance] || 0.8) : 0) * 1000;
    const start = 0 + delay;
    const effs: Eff[] = [];
    const seed = (fx.tokenId || "x").split("").reduce((a, ch) => a + ch.charCodeAt(0), 0);
    const add = (kind: Kind, delayMs: number, dur: number, m = fx.size || 1, dir = 1) =>
      effs.push({ kind, color: fx.color, start: delayMs, dur: dur * 1000, m, dir, seed });
    const D = delay;
    switch (fx.entrance) {
      case "pop": add("shockwave", D + entDur * 0.15, 0.7, 0.8); break;
      case "drop":
        add("dust", D + entDur * 0.5, 0.8); add("shockwave", D + entDur * 0.5, 0.7, 0.9);
        add("crack", D + entDur * 0.5, 1.1); add("debris", D + entDur * 0.5, 0.9); add("impact", D + entDur * 0.5, 0.24, 1.0);
        break;
      case "slide": add("streak", D, 0.5, 1, idx % 2 === 0 ? -1 : 1); add("dust", D + entDur * 0.62, 0.7); break;
      case "rise": add("magic", D, 1.5, 1); add("crack", D + entDur * 0.1, 1.2, 0.9); add("debris", D + entDur * 0.5, 0.9, 0.8); break;
      case "warp": add("flash", D + entDur * 0.28, 0.5, 1.5); add("shockwave", D + entDur * 0.3, 0.7, 1); add("impact", D + entDur * 0.3, 0.22, 1.1); break;
      case "spin": add("aura", D, 0.9, 1); break;
      case "lightning": add("lightning", D, 1.0, 1); add("shockwave", D + entDur * 0.13, 0.8, 1.1); add("crack", D + entDur * 0.13, 1.0, 0.8); add("impact", D + entDur * 0.13, 0.22, 1.0); break;
      case "smoke": add("smoke", D, 1.5, 1); break;
      case "beamin": add("beam", D, 1.0, 1); add("shockwave", D + entDur * 0.3, 0.8, 1); add("impact", D + entDur * 0.3, 0.22, 1.0); break;
    }
    if (fx.effect && fx.effect !== "none") add(fx.effect, D, fx.duration || 1.2);
    const endAt = Math.max(D + entDur + 200, ...effs.map((e) => e.start + e.dur));
    const sil = img ? makeSilhouette(img) : null;
    const job: Job = { fx, snap, g, idx, img, sil, start, entDur, effs, trail: [], revealed: false, shook: false, end: endAt };
    return job;
  }));
  // เลื่อนเวลาให้เริ่มพร้อมกันหลังโหลดรูปเสร็จ
  const origin = performance.now() + 40;
  loaded.forEach((j) => { j.start += origin; j.effs.forEach((e) => (e.start += origin)); j.end += origin; jobs.push(j); });
  void t0;

  const poll = OBR.isAvailable ? window.setInterval(refreshView, 150) : 0;
  const safety = window.setTimeout(() => { restoreAll(); finish(); }, Math.max(...loaded.map((j) => j.end)) - performance.now() + 4000);
  const loop = () => {
    const done = frame(performance.now());
    if (done) { window.clearInterval(poll); window.clearTimeout(safety); restoreAll(); setTimeout(finish, 80); return; }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

// กันค้าง: คืนขนาด token ที่ยังไม่ได้เปิดให้เห็น
function restoreAll() {
  if (!gm) return;
  const left = jobs.filter((j) => j.fx.entrance && j.fx.entrance !== "none" && !j.revealed).map((j) => ({ id: j.fx.tokenId, scale: j.snap.scale }));
  if (left.length) showTokens(left);
}

function finish() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (OBR.isAvailable) OBR.modal.close(FX_MODAL_ID);
}

window.addEventListener("resize", resize);
if (OBR.isAvailable) OBR.onReady(() => { run(); });
else run();
