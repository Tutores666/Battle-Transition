import OBR from "@owlbear-rodeo/sdk";
import { MODAL_ID, PlayPayload, T } from "./shared";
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
interface Crack { pts: Pt[]; rd: number[]; w: number; }
interface Edge { a: Pt; b: Pt; ra: number; rb: number; }
interface Glass {
  cracks: Crack[];
  edges: Edge[];
  shards: Shard[]; cx: number; cy: number; maxR: number;
}

// ตัดพื้นที่เป็นเซลล์ Voronoi: เศษกระจกรูปทรงไม่เป็นระเบียบ ละเอียดตรงจุดกระแทก ใหญ่ขึ้นเมื่อห่างออกไป
function voronoi(sites: Pt[], x0: number, y0: number, x1: number, y1: number): Pt[][] {
  return sites.map((s, i) => {
    let poly: Pt[] = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
    for (let j = 0; j < sites.length && poly.length > 0; j++) {
      if (j === i) continue;
      const o = sites[j];
      const nx = o[0] - s[0], ny = o[1] - s[1];
      const c = o[0] * o[0] + o[1] * o[1] - s[0] * s[0] - s[1] * s[1];
      const f = (p: Pt) => 2 * (p[0] * nx + p[1] * ny) - c;
      const out: Pt[] = [];
      for (let k = 0; k < poly.length; k++) {
        const a = poly[k], b = poly[(k + 1) % poly.length];
        const fa = f(a), fb = f(b);
        if (fa <= 0) out.push(a);
        if ((fa < 0 && fb > 0) || (fa > 0 && fb < 0)) {
          const t = fa / (fa - fb);
          out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
        }
      }
      poly = out;
    }
    return poly;
  });
}

function makeGlass(seed: number): Glass {
  const r = rng(seed);
  const cx = W / 2, cy = H / 2;
  const reach = Math.hypot(W, H) * 0.55;
  const sites: Pt[] = [];
  for (let tries = 0; tries < 8000 && sites.length < 110; tries++) {
    const rr = reach * Math.pow(r(), 1.9);
    const a = r() * Math.PI * 2;
    const p: Pt = [cx + Math.cos(a) * rr, cy + Math.sin(a) * rr];
    if (p[0] < -60 || p[0] > W + 60 || p[1] < -60 || p[1] > H + 60) continue;
    const md = (44 + 0.17 * rr) * S;
    if (sites.every((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) >= md)) sites.push(p);
  }
  const cells = voronoi(sites, -60, -60, W + 60, H + 60);
  const shards: Shard[] = [];
  for (const raw of cells) {
    if (raw.length < 3) continue;
    const mx = raw.reduce((a, p) => a + p[0], 0) / raw.length;
    const my = raw.reduce((a, p) => a + p[1], 0) / raw.length;
    const pts = raw.map((p) => [p[0] - mx, p[1] - my] as Pt);
    const xs = raw.map((p) => p[0]), ys = raw.map((p) => p[1]);
    const bx = Math.min(...xs) - 2, by = Math.min(...ys) - 2;
    const bw = Math.max(...xs) - bx + 2, bh = Math.max(...ys) - by + 2;
    let dx = mx - cx, dy = my - cy;
    const dist = Math.hypot(dx, dy) || 1; dx /= dist; dy /= dist;
    const ring = Math.min(5, Math.floor((dist / reach) * 6));
    const speed = 380 + r() * 1100;
    shards.push({
      pts, cx: mx, cy: my, bx, by, bw, bh, ring, dirx: dx, diry: dy,
      inDelay: ring * 0.035 + r() * 0.09,
      inDist: (160 + r() * 520) * S,
      inRot: (r() - 0.5) * 1.3,
      inScale: 1.2 + r() * 0.5,
      outDelay: ring * 0.03 + r() * 0.12,
      vx: dx * speed * S + (r() - 0.5) * 260 * S,
      vy: dy * speed * S + (r() - 0.5) * 260 * S - 120 * S,
      vr: (r() - 0.5) * 7,
      shade: r(),
    });
  }
  // เส้นขอบของเศษกระจก ใช้เป็นรอยร้าวที่ค่อยๆ แผ่ออก แล้วกลายเป็นเศษกระจกจริง
  const edges: Edge[] = [];
  for (const sh of shards) {
    for (let k = 0; k < sh.pts.length; k++) {
      let a: Pt = [sh.cx + sh.pts[k][0], sh.cy + sh.pts[k][1]];
      let b: Pt = [sh.cx + sh.pts[(k + 1) % sh.pts.length][0], sh.cy + sh.pts[(k + 1) % sh.pts.length][1]];
      let ra = Math.hypot(a[0] - cx, a[1] - cy), rb = Math.hypot(b[0] - cx, b[1] - cy);
      if (ra > rb) { [a, b] = [b, a]; [ra, rb] = [rb, ra]; }
      edges.push({ a, b, ra, rb });
    }
  }
  return { cracks: makeCracks(r, cx, cy), edges, shards, cx, cy, maxR: reach };
}

// รอยร้าวแบบสุ่มซิกแซก แตกกิ่ง ออกจากจุดกึ่งกลางจอ
function makeCracks(r: () => number, cx: number, cy: number): Crack[] {
  const out: Crack[] = [];
  const reach = Math.hypot(W, H) * 0.52;
  const rdist = (p: Pt) => Math.hypot(p[0] - cx, p[1] - cy);
  const grow = (x: number, y: number, ang: number, len: number, w: number, depth: number) => {
    const pts: Pt[] = [[x, y]];
    let d = 0, a = ang;
    while (d < len) {
      const seg = (26 + r() * 58) * S;
      a += (r() - 0.5) * 0.6;
      x += Math.cos(a) * seg; y += Math.sin(a) * seg; d += seg;
      pts.push([x, y]);
      if (depth < 2 && r() < 0.24 && len - d > 80 * S) {
        grow(x, y, a + (r() < 0.5 ? -1 : 1) * (0.45 + r() * 0.7), (len - d) * (0.35 + r() * 0.35), w * 0.62, depth + 1);
      }
    }
    out.push({ pts, rd: pts.map(rdist), w });
  };
  const N = 11 + Math.floor(r() * 4);
  const mains: Crack[] = [];
  for (let i = 0; i < N; i++) {
    const before = out.length;
    grow(cx, cy, (i / N) * Math.PI * 2 + (r() - 0.5) * 0.5, reach * (0.5 + r() * 0.5), 2.6 * S, 0);
    mains.push(out[out.length - 1]); // กิ่งหลักถูก push หลังกิ่งย่อย
    void before;
  }
  // เส้นเชื่อมรอบๆ คล้ายใยแมงมุมของกระจก
  const at = (c: Crack, rr: number): Pt | null => {
    for (let k = 1; k < c.pts.length; k++) {
      if (c.rd[k] >= rr && c.rd[k - 1] <= rr) {
        const f = (rr - c.rd[k - 1]) / (c.rd[k] - c.rd[k - 1] || 1);
        return [c.pts[k - 1][0] + (c.pts[k][0] - c.pts[k - 1][0]) * f, c.pts[k - 1][1] + (c.pts[k][1] - c.pts[k - 1][1]) * f];
      }
    }
    return null;
  };
  [0.1, 0.19, 0.3].forEach((fr) => {
    const rr = reach * fr;
    for (let i = 0; i < mains.length; i++) {
      if (r() < 0.3) continue;
      const a = at(mains[i], rr), b = at(mains[(i + 1) % mains.length], rr);
      if (!a || !b) continue;
      const mid: Pt = [(a[0] + b[0]) / 2 + (r() - 0.5) * 22 * S, (a[1] + b[1]) / 2 + (r() - 0.5) * 22 * S];
      const pts: Pt[] = [a, mid, b];
      out.push({ pts, rd: pts.map(rdist), w: 1.2 * S });
    }
  });
  return out;
}

// ---------- ฉากหลัก (วาดลง offscreen) ----------
interface Scene {
  fighters: { name: string; img: Img; hue: number }[];
  title: string;
  subtitle: string;
  glass: Glass;
  motes: { x: number; y: number; sp: number; r: number; ph: number }[];
  rays: { a: number; w: number; al: number }[];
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
  const tp = t - T.panels;

  sc.fighters.forEach((f, i) => {
    const lt = t - (T.panels + i * 0.12);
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
  const fadeIn = clamp((t - T.panels - 0.3) / 0.6);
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
  const lt = t - T.title;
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

// ---------- รอยร้าว ----------
function drawCracks(gl: Glass, t: number, alpha: number) {
  if (alpha <= 0) return;
  const p = clamp(t / (T.slam - 0.1));
  const front = easeOutCubic(p) * Math.hypot(W, H) * 0.55;
  ctx.save();
  // จุดกระแทกตรงกลางจอ
  const glow = ctx.createRadialGradient(gl.cx, gl.cy, 0, gl.cx, gl.cy, 140 * S);
  glow.addColorStop(0, `rgba(255,255,255,${0.9 * alpha})`);
  glow.addColorStop(0.35, `rgba(190,215,255,${0.35 * alpha})`);
  glow.addColorStop(1, "rgba(190,215,255,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(gl.cx - 160 * S, gl.cy - 160 * S, 320 * S, 320 * S);

  ctx.lineCap = "round"; ctx.lineJoin = "round";
  const trace = (c: Crack) => {
    if (c.rd[0] > front) return false;
    ctx.beginPath();
    ctx.moveTo(c.pts[0][0], c.pts[0][1]);
    for (let i = 1; i < c.pts.length; i++) {
      if (c.rd[i] <= front) { ctx.lineTo(c.pts[i][0], c.pts[i][1]); continue; }
      if (c.rd[i] > c.rd[i - 1]) {
        const f = (front - c.rd[i - 1]) / (c.rd[i] - c.rd[i - 1]);
        ctx.lineTo(c.pts[i - 1][0] + (c.pts[i][0] - c.pts[i - 1][0]) * f, c.pts[i - 1][1] + (c.pts[i][1] - c.pts[i - 1][1]) * f);
      }
      break;
    }
    return true;
  };
  // เส้นขอบเศษกระจก (แผ่ตามหลังรอยร้าวหลักเล็กน้อย)
  const f2 = front * 0.92;
  ctx.strokeStyle = `rgba(235,242,255,${0.6 * alpha})`;
  ctx.lineWidth = 1.2 * S;
  ctx.beginPath();
  for (const e of gl.edges) {
    if (e.ra > f2) continue;
    ctx.moveTo(e.a[0], e.a[1]);
    if (e.rb <= f2) ctx.lineTo(e.b[0], e.b[1]);
    else {
      const f = (f2 - e.ra) / (e.rb - e.ra);
      ctx.lineTo(e.a[0] + (e.b[0] - e.a[0]) * f, e.a[1] + (e.b[1] - e.a[1]) * f);
    }
  }
  ctx.stroke();
  for (const c of gl.cracks) { // แสงเรือง
    if (!trace(c)) continue;
    ctx.strokeStyle = `rgba(150,200,255,${0.22 * alpha})`;
    ctx.lineWidth = c.w * 3.2;
    ctx.stroke();
  }
  for (const c of gl.cracks) { // เส้นคม
    if (!trace(c)) continue;
    ctx.strokeStyle = `rgba(255,255,255,${0.95 * alpha})`;
    ctx.lineWidth = c.w;
    ctx.stroke();
  }
  ctx.restore();
}

// ---------- วาดทั้งเฟรม ----------
function shakeAmp(t: number) {
  let a = 0;
  if (t >= T.slam) a += 20 * S * Math.exp(-(t - T.slam) * 7);
  if (t >= T.title) a += 11 * S * Math.exp(-(t - T.title) * 9);
  if (t >= T.exit) a += 14 * S * Math.exp(-(t - T.exit) * 8);
  return a;
}

function frame(sc: Scene, t: number) {
  drawStage(sc, t);
  const gl = sc.glass;
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  ctx.clearRect(0, 0, W, H);
  ctx.globalAlpha = 1;

  const exitFade = 1 - clamp((t - T.exit) / 0.45);

  // มืดลงทั้งจอ + vignette ตอนกระจกร้าว
  const vg = ctx.createRadialGradient(W / 2, H / 2, H * 0.15, W / 2, H / 2, Math.hypot(W, H) * 0.6);
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(5,2,15,.7)");
  ctx.globalAlpha = clamp(t / 0.35) * exitFade;
  ctx.fillStyle = vg; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 0.88 * clamp((t - T.slam) / 0.12) * exitFade;
  ctx.fillStyle = "#07040f"; ctx.fillRect(0, 0, W, H);
  ctx.globalAlpha = 1;

  // รอยร้าว (หายไปเมื่อเศษพุ่งเข้า)
  drawCracks(gl, t, 1 - clamp((t - T.slam) / 0.3));

  // เศษกระจก
  const amp = shakeAmp(t);
  const shx = (Math.random() - 0.5) * amp, shy = (Math.random() - 0.5) * amp;
  for (const s of gl.shards) {
    let ox = 0, oy = 0, rot = 0, scl = 1, al = 1;
    if (t < T.slam) continue;
    const u = clamp((t - T.slam) / 0.25);
    const e = easeOutCubic(u);
    ox = s.dirx * s.inDist * 0.16 * (1 - e);
    oy = s.diry * s.inDist * 0.16 * (1 - e);
    rot = s.inRot * 0.18 * (1 - e);
    scl = 1 + 0.07 * (1 - e);

    const es = t - T.exit - s.outDelay;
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
    ctx.strokeStyle = "rgba(235,242,255,.7)";
    ctx.lineWidth = 1.4 * S;
    ctx.stroke();
    ctx.restore();
  }

  // แฟลช
  ctx.globalAlpha = 1;
  let fl = 0;
  if (t < 0.14) fl = Math.max(fl, 0.5 * (1 - t / 0.14));
  const ls = t - T.slam;
  if (ls >= 0 && ls < 0.45) fl = Math.max(fl, 0.9 * Math.pow(1 - ls / 0.45, 2));
  const lt = t - T.title;
  if (lt >= 0 && lt < 0.25) fl = Math.max(fl, 0.4 * (1 - lt / 0.25));
  if (fl > 0) {
    ctx.fillStyle = `rgba(255,255,255,${fl})`;
    ctx.fillRect(0, 0, W, H);
  }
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
  };
}

async function run() {
  const payload = parsePayload();
  resize();

  const audio = payload.sound ? new BattleAudio() : null;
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
    rays: Array.from({ length: 64 }, () => ({ a: r() * Math.PI * 2, w: 0.004 + r() * 0.014, al: 0.03 + r() * 0.1 })),
  };

  if (soundOk) audio!.play(fighters.length);

  const start = performance.now();
  const loop = () => {
    const t = (performance.now() - start) / 1000;
    if (t >= T.end) return finish(audio);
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
    OBR.modal.close(MODAL_ID);
  } else {
    // โหมดทดสอบ: คลิกเพื่อเล่นซ้ำ
    document.body.addEventListener("click", () => run(), { once: true });
  }
}

window.addEventListener("resize", resize);
if (OBR.isAvailable) OBR.onReady(() => { run(); });
else run();
