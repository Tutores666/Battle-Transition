import OBR from "@owlbear-rodeo/sdk";
import { AUDIO_FLAG, CH_FX, CH_START, MODAL_ID, PlayPayload, T } from "./shared";

type Timeline = { fly?: number; slam: number; panels: number; title: number; exit: number; end: number; hits?: number[] };
// แบบที่ 2: โชว์ตัวละครให้ครบก่อน แล้วกระแทกสามครั้ง รอยร้าวค่อยๆ ลามจนแตก
const TL2: Timeline = { slam: -10, panels: 0.15, title: 1.7, exit: 4.3, end: 5.5, hits: [2.7, 3.15, 3.6] };
let TL: Timeline = T;
let STYLE = 1;
let currentPayload: PlayPayload | null = null;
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
const easeInCubic = (x: number) => x * x * x;
const easeOutExpo = (x: number) => (x >= 1 ? 1 : 1 - Math.pow(2, -10 * x));
const easeOutBack = (x: number) => {
  const c1 = 1.5, c3 = c1 + 1;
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
  fighters: { name: string; img: Img; hue: number }[];
  title: string;
  subtitle: string;
  glass: Glass;
  motes: { x: number; y: number; sp: number; r: number; ph: number }[];
  rays: { a: number; w: number; al: number }[];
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
    const zoom = 1.0 + 0.05 * clamp(tp / 4);
    const scl = Math.max(bw / iw, H / ih) * zoom;
    const dw = iw * scl, dh = ih * scl;
    const dx = x0 + (bw - dw) / 2 + (i % 2 ? -1 : 1) * 26 * S * tp * 0.4;
    const dy = (H - dh) * 0.12;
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

function frame(sc: Scene, t: number) {
  if (STYLE === 2) frameReveal(sc, t); else frameCrack(sc, t);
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
    style: new URLSearchParams(location.search).get("style") === "reveal" ? "reveal" : "crack",
  };
}

async function run() {
  const payload = parsePayload();
  currentPayload = payload;
  STYLE = payload.style === "reveal" ? 2 : 1;
  TL = STYLE === 2 ? TL2 : T;
  resize();

  let hostAlive = false;
  try { hostAlive = Date.now() - Number(localStorage.getItem(AUDIO_FLAG) || 0) < 3500; } catch {}
  const audio = payload.sound && !hostAlive ? new BattleAudio() : null;
  const soundOk = audio ? await audio.unlock() : false;

  const fighters = await Promise.all(
    payload.fighters.slice(0, 6).map(async (f, i) => {
      const hue = HUES[i % HUES.length];
      return { name: f.name, hue, img: await loadImg(f.img, f.name, hue) };
    })
  );

  const r = rng(Date.now() & 0xffff);
  const sc: Scene = {
    fighters,
    title: payload.title,
    subtitle: payload.subtitle,
    glass: makeGlass((Math.random() * 1e9) | 0),
    motes: Array.from({ length: 46 }, () => ({ x: r(), y: r(), sp: 40 + r() * 90, r: 1 + r() * 2.4, ph: r() * 6 })),
    chips: Array.from({ length: 30 }, () => ({ a: r() * Math.PI * 2, sp: 140 + r() * 420, rot: r() * 6, rs: (r() - 0.5) * 10, size: 3 + r() * 7 })),
    rays: Array.from({ length: 64 }, () => ({ a: r() * Math.PI * 2, w: 0.004 + r() * 0.014, al: 0.03 + r() * 0.1 })),
  };

  if (OBR.isAvailable) {
    OBR.broadcast.sendMessage(CH_START, { n: fighters.length, sound: payload.sound, shatterUrl: payload.shatterUrl || "", exit: TL.exit }, { destination: "LOCAL" });
  }
  const custom = soundOk && !!payload.shatterUrl;
  let shatterEl: HTMLAudioElement | null = null;
  if (custom) {
    shatterEl = new Audio(payload.shatterUrl);
    shatterEl.preload = "auto";
  }
  let shatterPlayed = false;
  if (soundOk) audio!.play(fighters.length, custom, TL.exit);

  const start = performance.now();
  const loop = () => {
    const t = (performance.now() - start) / 1000;
    if (shatterEl && !shatterPlayed && t >= TL.exit) {
      shatterPlayed = true;
      shatterEl.play().catch(() => {});
    }
    if (t >= TL.end) return finish(audio);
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
      OBR.broadcast.sendMessage(CH_FX, currentPayload.tokenFx, { destination: "LOCAL" });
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
