import OBR from "@owlbear-rodeo/sdk";
import { AUDIO_FLAG, CH_FXC, CH_START, MODAL_ID, PlayPayload, T } from "./shared";

type Timeline = { fly?: number; slam: number; panels: number; title: number; exit: number; end: number; hits?: number[] };
// แบบที่ 2: โชว์ตัวละครให้ครบก่อน แล้วกระแทกสามครั้ง รอยร้าวค่อยๆ ลามจนแตก
const TL5: Timeline = { slam: -10, panels: 0.3, title: 0.5, exit: 2.6, end: 3.4 };
const TL3: Timeline = { slam: -10, panels: 0.55, title: 1.6, exit: 3.9, end: 5.0 };
const TL4: Timeline = { slam: -10, panels: 1.0, title: 2.2, exit: 4.3, end: 5.5 };
const TL2: Timeline = { slam: -10, panels: 0.15, title: 1.7, exit: 4.3, end: 5.5, hits: [2.7, 3.15, 3.6] };
let TL: Timeline = T;
let STYLE = 1;
let SPEED = 1;
let currentPayload: PlayPayload | null = null;
const SOUND_KIND = (): "shatter" | "slash" | "chime" => (STYLE === 3 || STYLE === 5 ? "slash" : STYLE === 4 ? "chime" : "shatter");
import { BattleAudio } from "./audio";

type Img = CanvasImageSource & { width: number; height: number };
type Pt = [number, number];

const canvas = document.getElementById("c") as HTMLCanvasElement;
const ctx = canvas.getContext("2d")!;
const stage = document.createElement("canvas");
const sctx = stage.getContext("2d")!;

let W = 0, H = 0, S = 1, DPR = 1;

// ---------- ตัวช่วย ----------
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOutCubic = (x: number) => 1 - Math.pow(1 - x, 3);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeInCubic = (x: number) => x * x * x;
const easeOutExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
const easeOutBack = (x: number, c1 = 1.5) => {
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
function rng(seed: number) {
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const HUES = [205, 345, 45, 150, 270, 18];

// ---------- รูปตัวละคร ----------
function placeholder(name: string, hue: number): Img {
  const c = document.createElement("canvas");
  c.width = 600; c.height = 900;
  const g = c.getContext("2d")!;
  const bg = g.createLinearGradient(0, 0, 0, 900);
  bg.addColorStop(0, `hsl(${hue} 60% 38%)`);
  bg.addColorStop(1, `hsl(${hue} 70% 14%)`);
  g.fillStyle = bg; g.fillRect(0, 0, 600, 900);
  g.fillStyle = `hsla(${hue} 80% 85% / .85)`;
  g.beginPath(); g.arc(300, 300, 120, 0, Math.PI * 2); g.fill();
  g.beginPath(); g.ellipse(300, 760, 230, 300, 0, 0, Math.PI * 2); g.fill();
  g.fillStyle = `hsl(${hue} 70% 20%)`;
  g.font = "700 150px system-ui, sans-serif"; g.textAlign = "center";
  g.fillText((name || "?").trim().charAt(0).toUpperCase(), 300, 345);
  return c as unknown as Img;
}

function loadImg(src: string, name: string, hue: number): Promise<Img> {
  return new Promise((resolve) => {
    if (!src) return resolve(placeholder(name, hue));
    const im = new Image();
    const timer = setTimeout(() => resolve(placeholder(name, hue)), 4000);
    im.onload = () => { clearTimeout(timer); resolve(im as unknown as Img); };
    im.onerror = () => { clearTimeout(timer); resolve(placeholder(name, hue)); };
    im.src = src;
  });
}
const dim = (im: any): [number, number] => [im.naturalWidth || im.width, im.naturalHeight || im.height];

// ---------- เศษกระจก ----------
interface Shard {
  pts: Pt[]; cx: number; cy: number;
  bx: number; by: number; bw: number; bh: number;
  ring: number; dirx: number; diry: number;
  inDelay: number; inDist: number; inRot: number; inScale: number;
  outDelay: number; vx: number; vy: number; vr: number; shade: number;
}
interface Crack { pts: Pt[]; rd: number[]; w: number; a: number; sp: number; }
interface Glass {
  cracks: Crack[];
  shards: Shard[]; cx: number; cy: number; maxR: number;
}

// เศษกระจกชุดเดียว: ขอบของเศษหยักๆ ใช้เป็นทั้งรอยร้าวตอนเริ่ม และรอยแตกตอนกระจายออก
function makeGlass(seed: number): Glass {
  const r = rng(seed);
  const cx = W / 2, cy = H / 2;
  const R = 13, K = 6;
  const maxR = Math.hypot(W, H) * 0.78;
  const radii = [0];
  for (let k = 1; k <= K; k++) radii.push(maxR * Math.pow(k / K, 1.55));
  const angles: number[] = [];
  for (let i = 0; i < R; i++) angles.push(((i + (r() - 0.5) * 0.65) / R) * Math.PI * 2);
  // รอยร้าวแต่ละเส้นยาวไม่เท่ากัน (บางเส้นหยุดกลางจอ)
  const lf: number[] = [];
  for (let i = 0; i < R; i++) lf.push(0.5 + 0.5 * r());
  const grid: Pt[][] = [];
  for (let k = 0; k <= K; k++) {
    const row: Pt[] = [];
    for (let i = 0; i < R; i++) {
      if (k === 0) { row.push([cx, cy]); continue; }
      const spacing = radii[k] - radii[k - 1];
      const rr = radii[k] + (r() - 0.5) * spacing * 0.7;
      row.push([cx + Math.cos(angles[i]) * rr, cy + Math.sin(angles[i]) * rr]);
    }
    grid.push(row);
  }
  const gp = (k: number, i: number): Pt => grid[k][((i % R) + R) % R];
  const vkey = (k: number, i: number) => (k === 0 ? "c" : `${k},${((i % R) + R) % R}`);

  // ขอบแต่ละเส้นสร้างครั้งเดียว ใช้ร่วมกันทั้งสองเศษที่ติดกัน
  const cache = new Map<string, Pt[]>();
  const cracks: Crack[] = [];
  const edge = (k1: number, i1: number, k2: number, i2: number): Pt[] => {
    const ka = vkey(k1, i1), kb = vkey(k2, i2);
    const A = gp(k1, i1), B = gp(k2, i2);
    const flip = ka > kb;
    const key = flip ? `${kb}|${ka}` : `${ka}|${kb}`;
    let inner = cache.get(key);
    if (!inner) {
      const P = flip ? B : A, Q = flip ? A : B;
      const dx = Q[0] - P[0], dy = Q[1] - P[1];
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const m = 1;
      inner = [];
      for (let q = 1; q <= m; q++) {
        const f = q / (m + 1) + (r() - 0.5) * 0.12;
        const off = (r() - 0.5) * len * 0.07;
        inner.push([P[0] + dx * f + nx * off, P[1] + dy * f + ny * off]);
      }
      cache.set(key, inner);
      const pts: Pt[] = [P, ...inner, Q];
      // ชนิดของเส้น: รัศมี (ยาวออกจากจุดกระแทก) / เส้นเฉียงตัดเป็นสามเหลี่ยม / เส้นวงรอบ (โชว์บางเส้น)
      const kk = Math.max(k1, k2);
      const outerI = k1 > k2 ? i1 : i2;
      const ray = ((outerI % R) + R) % R;
      const radial = k1 === 0 || k2 === 0 || (k1 !== k2 && (((i1 % R) + R) % R) === (((i2 % R) + R) % R));
      const ringEdge = k1 === k2;
      const within = radii[Math.min(k1, k2)] <= lf[ray] * Math.hypot(W, H) * 0.55;
      const show = within && (!ringEdge || r() < 0.4);
      if (show) {
        cracks.push({
          pts,
          rd: pts.map((p) => Math.hypot(p[0] - cx, p[1] - cy)),
          w: radial ? Math.max(1.4, 3.6 - 0.45 * kk) * S : ringEdge ? 1.1 * S : Math.max(1.1, 2.0 - 0.15 * kk) * S,
          a: radial ? 1 : ringEdge ? 0.5 : 0.85,
          sp: 0.9 + r() * 0.2,
        });
      }
    }
    return flip ? [...inner].reverse() : inner;
  };

  const shards: Shard[] = [];
  for (let k = 0; k < K; k++) {
    for (let i = 0; i < R; i++) {
      const j = i + 1;
      // ช่องวงรอบถูกตัดเป็นสามเหลี่ยม 2 ชิ้น ตามเส้นเฉียงที่สุ่ม
      const sets: [number, number][][] = k === 0
        ? [[[0, i], [1, j], [1, i]]]
        : r() < 0.5
          ? [[[k, i], [k, j], [k + 1, j]], [[k, i], [k + 1, j], [k + 1, i]]]
          : [[[k, i], [k, j], [k + 1, i]], [[k, j], [k + 1, j], [k + 1, i]]];
      for (const verts of sets) {
        const raw: Pt[] = [];
        verts.forEach((v, idx) => {
          const w = verts[(idx + 1) % verts.length];
          raw.push(gp(v[0], v[1]));
          raw.push(...edge(v[0], v[1], w[0], w[1]));
        });
        const mx = raw.reduce((a, p) => a + p[0], 0) / raw.length;
        const my = raw.reduce((a, p) => a + p[1], 0) / raw.length;
        const pts = raw.map((p) => [p[0] - mx, p[1] - my] as Pt);
        const xs = raw.map((p) => p[0]), ys = raw.map((p) => p[1]);
        const bx = Math.min(...xs) - 2, by = Math.min(...ys) - 2;
        const bw = Math.max(...xs) - bx + 2, bh = Math.max(...ys) - by + 2;
        let dx = mx - cx, dy = my - cy;
        const len = Math.hypot(dx, dy) || 1; dx /= len; dy /= len;
        const speed = 380 + r() * 1100;
        shards.push({
          pts, cx: mx, cy: my, bx, by, bw, bh, ring: k, dirx: dx, diry: dy,
          inDelay: k * 0.035 + r() * 0.09,
          inDist: (160 + r() * 520) * S,
          inRot: (r() - 0.5) * 1.3,
          inScale: 1.2 + r() * 0.5,
          outDelay: k * 0.03 + r() * 0.12,
          vx: dx * speed * S + (r() - 0.5) * 260 * S,
          vy: dy * speed * S + (r() - 0.5) * 260 * S - 120 * S,
          vr: (r() - 0.5) * 7,
          shade: r(),
        });
      }
    }
  }

  // รอยร้าวเส้นเล็กแตกแขนง + จุดกระแทกแตกละเอียดตรงกลาง (ตกแต่งอย่างเดียว ไม่ได้เป็นขอบเศษ)
  const mk = (pts: Pt[], w: number, a: number) =>
    cracks.push({ pts, rd: pts.map((p) => Math.hypot(p[0] - cx, p[1] - cy)), w, a, sp: 0.9 + r() * 0.2 });
  const base = cracks.filter((c) => c.a === 1 && c.pts.length >= 3);
  for (const c of base) {
    if (r() > 0.6) continue;
    const si = Math.floor(r() * (c.pts.length - 1));
    const P = c.pts[si], Q = c.pts[si + 1], f = 0.2 + r() * 0.6;
    let px = P[0] + (Q[0] - P[0]) * f, py = P[1] + (Q[1] - P[1]) * f;
    let ang = Math.atan2(Q[1] - P[1], Q[0] - P[0]) + (r() < 0.5 ? -1 : 1) * (0.45 + r() * 0.9);
    const pts: Pt[] = [[px, py]];
    const n = 2 + Math.floor(r() * 2);
    for (let q = 0; q < n; q++) {
      const l = (14 + r() * 40) * S;
      ang += (r() - 0.5) * 0.7;
      px += Math.cos(ang) * l; py += Math.sin(ang) * l;
      pts.push([px, py]);
    }
    mk(pts, 0.9 * S, 0.55);
  }
  for (let q = 0; q < 34; q++) {
    let ang = r() * Math.PI * 2;
    let px = cx + Math.cos(ang) * (4 + r() * 14) * S, py = cy + Math.sin(ang) * (4 + r() * 14) * S;
    const pts: Pt[] = [[px, py]];
    const n = 1 + Math.floor(r() * 3);
    for (let k = 0; k < n; k++) {
      const l = (10 + r() * 34) * S;
      ang += (r() - 0.5) * 0.9;
      px += Math.cos(ang) * l; py += Math.sin(ang) * l;
      pts.push([px, py]);
    }
    mk(pts, 1.1 * S, 0.8);
  }
  return { cracks, shards, cx, cy, maxR };
}

// ---------- ฉากหลัก (วาดลง offscreen) ----------
interface Scene {
  fighters: { name: string; img: Img; hue: number; fx: number; fy: number; zoom: number; line: string }[];
  title: string;
  subtitle: string;
  glass: Glass;
  motes: { x: number; y: number; sp: number; r: number; ph: number }[];
  rays: { a: number; w: number; al: number }[];
  halftone: HTMLCanvasElement | null;
  accent: string;
  chips: { a: number; sp: number; rot: number; rs: number; size: number }[];
}

// ขอบช่อง: ขอบนอกสุดอยู่นอกจอ ช่องในจอทุกช่องกว้างเท่ากัน
function sliceX(k: number, n: number, shear: number, y: number) {
  if (k <= 0) return -shear * 1.2;
  if (k >= n) return W + shear * 1.2;
  return (k * W) / n + shear * (0.5 - y / H);
}
function slicePoly(i: number, n: number, shear: number): Pt[] {
  return [
    [sliceX(i, n, shear, 0), 0], [sliceX(i + 1, n, shear, 0), 0],
    [sliceX(i + 1, n, shear, H), H], [sliceX(i, n, shear, H), H],
  ];
}
// ช่วงที่มองเห็นจริงในจอ ที่ความสูง y
function sliceVis(i: number, n: number, shear: number, y: number): [number, number] {
  return [Math.max(0, sliceX(i, n, shear, y)), Math.min(W, sliceX(i + 1, n, shear, y))];
}

function drawStage(sc: Scene, t: number) {
  const g = sctx;
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.clearRect(0, 0, W, H);
  g.globalAlpha = 1;

  // พื้นหลัง
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#1a0f3a"); bg.addColorStop(0.55, "#0b0718"); bg.addColorStop(1, "#1c0a22");
  g.fillStyle = bg; g.fillRect(0, 0, W, H);

  const n = sc.fighters.length;
  const shear = H * 0.2;
  const tp = t - TL.panels;

  sc.fighters.forEach((f, i) => {
    const lt = t - (TL.panels + i * 0.12);
    const p = clamp(lt / 0.6);
    if (p <= 0) return;
    const e = easeOutBack(p);
    const dir = i % 2 === 0 ? -1 : 1;
    const oy = (1 - e) * H * dir;
    const poly = slicePoly(i, n, shear);
    const [vl, vr] = sliceVis(i, n, shear, H / 2);
    const bw = vr - vl + shear;
    const x0 = (vl + vr) / 2 - bw / 2, x1 = x0 + bw;

    g.save();
    g.translate(0, oy);
    g.beginPath();
    poly.forEach((q, k) => (k ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])));
    g.closePath();
    g.clip();

    // สีพื้นของแต่ละช่อง
    const pg = g.createLinearGradient(x0, 0, x1, H);
    pg.addColorStop(0, `hsl(${f.hue} 55% 30%)`);
    pg.addColorStop(1, `hsl(${f.hue} 70% 10%)`);
    g.fillStyle = pg; g.fillRect(x0, 0, bw, H);

    // รูป portrait (ชิดบน, ซูมช้าๆ)
    const [iw, ih] = dim(f.img);
    const zoom = (1.0 + 0.05 * clamp(tp / 4)) * f.zoom;
    const scl = Math.max(bw / iw, H / ih) * zoom;
    const dw = iw * scl, dh = ih * scl;
    const dx = x0 + (bw - dw) * f.fx + (i % 2 ? -1 : 1) * 26 * S * tp * 0.4;
    const dy = (H - dh) * f.fy;
    g.drawImage(f.img, dx, dy, dw, dh);

    // เงาด้านล่างสำหรับชื่อ
    const sh = g.createLinearGradient(0, H * 0.6, 0, H);
    sh.addColorStop(0, "rgba(0,0,0,0)"); sh.addColorStop(1, "rgba(0,0,0,0.82)");
    g.fillStyle = sh; g.fillRect(x0, H * 0.6, bw, H * 0.4);

    // แฟลชตอนภาพเข้าที่
    const fl = clamp(1 - (lt - 0.45) / 0.3);
    if (lt > 0.45 && fl > 0) {
      g.fillStyle = `rgba(255,255,255,${0.55 * fl * fl})`;
      g.fillRect(x0, 0, bw, H);
    }

    // ชื่อ
    const yn = H - 82 * S;
    const [nl, nr] = sliceVis(i, n, shear, yn);
    const cxm = (nl + nr) / 2;
    g.save();
    g.translate(cxm, yn);
    g.transform(1, 0, -0.22, 1, 0, 0);
    g.textAlign = "center";
    g.font = `800 ${Math.max(18, 40 * S)}px "Noto Sans Thai", "Arial Black", system-ui, sans-serif`;
    g.lineJoin = "round";
    g.strokeStyle = "rgba(10,6,24,.9)"; g.lineWidth = 8 * S;
    g.strokeText(f.name, 0, 0);
    g.fillStyle = "#fff"; g.fillText(f.name, 0, 0);
    g.fillStyle = `hsl(${f.hue} 90% 62%)`;
    g.fillRect(-50 * S, 16 * S, 100 * S, 5 * S);
    if (f.line) {
      g.font = `italic 600 ${Math.max(12, 20 * S)}px "Noto Sans Thai", system-ui, sans-serif`;
      g.lineWidth = 5 * S;
      g.strokeStyle = "rgba(10,6,24,.9)";
      g.strokeText(f.line, 0, 44 * S);
      g.fillStyle = "rgba(255,255,255,.92)";
      g.fillText(f.line, 0, 44 * S);
    }
    g.restore();
    g.restore();

    // ขอบช่องเรืองแสง
    g.save();
    g.translate(0, oy);
    g.beginPath();
    poly.forEach((q, k) => (k ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])));
    g.closePath();
    g.lineJoin = "miter";
    g.shadowColor = `hsl(${f.hue} 100% 65%)`;
    g.shadowBlur = 16 * S;
    g.strokeStyle = "rgba(255,255,255,.9)";
    g.lineWidth = 3 * S;
    g.stroke();
    g.restore();
  });

  // เส้นความเร็วพุ่งออกจากกลางจอ
  const fadeIn = clamp((t - TL.panels - 0.3) / 0.6);
  if (fadeIn > 0) {
    g.save();
    g.globalCompositeOperation = "lighter";
    const cx = W / 2, cy = H / 2, R0 = H * 0.18, R1 = Math.hypot(W, H);
    sc.rays.forEach((r) => {
      const a = r.a + t * 0.04;
      g.fillStyle = `rgba(190,170,255,${r.al * fadeIn})`;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * R0, cy + Math.sin(a) * R0);
      g.lineTo(cx + Math.cos(a - r.w) * R1, cy + Math.sin(a - r.w) * R1);
      g.lineTo(cx + Math.cos(a + r.w) * R1, cy + Math.sin(a + r.w) * R1);
      g.closePath(); g.fill();
    });
    // ประกายลอยขึ้น
    sc.motes.forEach((m) => {
      const y = H - ((m.y * H + t * m.sp * S) % (H + 40));
      const al = (0.35 + 0.35 * Math.sin(t * 2 + m.ph)) * fadeIn;
      g.fillStyle = `rgba(255,214,150,${al})`;
      g.beginPath(); g.arc(m.x * W, y, m.r * S, 0, Math.PI * 2); g.fill();
    });
    g.restore();
  }

  // ข้อความหลัก
  const lt = t - TL.title;
  if (lt > 0) {
    const p = clamp(lt / 0.3);
    const scl = 1 + (1 - easeOutExpo(p)) * 2.4;
    const bandP = easeOutCubic(clamp(lt / 0.35));
    g.save();
    g.translate(W / 2, H / 2);
    // แถบดำเฉียงรองข้อความ
    g.save();
    g.transform(1, 0, -0.18, 1, 0, 0);
    g.fillStyle = "rgba(6,3,16,.72)";
    const bh = 250 * S;
    g.fillRect((-W * bandP) / 2 - 80 * S, -bh / 2, W * bandP + 160 * S, bh);
    g.fillStyle = "rgba(143,123,255,.9)";
    g.fillRect((-W * bandP) / 2 - 80 * S, -bh / 2, W * bandP + 160 * S, 4 * S);
    g.fillRect((-W * bandP) / 2 - 80 * S, bh / 2 - 4 * S, W * bandP + 160 * S, 4 * S);
    g.restore();

    g.globalAlpha = clamp(p * 4);
    g.scale(scl, scl);
    g.transform(1, 0, -0.18, 1, 0, 0);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.lineJoin = "round";
    let fs = 170 * S;
    const font = (s: number) => `900 ${s}px Impact, "Arial Black", "Noto Sans Thai", sans-serif`;
    g.font = font(fs);
    const maxW = W * 0.86;
    const mw = g.measureText(sc.title).width;
    if (mw > maxW) { fs *= maxW / mw; g.font = font(fs); }
    try { (g as any).letterSpacing = `${Math.round(fs * 0.03)}px`; } catch {}
    const grad = g.createLinearGradient(0, -fs / 2, 0, fs / 2);
    grad.addColorStop(0, "#ffffff"); grad.addColorStop(0.5, "#e8e2ff"); grad.addColorStop(1, "#ffb86b");
    g.shadowColor = "rgba(143,123,255,.9)"; g.shadowBlur = 40 * S;
    g.strokeStyle = "#1b0f3d"; g.lineWidth = fs * 0.09;
    g.strokeText(sc.title, 0, -10 * S);
    g.shadowBlur = 0;
    g.fillStyle = grad; g.fillText(sc.title, 0, -10 * S);
    if (sc.subtitle) {
      const sp = clamp((lt - 0.2) / 0.3);
      g.globalAlpha = sp;
      g.font = `700 ${Math.max(16, 44 * S)}px "Noto Sans Thai", system-ui, sans-serif`;
      try { (g as any).letterSpacing = `${Math.round(10 * S)}px`; } catch {}
      g.fillStyle = "#d9d2ff";
      g.fillText(sc.subtitle, 0, fs * 0.58);
    }
    try { (g as any).letterSpacing = "0px"; } catch {}
    g.restore();
  }
}

// ---------- รอยร้าว (ขอบเศษกระจกชุดเดียวกับที่จะแตกกระจาย) ----------
function visiblePts(c: Crack, front: number): Pt[] | null {
  const f = front * c.sp;
  const fwd = c.rd[0] <= c.rd[c.rd.length - 1];
  const pts = fwd ? c.pts : [...c.pts].reverse();
  const rd = fwd ? c.rd : [...c.rd].reverse();
  if (rd[0] > f) return null;
  const out: Pt[] = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (rd[i] <= f) { out.push(pts[i]); continue; }
    if (rd[i] > rd[i - 1]) {
      const k = (f - rd[i - 1]) / (rd[i] - rd[i - 1]);
      out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k]);
    }
    break;
  }
  return out.length >= 2 ? out : null;
}

function drawCracks(gl: Glass, front: number, alpha: number, ga: number) {
  if (alpha <= 0) return;
  ctx.save();
  // จุดกระแทกตรงกลางจอ
  if (ga > 0) {
    const glow = ctx.createRadialGradient(gl.cx, gl.cy, 0, gl.cx, gl.cy, 150 * S);
    glow.addColorStop(0, `rgba(255,255,255,${0.95 * ga})`);
    glow.addColorStop(0.3, `rgba(200,225,255,${0.4 * ga})`);
    glow.addColorStop(1, "rgba(190,215,255,0)");
    ctx.fillStyle = glow;
    ctx.fillRect(gl.cx - 170 * S, gl.cy - 170 * S, 340 * S, 340 * S);
  }
  ctx.lineCap = "round"; ctx.lineJoin = "round";
  const vis: { c: Crack; v: Pt[] }[] = [];
  for (const c of gl.cracks) {
    const v = visiblePts(c, front);
    if (v) vis.push({ c, v });
  }
  const path = (v: Pt[], dx = 0) => {
    ctx.beginPath();
    ctx.moveTo(v[0][0] + dx, v[0][1]);
    for (let i = 1; i < v.length; i++) ctx.lineTo(v[i][0] + dx, v[i][1]);
  };
  // 1) แสงเรืองรอบรอยร้าว
  ctx.strokeStyle = `rgba(150,195,255,${0.17 * alpha})`;
  for (const { c, v } of vis) { path(v); ctx.lineWidth = c.w * 3.6; ctx.globalAlpha = c.a; ctx.stroke(); }
  // 2) ขอบสีฟ้า/ชมพูเหลื่อมกันเล็กน้อย เหมือนแสงหักเหในกระจก
  for (const { c, v } of vis) {
    if (c.a < 1) continue;
    ctx.globalAlpha = 0.4 * alpha;
    ctx.lineWidth = Math.max(1, c.w * 0.8);
    ctx.strokeStyle = "rgb(90,225,255)"; path(v, -0.9 * S); ctx.stroke();
    ctx.strokeStyle = "rgb(255,110,205)"; path(v, 0.9 * S); ctx.stroke();
  }
  // 3) แกนเส้นสีขาว หนาที่โคน เรียวไปที่ปลาย
  ctx.strokeStyle = "rgb(255,255,255)";
  for (const { c, v } of vis) {
    ctx.globalAlpha = Math.min(1, 0.95 * alpha * c.a);
    for (let i = 1; i < v.length; i++) {
      ctx.lineWidth = Math.max(0.7, c.w * (1 - 0.6 * (i / (v.length - 1))));
      ctx.beginPath();
      ctx.moveTo(v[i - 1][0], v[i - 1][1]);
      ctx.lineTo(v[i][0], v[i][1]);
      ctx.stroke();
    }
  }
  ctx.restore();
}

// ---------- วาดทั้งเฟรม ----------
function shakeAmp(t: number) {
  let a = 0;
  if (t < 0.6) a += 10 * S * Math.exp(-t * 8);
  if (t >= TL.slam) a += 20 * S * Math.exp(-(t - TL.slam) * 7);
  if (t >= TL.title) a += 11 * S * Math.exp(-(t - TL.title) * 9);
  if (t >= TL.exit) a += 14 * S * Math.exp(-(t - TL.exit) * 8);
  return a;
}

function frameCrack(sc: Scene, t: number) {
  drawStage(sc, t);
  const gl = sc.glass;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.globalAlpha = 1;

  const exitFade = 1 - clamp((t - TL.exit) / 0.45);

  // มืดลงทั้งจอ + vignette ตอนกระจกร้าว
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.15, W / 2, H / 2, Math.hypot(W, H) * 0.6);
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(5,2,15,.7)");
  ctx.globalAlpha = clamp(t / 0.35) * exitFade;
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.88 * clamp((t - TL.slam) / 0.12) * exitFade;
  ctx.fillStyle = "#07040f"; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;

  // รอยร้าว (หายไปเมื่อเศษพุ่งเข้า)

  // เศษกระจก
  const amp = shakeAmp(t);
  const shx = (Math.random() - 0.5) * amp, shy = (Math.random() - 0.5) * amp;
  for (const s of gl.shards) {
    let ox = 0, oy = 0, rot = 0, scl = 1, al = 1;
    if (t < TL.slam) continue;
    const u = clamp((t - TL.slam) / 0.25);
    const e = easeOutCubic(u);
    ox = s.dirx * s.inDist * 0.16 * (1 - e);
    oy = s.diry * s.inDist * 0.16 * (1 - e);
    rot = s.inRot * 0.18 * (1 - e);
    scl = 1 + 0.07 * (1 - e);

    const es = t - TL.exit - s.outDelay;
    if (es > 0) {
      ox = s.vx * es; oy = s.vy * es + 1100 * S * es * es;
      rot = s.vr * es; scl = 1 + 0.35 * es; al = 1 - clamp(es / 0.95);
      if (al <= 0) continue;
    }

    ctx.save();
    ctx.translate(s.cx + ox + shx, s.cy + oy + shy);
    ctx.rotate(rot);
    ctx.scale(scl * 0.994, scl * 0.994);
    ctx.globalAlpha = al;
    ctx.beginPath();
    s.pts.forEach((p, k) => (k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.save();
    ctx.clip();
    ctx.drawImage(stage, s.bx * DPR, s.by * DPR, s.bw * DPR, s.bh * DPR, s.bx - s.cx, s.by - s.cy, s.bw, s.bh);
    // เงาสะท้อนบนกระจก
    const sheen = 0.04 + s.shade * 0.14 + (es > 0 ? 0.12 : 0);
    ctx.fillStyle = `rgba(210,225,255,${sheen})`;
    ctx.fillRect(s.bx - s.cx, s.by - s.cy, s.bw, s.bh);
    ctx.restore();
    if (es > 0) {
      ctx.strokeStyle = `rgba(235,242,255,${0.7 * clamp(es / 0.1)})`;
      ctx.lineWidth = 1.4 * S;
      ctx.stroke();
    }
    ctx.restore();
  }

  // เศษกระจกชิ้นเล็กๆ กระเด็นจากจุดกระแทก
  if (t < 1.0) {
    ctx.save();
    ctx.translate(shx, shy);
    for (const c of sc.chips) {
      const k = clamp(t / 1.0);
      const d = c.sp * S * (1 - Math.pow(1 - k, 2));
      const x = gl.cx + Math.cos(c.a) * d, y = gl.cy + Math.sin(c.a) * d + 70 * S * k * k;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(c.rot + t * c.rs);
      ctx.fillStyle = `rgba(225,238,255,${0.85 * (1 - k)})`;
      const z = c.size * S;
      ctx.beginPath(); ctx.moveTo(-z, z * 0.6); ctx.lineTo(z * 1.2, 0); ctx.lineTo(-z * 0.4, -z); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  // รอยร้าว: ต่อเนื่องตั้งแต่เริ่มจนถึงตอนแตกกระจาย (ตอนแตกเศษแต่ละชิ้นพาขอบของตัวเองไปเอง)
  const crackAlpha = t < TL.slam ? 1 : t < TL.exit ? 1 - 0.45 * clamp((t - TL.slam) / 0.3) : 0;
  ctx.save();
  ctx.translate(shx, shy);
  {
    const p = clamp(t / (TL.slam - 0.1));
    const front = (1 - Math.pow(1 - p, 4)) * Math.hypot(W, H) * 0.58;
    drawCracks(gl, front, crackAlpha, 1 - clamp((t - TL.slam) / 0.25));
  }
  ctx.restore();

  // แสงสะท้อนวิ่งผ่านกระจกหลังกระแทก
  const gk = clamp((t - TL.slam) / 0.6);
  if (gk > 0 && gk < 1) {
    const gx = -0.3 * W + (1.6 * W) * easeOutCubic(gk);
    ctx.save();
    ctx.transform(1, 0, -0.35, 1, 0, 0);
    const lg = ctx.createLinearGradient(gx - 140 * S, 0, gx + 140 * S, 0);
    lg.addColorStop(0, "rgba(255,255,255,0)");
    lg.addColorStop(0.5, `rgba(255,255,255,${0.22 * (1 - gk)})`);
    lg.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = lg;
    ctx.fillRect(-W, 0, W * 3, H);
    ctx.restore();
  }

  // แฟลช
  ctx.globalAlpha = 1;
  let fl = 0;
  if (t < 0.14) fl = Math.max(fl, 0.5 * (1 - t / 0.14));
  const ls = t - TL.slam;
  if (ls >= 0 && ls < 0.45) fl = Math.max(fl, 0.9 * Math.pow(1 - ls / 0.45, 2));
  const lt = t - TL.title;
  if (lt >= 0 && lt < 0.25) fl = Math.max(fl, 0.4 * (1 - lt / 0.25));
  if (fl > 0) {
    ctx.fillStyle = `rgba(255,255,255,${fl})`;
    ctx.fillRect(0, 0, W, H);
  }
}

// ---------- แบบที่ 2: โชว์ตัวละครก่อน แล้วกระแทกจนแตก ----------
function shakeAmp2(t: number) {
  let a = 0;
  for (const h of TL.hits!) if (t >= h) a += 16 * S * Math.exp(-(t - h) * 9);
  if (t >= TL.title) a += 8 * S * Math.exp(-(t - TL.title) * 9);
  if (t >= TL.exit) a += 14 * S * Math.exp(-(t - TL.exit) * 8);
  return a;
}

function frameReveal(sc: Scene, t: number) {
  drawStage(sc, t);
  const gl = sc.glass;
  const hits = TL.hits!;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.globalAlpha = 1;

  const amp = shakeAmp2(t);
  const shx = (Math.random() - 0.5) * amp, shy = (Math.random() - 0.5) * amp;

  // ก่อนแตก: วาดฉากตรงๆ (ขยายนิดหน่อยกันขอบแหว่งตอนจอสั่น)
  if (t < TL.exit) {
    ctx.save();
    ctx.globalAlpha = clamp(t / 0.3);
    ctx.translate(W / 2 + shx, H / 2 + shy);
    ctx.scale(1.015, 1.015);
    ctx.translate(-W / 2, -H / 2);
    ctx.drawImage(stage, 0, 0, W, H);
    ctx.restore();
  }

  // ตอนแตก: ฉากแบ่งเป็นเศษตามรอยร้าวชุดเดียวกัน
  for (const s of gl.shards) {
    if (t < TL.exit) continue;
    const es = t - TL.exit - s.outDelay;
    let ox = 0, oy = 0, rot = 0, scl = 1, al = 1;
    if (es > 0) {
      ox = s.vx * es; oy = s.vy * es + 1100 * S * es * es;
      rot = s.vr * es; scl = 1 + 0.35 * es; al = 1 - clamp(es / 0.95);
      if (al <= 0) continue;
    }
    ctx.save();
    ctx.translate(s.cx + ox + shx, s.cy + oy + shy);
    ctx.rotate(rot);
    ctx.scale(scl * 0.994, scl * 0.994);
    ctx.globalAlpha = al;
    ctx.beginPath();
    s.pts.forEach((p, k) => (k ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1])));
    ctx.closePath();
    ctx.save();
    ctx.clip();
    ctx.drawImage(stage, s.bx * DPR, s.by * DPR, s.bw * DPR, s.bh * DPR, s.bx - s.cx, s.by - s.cy, s.bw, s.bh);
    ctx.fillStyle = `rgba(210,225,255,${0.04 + s.shade * 0.14 + (es > 0 ? 0.12 : 0)})`;
    ctx.fillRect(s.bx - s.cx, s.by - s.cy, s.bw, s.bh);
    ctx.restore();
    if (es > 0) {
      ctx.strokeStyle = `rgba(235,242,255,${0.7 * clamp(es / 0.1)})`;
      ctx.lineWidth = 1.4 * S;
      ctx.stroke();
    }
    ctx.restore();
  }

  // กระแทกแต่ละครั้ง: คลื่นกระแทก + เศษกระจกชิ้นเล็กกระเด็น
  if (t < TL.exit) {
    ctx.save();
    ctx.translate(shx, shy);
    for (const h of hits) {
      const w = clamp((t - h) / 0.4);
      if (t < h || w >= 1) continue;
      ctx.strokeStyle = `rgba(200,225,255,${0.65 * (1 - w)})`;
      ctx.lineWidth = (9 - 6 * w) * S;
      ctx.beginPath();
      ctx.arc(gl.cx, gl.cy, easeOutCubic(w) * Math.hypot(W, H) * 0.4, 0, Math.PI * 2);
      ctx.stroke();
    }
    let last = -1;
    for (const h of hits) if (t >= h) last = h;
    if (last >= 0 && t - last < 0.8) {
      const k = clamp((t - last) / 0.8);
      for (const c of sc.chips) {
        const d = c.sp * S * (1 - Math.pow(1 - k, 2));
        const x = gl.cx + Math.cos(c.a) * d, y = gl.cy + Math.sin(c.a) * d + 70 * S * k * k;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(c.rot + t * c.rs);
        ctx.fillStyle = `rgba(225,238,255,${0.85 * (1 - k)})`;
        const z = c.size * S;
        ctx.beginPath(); ctx.moveTo(-z, z * 0.6); ctx.lineTo(z * 1.2, 0); ctx.lineTo(-z * 0.4, -z); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();

    // รอยร้าว: ลามออกเป็นช่วงๆ ตามแต่ละครั้งที่กระแทก
    const fr = [0.34, 0.66, 1.0];
    let f = 0, ga = 0;
    hits.forEach((h, i) => {
      if (t < h) return;
      const prev = i ? fr[i - 1] : 0;
      f = prev + (fr[i] - prev) * easeOutCubic(clamp((t - h) / 0.22));
      ga = Math.max(ga, 1 - clamp((t - h) / 0.25));
    });
    if (f > 0) {
      ctx.save();
      ctx.translate(shx, shy);
      drawCracks(gl, f * Math.hypot(W, H) * 0.58, 1, ga);
      ctx.restore();
    }
  }

  // แฟลช
  ctx.globalAlpha = 1;
  let fl = 0;
  for (const h of hits) {
    const dt = t - h;
    if (dt >= 0 && dt < 0.2) fl = Math.max(fl, 0.55 * Math.pow(1 - dt / 0.2, 2));
  }
  const lt = t - TL.title;
  if (lt >= 0 && lt < 0.25) fl = Math.max(fl, 0.4 * (1 - lt / 0.25));
  const le = t - TL.exit;
  if (le >= 0 && le < 0.3) fl = Math.max(fl, 0.75 * Math.pow(1 - le / 0.3, 2));
  if (fl > 0) {
    ctx.fillStyle = `rgba(255,255,255,${fl})`;
    ctx.fillRect(0, 0, W, H);
  }
}

// ---------- แบบที่ 3: ฟันตัด (สไตล์ Persona) ----------
function makeHalftone(): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = Math.round(W * DPR); c.height = Math.round(H * DPR);
  const g = c.getContext("2d")!;
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  const step = 26 * S;
  for (let y = 0; y < H + step; y += step) {
    for (let x = 0; x < W + step; x += step) {
      const k = clamp((y / H) * 0.9 + 0.1 + Math.sin(x * 0.01) * 0.05);
      const rr = step * 0.5 * k;
      g.fillStyle = "rgba(0,0,0,0.3)";
      g.beginPath(); g.arc(x + ((y / step) % 2) * step * 0.5, y, rr, 0, Math.PI * 2); g.fill();
    }
  }
  return c;
}

function polyPath(g: CanvasRenderingContext2D, poly: Pt[]) {
  g.beginPath();
  poly.forEach((q, i) => (i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])));
  g.closePath();
}

function drawSlashStage(sc: Scene, t: number) {
  const g = sctx;
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.clearRect(0, 0, W, H);
  g.globalAlpha = 1;
  const sh = H * 0.28;
  const wipe = (t0: number, dur: number) => {
    const p = easeOutCubic(clamp((t - t0) / dur));
    const e = -sh + (W + 2 * sh) * p;
    return { p, poly: [[-sh * 2, 0], [e + sh / 2, 0], [e - sh / 2, H], [-sh * 2, H]] as Pt[] };
  };
  const wb = wipe(0.0, 0.28), wr = wipe(0.07, 0.3), wc = wipe(0.14, 0.32);
  if (wb.p > 0) { polyPath(g, wb.poly); g.fillStyle = "#050507"; g.fill(); }
  if (wr.p > 0) { polyPath(g, wr.poly); g.fillStyle = "#e5122d"; g.fill(); }
  if (wc.p > 0) {
    g.save();
    polyPath(g, wc.poly); g.clip();
    const bg = g.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#a30c20"); bg.addColorStop(0.6, "#5c0614"); bg.addColorStop(1, "#16030a");
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    if (sc.halftone) g.drawImage(sc.halftone, 0, 0, W, H);
    // เส้นความเร็วเฉียง
    sc.rays.forEach((r, i) => {
      const L = (200 + (i % 7) * 70) * S;
      const x = ((r.a * 300 + t * (500 + (i % 5) * 160)) % (W + 600 * S)) - 300 * S;
      const y = (r.w * 55 * H) % H;
      g.fillStyle = `rgba(255,255,255,${0.05 + r.al * 0.5})`;
      g.beginPath();
      g.moveTo(x, y); g.lineTo(x + L, y); g.lineTo(x + L - 26 * S, y + 4 * S); g.lineTo(x - 26 * S, y + 4 * S);
      g.closePath(); g.fill();
    });
    g.restore();
  }

  // การ์ดตัวละครเฉียงๆ ซ้อนชั้นแดง/ขาว/ดำ
  const n = sc.fighters.length;
  sc.fighters.forEach((f, i) => {
    const lt = t - (TL.panels + i * 0.09);
    const p = clamp(lt / 0.5);
    if (p <= 0) return;
    const e = easeOutBack(p, 1.4);
    const cw = Math.min((W / n) * 0.76, H * 0.5), ch = H * 0.62, sk = ch * 0.09;
    const margin = cw / 2 + sk + 26 * S;
    const cxm = n === 1 ? W / 2 : clamp(((i + 0.5) * W) / n, margin, W - margin);
    const cym = H * 0.4 + (i % 2 ? 0.03 : -0.03) * H + (1 - e) * H * 1.1;
    const tilt = (i % 2 ? -1 : 1) * 0.035;
    const quad = (k: number): Pt[] => [
      [(-cw / 2 + sk) * k, (-ch / 2) * k], [(cw / 2 + sk) * k, (-ch / 2) * k],
      [(cw / 2 - sk) * k, (ch / 2) * k], [(-cw / 2 - sk) * k, (ch / 2) * k],
    ];
    g.save();
    g.translate(cxm, cym);
    g.rotate(tilt);
    // เงาดำ / ชั้นแดง / ขอบขาว
    g.save(); g.translate(18 * S, 16 * S); polyPath(g, quad(1.03)); g.fillStyle = "rgba(0,0,0,.6)"; g.fill(); g.restore();
    g.save(); g.translate(-13 * S, -9 * S); polyPath(g, quad(1.05)); g.fillStyle = "#e5122d"; g.fill(); g.restore();
    polyPath(g, quad(1.03)); g.fillStyle = "#ffffff"; g.fill();
    // ภาพตัวละคร
    g.save();
    polyPath(g, quad(1));
    g.clip();
    const pg = g.createLinearGradient(0, -ch / 2, 0, ch / 2);
    pg.addColorStop(0, `hsl(${f.hue} 45% 28%)`); pg.addColorStop(1, `hsl(${f.hue} 60% 10%)`);
    g.fillStyle = pg; g.fillRect(-cw, -ch, cw * 2, ch * 2);
    const [iw, ih] = dim(f.img);
    const bw = cw + sk * 2;
    const zoom = (1.04 + 0.04 * clamp((t - TL.panels) / 3)) * f.zoom;
    const scl = Math.max(bw / iw, ch / ih) * zoom;
    const dw = iw * scl, dh = ih * scl;
    g.drawImage(f.img, -bw / 2 + (bw - dw) * f.fx, -ch / 2 + (ch - dh) * f.fy, dw, dh);
    const shd = g.createLinearGradient(0, ch * 0.1, 0, ch / 2);
    shd.addColorStop(0, "rgba(0,0,0,0)"); shd.addColorStop(1, "rgba(0,0,0,.85)");
    g.fillStyle = shd; g.fillRect(-cw, ch * 0.1, cw * 2, ch);
    const fl = clamp(1 - (lt - 0.42) / 0.25);
    if (lt > 0.42 && fl > 0) { g.fillStyle = `rgba(255,255,255,${0.7 * fl * fl})`; g.fillRect(-cw, -ch, cw * 2, ch * 2); }
    // แถบชื่อ (มีบรรทัดคำพูดเพิ่มถ้าตั้งไว้)
    g.save();
    g.transform(1, 0, -0.1, 1, 0, 0);
    const lineH = f.line ? 30 * S : 0;
    const barTop = ch / 2 - 66 * S - lineH, barH = 44 * S + lineH;
    g.fillStyle = "#050507";
    g.fillRect(-cw * 0.46, barTop, cw * 0.92, barH);
    g.fillStyle = "#e5122d";
    g.fillRect(-cw * 0.46, barTop + barH, cw * 0.92, 5 * S);
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `italic 900 ${Math.max(16, 30 * S)}px Impact, "Arial Black", "Noto Sans Thai", sans-serif`;
    let nm = f.name;
    while (nm.length > 2 && g.measureText(nm).width > cw * 0.85) nm = nm.slice(0, -1);
    g.fillStyle = "#fff";
    g.fillText(nm, 0, barTop + 22 * S);
    if (f.line) {
      g.font = `italic 600 ${Math.max(11, 18 * S)}px "Noto Sans Thai", system-ui, sans-serif`;
      let ln = f.line;
      while (ln.length > 2 && g.measureText(ln).width > cw * 0.86) ln = ln.slice(0, -1);
      g.fillStyle = "#ffd5da";
      g.fillText(ln, 0, barTop + 44 * S + lineH / 2 - 2 * S);
    }
    g.restore();
    g.restore();
    g.restore();
  });

  // แถบชื่อเรื่องดำเฉียงด้านล่าง
  const lt = t - TL.title;
  if (lt > 0) {
    const p = clamp(lt / 0.28);
    const band = easeOutCubic(clamp(lt / 0.3));
    const by = H * 0.855, bh = H * 0.2;
    g.save();
    g.translate(W / 2, by);
    g.save();
    g.transform(1, 0, -0.22, 1, 0, 0);
    g.fillStyle = "#050507";
    g.fillRect((-W * band) / 2 - 120 * S, -bh / 2, W * band + 240 * S, bh);
    g.fillStyle = "#e5122d";
    g.fillRect((-W * band) / 2 - 120 * S, -bh / 2, W * band + 240 * S, 7 * S);
    g.fillRect((-W * band) / 2 - 120 * S, bh / 2 - 7 * S, W * band + 240 * S, 7 * S);
    g.restore();
    g.globalAlpha = clamp(p * 4);
    const sc2 = 1 + (1 - easeOutExpo(p)) * 2.2;
    g.scale(sc2, sc2);
    g.rotate(-0.025 * (1 - p));
    g.transform(1, 0, -0.22, 1, 0, 0);
    g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    let fs = 128 * S;
    const font = (v: number) => `italic 900 ${v}px Impact, "Arial Black", "Noto Sans Thai", sans-serif`;
    g.font = font(fs);
    const mw = g.measureText(sc.title).width;
    if (mw > W * 0.84) { fs *= (W * 0.84) / mw; g.font = font(fs); }
    const ty = -fs * 0.12;
    g.fillStyle = "#e5122d"; g.fillText(sc.title, 7 * S, ty + 7 * S);
    g.strokeStyle = "#050507"; g.lineWidth = fs * 0.08; g.strokeText(sc.title, 0, ty);
    g.fillStyle = "#ffffff"; g.fillText(sc.title, 0, ty);
    if (sc.subtitle) {
      g.globalAlpha = clamp((lt - 0.2) / 0.25);
      g.font = `italic 800 ${Math.max(14, 30 * S)}px "Noto Sans Thai", system-ui, sans-serif`;
      g.fillStyle = "#ffd5da";
      g.fillText(sc.subtitle, 0, fs * 0.46);
    }
    g.restore();
  }
}

function shakeAmp3(t: number) {
  let a = 0;
  const n = 6;
  for (let i = 0; i < n; i++) { const dt = t - (TL.panels + i * 0.09 + 0.32); if (dt >= 0) a += 4 * S * Math.exp(-dt * 14); }
  if (t >= TL.title) a += 11 * S * Math.exp(-(t - TL.title) * 9);
  if (t >= TL.exit) a += 13 * S * Math.exp(-(t - TL.exit) * 9);
  return a;
}

function frameSlash(sc: Scene, t: number) {
  drawSlashStage(sc, t);
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.globalAlpha = 1;
  const amp = shakeAmp3(t);
  const shx = (Math.random() - 0.5) * amp, shy = (Math.random() - 0.5) * amp;

  if (t < TL.exit) {
    ctx.save();
    ctx.translate(W / 2 + shx, H / 2 + shy);
    ctx.scale(1.02, 1.02);
    ctx.translate(-W / 2, -H / 2);
    ctx.drawImage(stage, 0, 0, W, H);
    ctx.restore();
  } else {
    // ฉากถูกฟันเป็นแถบเฉียง แต่ละแถบเลื่อนหลุดขึ้น/ลงสลับกัน
    const K = 9, sh = H * 0.28;
    const bx = (k: number, y: number) => (k <= 0 ? -sh * 1.2 : k >= K ? W + sh * 1.2 : (k * W) / K + sh * (0.5 - y / H));
    for (let i = 0; i < K; i++) {
      const lt = t - TL.exit - Math.abs(i - (K - 1) / 2) * 0.035;
      const p = clamp(lt / 0.5);
      const oy = (i % 2 ? 1 : -1) * easeInCubic(p) * H * 1.2;
      const al = 1 - clamp((p - 0.7) / 0.3);
      if (al <= 0) continue;
      ctx.save();
      ctx.translate(shx, shy + oy);
      ctx.globalAlpha = al;
      const poly: Pt[] = [[bx(i, 0), 0], [bx(i + 1, 0), 0], [bx(i + 1, H), H], [bx(i, H), H]];
      polyPath(ctx, poly);
      ctx.save();
      ctx.clip();
      ctx.drawImage(stage, 0, 0, W, H);
      ctx.restore();
      ctx.strokeStyle = "rgba(255,255,255,.9)";
      ctx.lineWidth = 3 * S;
      ctx.stroke();
      ctx.restore();
    }
  }

  let fl = 0;
  if (t < 0.07) fl = 0.8 * (1 - t / 0.07);
  const lt = t - TL.title;
  if (lt >= 0 && lt < 0.2) fl = Math.max(fl, 0.35 * (1 - lt / 0.2));
  const le = t - TL.exit;
  if (le >= 0 && le < 0.25) fl = Math.max(fl, 0.7 * Math.pow(1 - le / 0.25, 2));
  if (fl > 0) { ctx.globalAlpha = 1; ctx.fillStyle = `rgba(255,255,255,${fl})`; ctx.fillRect(0, 0, W, H); }
}

// ---------- แบบที่ 4: แสงทอง (สไตล์ Final Fantasy) ----------
function archPath(g: CanvasRenderingContext2D, cx: number, cy: number, w: number, h: number) {
  const r = w / 2;
  g.beginPath();
  g.moveTo(cx - w / 2, cy + h / 2);
  g.lineTo(cx - w / 2, cy - h / 2 + r);
  g.arc(cx, cy - h / 2 + r, r, Math.PI, 0);
  g.lineTo(cx + w / 2, cy + h / 2);
  g.closePath();
}

function frameRadiant(sc: Scene, t: number) {
  const g = ctx;
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.clearRect(0, 0, W, H);
  const cx = W / 2, cy = H / 2, diag = Math.hypot(W, H);
  const exitP = clamp((t - TL.exit) / 0.9);
  const ga = 1 - clamp((t - TL.exit - 0.1) / 0.8);
  const n = sc.fighters.length;
  const A = (k: number) => { g.globalAlpha = clamp(ga * k); };

  g.save();
  g.translate(cx, cy);
  const zoom = 1 + 0.4 * easeInCubic(exitP);
  g.scale(zoom, zoom);
  g.translate(-cx, -cy);

  // 1) พื้นหลังมืดน้ำเงินม่วง ค่อยๆ ทับแมพ
  const bg = g.createRadialGradient(cx, cy * 0.9, H * 0.1, cx, cy, diag * 0.62);
  bg.addColorStop(0, "#2a2766"); bg.addColorStop(0.55, "#12123a"); bg.addColorStop(1, "#04051a");
  A(0.94 * clamp(t / 0.6));
  g.fillStyle = bg; g.fillRect(-W, -H, W * 3, H * 3);

  // 2) แสงระเบิดจากกลางจอ
  const bt = t - 0.55;
  if (bt > 0 && bt < 0.8) {
    const k = bt / 0.8;
    const rr = easeOutCubic(k) * diag * 0.7;
    const bgl = g.createRadialGradient(cx, cy, 0, cx, cy, Math.max(1, rr));
    bgl.addColorStop(0, "rgba(255,250,225,1)"); bgl.addColorStop(0.45, "rgba(255,214,120,.7)"); bgl.addColorStop(1, "rgba(255,190,80,0)");
    A(Math.pow(1 - k, 1.2));
    g.fillStyle = bgl; g.fillRect(-W, -H, W * 3, H * 3);
    // เส้นแสงเลนส์แนวนอน
    g.save();
    g.globalCompositeOperation = "lighter";
    A(0.9 * (1 - k));
    const lw = W * 1.4 * easeOutCubic(Math.min(1, k * 2));
    const lg = g.createLinearGradient(cx - lw / 2, 0, cx + lw / 2, 0);
    lg.addColorStop(0, "rgba(255,230,160,0)"); lg.addColorStop(0.5, "rgba(255,248,220,1)"); lg.addColorStop(1, "rgba(255,230,160,0)");
    g.fillStyle = lg; g.fillRect(cx - lw / 2, cy - 5 * S, lw, 10 * S);
    g.restore();
  }

  // 3) รัศมีแสงหมุนช้าๆ และประกายลอย
  const fade = clamp((t - 0.8) / 0.6);
  if (fade > 0) {
    g.save();
    g.globalCompositeOperation = "lighter";
    sc.rays.forEach((r, i) => {
      if (i > 22) return;
      const a = r.a + t * 0.05;
      A(0.09 * fade * (0.5 + r.al * 4));
      g.fillStyle = "rgb(255,214,120)";
      g.beginPath();
      g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(a - r.w * 2.4) * diag, cy + Math.sin(a - r.w * 2.4) * diag);
      g.lineTo(cx + Math.cos(a + r.w * 2.4) * diag, cy + Math.sin(a + r.w * 2.4) * diag);
      g.closePath(); g.fill();
    });
    sc.motes.forEach((m) => {
      const y = H - ((m.y * H + t * m.sp * 1.2 * S) % (H + 40));
      A((0.35 + 0.4 * Math.sin(t * 2.4 + m.ph)) * fade);
      g.fillStyle = "rgb(255,226,150)";
      g.beginPath(); g.arc(m.x * W + Math.sin(t + m.ph) * 14 * S, y, m.r * 1.3 * S, 0, Math.PI * 2); g.fill();
    });
    g.restore();
  }

  // 4) กรอบโค้งทองพร้อมตัวละคร เสาแสงตกลงมาก่อน
  sc.fighters.forEach((f, i) => {
    const lt = t - (TL.panels + i * 0.14);
    const p = clamp(lt / 0.7);
    if (p <= 0) return;
    const e = easeOutCubic(p);
    const slotW = W / n;
    const fw = Math.min(slotW * 0.8, H * 0.4), fh = fw * 1.6;
    const fcx = (i + 0.5) * slotW, fcy = H * 0.415 + (1 - e) * fh * 0.35;

    // เสาแสง
    const pe = Math.sin(Math.PI * clamp(lt / 1.0));
    if (pe > 0) {
      g.save();
      g.globalCompositeOperation = "lighter";
      const pg = g.createLinearGradient(0, 0, 0, H * 0.85);
      pg.addColorStop(0, "rgba(255,230,160,0)"); pg.addColorStop(0.5, `rgba(255,226,150,${0.5 * pe})`); pg.addColorStop(1, "rgba(255,200,90,0)");
      A(1);
      g.fillStyle = pg;
      g.fillRect(fcx - fw * 0.55, 0, fw * 1.1, H * 0.85);
      g.restore();
    }

    // ภาพตัวละครในกรอบโค้ง
    A(clamp(p * 2));
    g.save();
    archPath(g, fcx, fcy, fw, fh);
    g.clip();
    const pbg = g.createLinearGradient(0, fcy - fh / 2, 0, fcy + fh / 2);
    pbg.addColorStop(0, `hsl(${f.hue} 55% 30%)`); pbg.addColorStop(1, `hsl(${f.hue} 60% 9%)`);
    g.fillStyle = pbg; g.fillRect(fcx - fw, fcy - fh, fw * 2, fh * 2);
    const [iw, ih] = dim(f.img);
    const scl = Math.max(fw / iw, fh / ih) * (1.04 + 0.03 * clamp((t - TL.panels) / 3)) * f.zoom;
    const dw = iw * scl, dh = ih * scl;
    g.drawImage(f.img, fcx - fw / 2 + (fw - dw) * f.fx, fcy - fh / 2 + (fh - dh) * f.fy, dw, dh);
    const sweep = clamp((lt - 0.7) / 0.7);
    if (sweep > 0 && sweep < 1) {
      g.save();
      g.globalCompositeOperation = "lighter";
      const sx = fcx - fw + (fw * 2.4) * sweep;
      const sg = g.createLinearGradient(sx - fw * 0.25, 0, sx + fw * 0.25, 0);
      sg.addColorStop(0, "rgba(255,255,255,0)"); sg.addColorStop(0.5, "rgba(255,255,255,.4)"); sg.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = sg; g.fillRect(fcx - fw, fcy - fh / 2, fw * 2, fh);
      g.restore();
    }
    const vg = g.createLinearGradient(0, fcy + fh * 0.2, 0, fcy + fh / 2);
    vg.addColorStop(0, "rgba(4,5,26,0)"); vg.addColorStop(1, "rgba(4,5,26,.7)");
    g.fillStyle = vg; g.fillRect(fcx - fw, fcy + fh * 0.2, fw * 2, fh);
    g.restore();

    // ขอบทอง 2 ชั้น
    g.save();
    g.shadowColor = "rgba(255,210,110,.9)"; g.shadowBlur = 16 * S;
    g.strokeStyle = "#f6d98a"; g.lineWidth = 5 * S;
    archPath(g, fcx, fcy, fw, fh); g.stroke();
    g.shadowBlur = 0;
    g.strokeStyle = "rgba(255,255,255,.85)"; g.lineWidth = 1.5 * S;
    archPath(g, fcx, fcy, fw - 18 * S, fh - 18 * S); g.stroke();
    g.restore();

    // ริบบิ้นชื่อ
    const ry = fcy + fh / 2 + 6 * S, rw = fw * 1.04, rh = 46 * S;
    const rg = g.createLinearGradient(0, ry, 0, ry + rh);
    rg.addColorStop(0, "#fbeab0"); rg.addColorStop(0.5, "#e2b24a"); rg.addColorStop(1, "#a8761c");
    g.fillStyle = rg;
    g.beginPath();
    g.moveTo(fcx - rw / 2, ry); g.lineTo(fcx + rw / 2, ry); g.lineTo(fcx + rw / 2 + 12 * S, ry + rh / 2); g.lineTo(fcx + rw / 2, ry + rh);
    g.lineTo(fcx - rw / 2, ry + rh); g.lineTo(fcx - rw / 2 - 12 * S, ry + rh / 2);
    g.closePath(); g.fill();
    g.strokeStyle = "rgba(60,36,6,.7)"; g.lineWidth = 1.5 * S; g.stroke();
    g.textAlign = "center"; g.textBaseline = "middle";
    g.font = `800 ${Math.max(14, 26 * S)}px Georgia, "Noto Sans Thai", serif`;
    let nm = f.name;
    while (nm.length > 2 && g.measureText(nm).width > rw * 0.88) nm = nm.slice(0, -1);
    g.fillStyle = "#1a1235";
    g.fillText(nm, fcx, ry + rh / 2 + 1 * S);
    if (f.line) {
      g.font = `italic 600 ${Math.max(11, 20 * S)}px "Noto Sans Thai", Georgia, serif`;
      let ln = f.line;
      while (ln.length > 2 && g.measureText(ln).width > rw * 1.1) ln = ln.slice(0, -1);
      g.lineWidth = 5 * S; g.strokeStyle = "rgba(8,6,30,.9)";
      g.strokeText(ln, fcx, ry + rh + 20 * S);
      g.fillStyle = "#f6e4ae";
      g.fillText(ln, fcx, ry + rh + 20 * S);
    }
  });

  // 5) ข้อความหลักสีทอง พร้อมเส้นประดับ
  const tl = t - TL.title;
  if (tl > 0) {
    const p = clamp(tl / 0.8);
    const ty = H * 0.885;
    g.save();
    g.translate(cx, ty);
    const s2 = 1.12 - 0.12 * easeOutCubic(p);
    g.scale(s2, s2);
    A(p);
    g.textAlign = "center"; g.textBaseline = "middle"; g.lineJoin = "round";
    let fs = 108 * S;
    const font = (v: number) => `900 ${v}px Georgia, "Times New Roman", "Noto Sans Thai", serif`;
    g.font = font(fs);
    try { (g as any).letterSpacing = `${Math.round(lerp(34 * S, 5 * S, easeOutCubic(p)))}px`; } catch {}
    const mw = g.measureText(sc.title).width;
    if (mw > W * 0.78) { fs *= (W * 0.78) / mw; g.font = font(fs); }
    const tw = g.measureText(sc.title).width;
    const tg = g.createLinearGradient(0, -fs / 2, 0, fs / 2);
    tg.addColorStop(0, "#fffbe0"); tg.addColorStop(0.5, "#f5c451"); tg.addColorStop(1, "#b9791a");
    g.shadowColor = "rgba(255,200,90,.85)"; g.shadowBlur = 26 * S;
    g.strokeStyle = "#1a1235"; g.lineWidth = fs * 0.07;
    g.strokeText(sc.title, 0, 0);
    g.shadowBlur = 0;
    g.fillStyle = tg; g.fillText(sc.title, 0, 0);
    // เส้นประดับสองข้าง
    const lw = Math.min(W * 0.17, (W - tw) / 2 - 30 * S);
    if (lw > 20) {
      for (const side of [-1, 1]) {
        const x0 = side * (tw / 2 + 24 * S);
        const lg = g.createLinearGradient(x0, 0, x0 + side * lw, 0);
        lg.addColorStop(0, "rgba(246,217,138,.95)"); lg.addColorStop(1, "rgba(246,217,138,0)");
        g.fillStyle = lg; g.fillRect(Math.min(x0, x0 + side * lw), -1.5 * S, lw, 3 * S);
        g.save(); g.translate(x0, 0); g.rotate(Math.PI / 4);
        g.fillStyle = "#f6d98a"; g.fillRect(-6 * S, -6 * S, 12 * S, 12 * S);
        g.restore();
      }
    }
    // ประกายดาววิ่งผ่านตัวอักษร
    const sp = clamp((tl - 0.5) / 0.9);
    if (sp > 0 && sp < 1) {
      const sx = -tw / 2 + tw * sp;
      g.save();
      g.globalCompositeOperation = "lighter";
      A(Math.sin(Math.PI * sp));
      g.fillStyle = "rgb(255,248,220)";
      const L = 46 * S, th = 4 * S;
      g.beginPath();
      g.moveTo(sx, -L); g.lineTo(sx + th, -th); g.lineTo(sx + L, 0); g.lineTo(sx + th, th);
      g.lineTo(sx, L); g.lineTo(sx - th, th); g.lineTo(sx - L, 0); g.lineTo(sx - th, -th);
      g.closePath(); g.fill();
      g.restore();
    }
    if (sc.subtitle) {
      A(clamp((tl - 0.3) / 0.4));
      g.font = `700 ${Math.max(14, 32 * S)}px "Noto Sans Thai", Georgia, serif`;
      try { (g as any).letterSpacing = `${Math.round(9 * S)}px`; } catch {}
      g.fillStyle = "#f6e4ae";
      g.fillText(sc.subtitle, 0, fs * 0.66);
    }
    try { (g as any).letterSpacing = "0px"; } catch {}
    g.restore();
  }
  g.restore();

  // 6) แฟลชสีขาว/ทองตอนจบ
  const fe = t - TL.exit;
  g.globalAlpha = 1;
  if (fe > 0 && fe < 1.0) {
    const k = fe / 1.0;
    const fl = Math.sin(Math.PI * Math.min(1, k * 1.15)) * 0.95;
    g.fillStyle = `rgba(255,246,214,${fl})`;
    g.fillRect(0, 0, W, H);
  }
}

// ---------- แบนเนอร์เปิดตัว (ศัตรู/บอส) ----------
function frameBanner(sc: Scene, t: number) {
  const g = ctx;
  g.setTransform(DPR, 0, 0, DPR, 0, 0);
  g.clearRect(0, 0, W, H);
  const f = sc.fighters[0];
  const acc = sc.accent;
  const exitP = clamp((t - TL.exit) / 0.7);
  const ga = 1 - easeInCubic(exitP);
  const cx = W / 2, cy = H * 0.5;
  const enter = easeOutExpo(clamp(t / 0.4));
  const bandH = H * 0.3 * (1 - easeInCubic(exitP));
  const amp = t < 0.7 ? 8 * S * Math.exp(-t * 6) : t >= TL.exit ? 10 * S * Math.exp(-(t - TL.exit) * 8) : 0;
  const shx = (Math.random() - 0.5) * amp, shy = (Math.random() - 0.5) * amp;

  // มืดลงเล็กน้อยรอบๆ
  g.globalAlpha = 0.55 * clamp(t / 0.3) * ga;
  g.fillStyle = "#04030a"; g.fillRect(0, 0, W, H);
  g.globalAlpha = 1;

  g.save();
  g.translate(shx, shy);
  const slide = (1 - enter) * W * 1.1 - exitP * W * 0.6;
  // แถบสีเน้นด้านหลัง
  g.save();
  g.translate(cx + slide * -0.7, cy);
  g.transform(1, 0, -0.22, 1, 0, 0);
  g.globalAlpha = 0.9 * ga;
  g.fillStyle = acc;
  g.fillRect(-W * 0.8, -bandH * 0.62, W * 1.6, bandH * 1.24);
  g.restore();
  // แถบดำหลัก
  g.save();
  g.translate(cx + slide, cy);
  g.transform(1, 0, -0.22, 1, 0, 0);
  g.globalAlpha = ga;
  g.fillStyle = "#06050b";
  g.fillRect(-W * 0.8, -bandH / 2, W * 1.6, bandH);
  g.fillStyle = "rgba(255,255,255,.9)";
  g.fillRect(-W * 0.8, -bandH / 2, W * 1.6, 4 * S);
  g.fillRect(-W * 0.8, bandH / 2 - 4 * S, W * 1.6, 4 * S);
  // เส้นความเร็วในแถบ
  g.fillStyle = "rgba(255,255,255,.07)";
  sc.rays.forEach((r, i) => {
    if (i > 24) return;
    const L = (180 + (i % 5) * 90) * S;
    const x = ((r.a * 200 + t * (700 + (i % 4) * 200)) % (W * 1.6 + L)) - W * 0.8;
    const y = (-0.5 + ((i * 0.37) % 1)) * bandH;
    g.fillRect(x, y, L, 3 * S);
  });
  g.restore();

  // รูปตัวละครโผล่เหนือแถบด้านซ้าย
  if (f) {
    const lt = t - TL.panels;
    const p = clamp(lt / 0.5);
    if (p > 0) {
      const e = easeOutBack(p, 1.5);
      const ch = H * 0.62, cw = ch * 0.62, sk = ch * 0.07;
      const px = W * 0.2 + (1 - e) * -W * 0.4 - exitP * W * 0.5, py = cy - bandH * 0.1;
      g.save();
      g.globalAlpha = ga;
      g.translate(px, py);
      g.rotate(-0.03);
      const quad = (k: number): Pt[] => [
        [(-cw / 2 + sk) * k, (-ch / 2) * k], [(cw / 2 + sk) * k, (-ch / 2) * k],
        [(cw / 2 - sk) * k, (ch / 2) * k], [(-cw / 2 - sk) * k, (ch / 2) * k],
      ];
      g.save(); g.translate(14 * S, 12 * S); polyPath(g, quad(1.03)); g.fillStyle = "rgba(0,0,0,.55)"; g.fill(); g.restore();
      polyPath(g, quad(1.04)); g.fillStyle = "#ffffff"; g.fill();
      g.save();
      polyPath(g, quad(1)); g.clip();
      const bgc = g.createLinearGradient(0, -ch / 2, 0, ch / 2);
      bgc.addColorStop(0, `hsl(${f.hue} 45% 26%)`); bgc.addColorStop(1, `hsl(${f.hue} 55% 8%)`);
      g.fillStyle = bgc; g.fillRect(-cw, -ch, cw * 2, ch * 2);
      const [iw, ih] = dim(f.img);
      const bw = cw + sk * 2;
      const scl = Math.max(bw / iw, ch / ih) * f.zoom;
      const dw = iw * scl, dh = ih * scl;
      g.drawImage(f.img, -bw / 2 + (bw - dw) * f.fx, -ch / 2 + (ch - dh) * f.fy, dw, dh);
      const fl = clamp(1 - (lt - 0.35) / 0.2);
      if (lt > 0.35 && fl > 0) { g.fillStyle = `rgba(255,255,255,${0.7 * fl * fl})`; g.fillRect(-cw, -ch, cw * 2, ch * 2); }
      g.restore();
      g.restore();
    }
  }

  // ชื่อและคำอธิบายพุ่งเข้ามาจากขวา
  const tl = t - TL.title;
  if (tl > 0) {
    const p = clamp(tl / 0.35);
    const e = easeOutExpo(p);
    g.save();
    g.globalAlpha = ga * clamp(p * 3);
    g.translate(W * 0.37 + (1 - e) * W * 0.6 + exitP * W * 0.3, cy);
    g.transform(1, 0, -0.22, 1, 0, 0);
    g.textAlign = "left"; g.textBaseline = "middle"; g.lineJoin = "round";
    let fs = 112 * S;
    const font = (v: number) => `italic 900 ${v}px Impact, "Arial Black", "Noto Sans Thai", sans-serif`;
    g.font = font(fs);
    const maxW = W * 0.56;
    const mw = g.measureText(sc.title).width;
    if (mw > maxW) { fs *= maxW / mw; g.font = font(fs); }
    g.fillStyle = acc; g.fillText(sc.title, 5 * S, -bandH * 0.08 + 5 * S);
    g.strokeStyle = "#06050b"; g.lineWidth = fs * 0.08; g.strokeText(sc.title, 0, -bandH * 0.08);
    g.fillStyle = "#ffffff"; g.fillText(sc.title, 0, -bandH * 0.08);
    if (sc.subtitle) {
      g.font = `italic 700 ${Math.max(14, 36 * S)}px "Noto Sans Thai", system-ui, sans-serif`;
      g.fillStyle = "#ffe6ea";
      g.fillText(sc.subtitle, 4 * S, fs * 0.62);
    }
    g.restore();
  }
  g.restore();

  // แฟลช
  let fl = 0;
  if (t < 0.1) fl = 0.7 * (1 - t / 0.1);
  const le = t - TL.exit;
  if (le >= 0 && le < 0.2) fl = Math.max(fl, 0.5 * (1 - le / 0.2));
  if (fl > 0) { g.globalAlpha = 1; g.fillStyle = `rgba(255,255,255,${fl})`; g.fillRect(0, 0, W, H); }
}

function frame(sc: Scene, t: number) {
  if (STYLE === 2) frameReveal(sc, t);
  else if (STYLE === 3) frameSlash(sc, t);
  else if (STYLE === 4) frameRadiant(sc, t);
  else if (STYLE === 5) frameBanner(sc, t);
  else frameCrack(sc, t);
}

// ---------- เริ่มทำงาน ----------
function resize() {
  DPR = Math.min(window.devicePixelRatio || 1, 1.5);
  W = window.innerWidth; H = window.innerHeight;
  S = Math.min(W / 1600, H / 900);
  for (const c of [canvas, stage]) { c.width = Math.round(W * DPR); c.height = Math.round(H * DPR); }
}

function parsePayload(): PlayPayload {
  const raw = new URLSearchParams(location.search).get("d");
  if (raw) {
    try { return JSON.parse(raw) as PlayPayload; } catch {}
  }
  // โหมดทดสอบ (เปิด overlay.html ตรงๆ ในเบราว์เซอร์)
  return {
    fighters: ["Aria", "Kael", "Mira", "Dorn"].map((n, i) => ({ id: String(i), name: n, img: "" })),
    title: "BATTLE START",
    subtitle: "เข้าสู่การต่อสู้",
    sound: true,
    style: ((new URLSearchParams(location.search).get("style") as string) || "crack") as PlayPayload["style"],
  };
}

async function run() {
  const payload = parsePayload();
  currentPayload = payload;
  STYLE = payload.style === "reveal" ? 2 : payload.style === "slash" ? 3 : payload.style === "radiant" ? 4 : payload.style === "banner" ? 5 : 1;
  TL = STYLE === 2 ? TL2 : STYLE === 3 ? TL3 : STYLE === 4 ? TL4 : STYLE === 5 ? TL5 : T;
  SPEED = clamp(payload.speed || 1, 0.6, 1.6);
  const volume = clamp(payload.volume ?? 0.85, 0, 1);
  resize();

  let hostAlive = false;
  try { hostAlive = Date.now() - Number(localStorage.getItem(AUDIO_FLAG) || 0) < 3500; } catch {}
  const audio = payload.sound && !hostAlive ? new BattleAudio(volume) : null;
  const soundOk = audio ? await audio.unlock() : false;

  const fighters = await Promise.all(
    payload.fighters.slice(0, 6).map(async (f, i) => {
      const hue = HUES[i % HUES.length];
      return {
        name: f.name, hue, img: await loadImg(f.img, f.name, hue),
        fx: f.fx ?? 0.5, fy: f.fy ?? 0.12, zoom: f.zoom ?? 1, line: (f.line || "").trim(),
      };
    })
  );

  const r = rng(Date.now() & 0xffff);
  const sc: Scene = {
    fighters,
    title: payload.title,
    subtitle: payload.subtitle,
    glass: makeGlass((Math.random() * 1e9) | 0),
    motes: Array.from({ length: 46 }, () => ({ x: r(), y: r(), sp: 40 + r() * 90, r: 1 + r() * 2.4, ph: r() * 6 })),
    halftone: STYLE === 3 ? makeHalftone() : null,
    chips: Array.from({ length: 30 }, () => ({ a: r() * Math.PI * 2, sp: 140 + r() * 420, rot: r() * 6, rs: (r() - 0.5) * 10, size: 3 + r() * 7 })),
    rays: Array.from({ length: 64 }, () => ({ a: r() * Math.PI * 2, w: 0.004 + r() * 0.014, al: 0.03 + r() * 0.1 })),
    accent: payload.accent || "#e5122d",
  };

  const exitSec = TL.exit / SPEED, endSec = TL.end / SPEED;
  if (OBR.isAvailable) {
    OBR.broadcast.sendMessage(CH_START, {
      n: fighters.length, sound: payload.sound, shatterUrl: payload.shatterUrl || "", exit: exitSec, kind: SOUND_KIND(),
      introUrl: payload.introUrl || "", volume, endSec,
    }, { destination: "LOCAL" });
  }
  const custom = soundOk && !!payload.shatterUrl;
  let shatterEl: HTMLAudioElement | null = null;
  if (custom) {
    shatterEl = new Audio(payload.shatterUrl);
    shatterEl.preload = "auto";
    shatterEl.volume = volume;
  }
  // เพลง/เสียงตอนเริ่ม (กรณีไม่มีตัวเล่นเสียงค้างไว้ ลองเล่นเองเผื่อเบราว์เซอร์อนุญาต)
  let introEl: HTMLAudioElement | null = null;
  if (payload.sound && !hostAlive && payload.introUrl) {
    introEl = new Audio(payload.introUrl);
    introEl.volume = volume;
    introEl.play().catch(() => {});
  }
  let shatterPlayed = false;
  if (soundOk) audio!.play(fighters.length, custom, exitSec, SOUND_KIND());

  const start = performance.now();
  const loop = () => {
    const real = (performance.now() - start) / 1000;
    const t = real * SPEED;
    if (introEl) {
      const left = endSec - real;
      introEl.volume = volume * clamp(left / 0.8);
    }
    if (shatterEl && !shatterPlayed && t >= TL.exit) {
      shatterPlayed = true;
      shatterEl.play().catch(() => {});
    }
    if (t >= TL.end) { introEl?.pause(); return finish(audio); }
    frame(sc, t);
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

function finish(audio: BattleAudio | null) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  audio?.close();
  if (OBR.isAvailable) {
    if (currentPayload?.tokenFx && currentPayload.tokenFx.length > 0) {
      OBR.broadcast.sendMessage(CH_FXC, currentPayload.tokenFx, { destination: "LOCAL" });
    }
    OBR.modal.close(MODAL_ID);
  } else {
    // โหมดทดสอบ: คลิกเพื่อเล่นซ้ำ
    document.body.addEventListener("click", () => run(), { once: true });
  }
}

window.addEventListener("resize", resize);
if (OBR.isAvailable) OBR.onReady(() => { run(); });
else run();
