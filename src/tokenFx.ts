import OBR, { buildImage, buildShape } from "@owlbear-rodeo/sdk";
import { EntranceType, TokenFx, TokenSnap } from "./shared";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
const easeIn = (x: number) => x * x * x;
const easeOutBack = (x: number, c1 = 1.70158) => {
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

// ---------------------------------------------------------------
//  เอฟเฟกต์รอบ token (ภาพชั่วคราวในเครื่องของแต่ละคน ไม่แตะข้อมูลแมพ)
// ---------------------------------------------------------------
interface Upd { x: number; y: number; w: number; h: number; fo: number; so: number; sw: number; rot?: number; }
interface PartDef { kind: "circle" | "rect"; update: (u: number) => Upd; color?: string; dash?: number[]; }

function partsFor(fx: TokenFx, c: { x: number; y: number }, size: number): PartDef[] {
  const m = fx.size || 1;
  const px = size / 140; // หน่วยความหนาเส้นตามขนาด token
  const parts: PartDef[] = [];
  const none = (x = c.x, y = c.y): Upd => ({ x, y, w: 0, h: 0, fo: 0, so: 0, sw: 0 });
  const circle = (x: number, y: number, d: number, fo: number, so = 0, sw = 0, rot = 0): Upd => ({ x, y, w: d, h: d, fo, so, sw, rot });
  // สี่เหลี่ยมหมุนรอบจุดกึ่งกลาง (cx, cy)
  const bar = (cx: number, cy: number, len: number, th: number, deg: number, fo: number): Upd => ({ x: cx, y: cy, w: len, h: th, fo, so: 0, sw: 0, rot: deg });

  switch (fx.effect) {
    case "shockwave":
      for (let i = 0; i < 2; i++) {
        parts.push({ kind: "circle", update: (u) => {
          const p = clamp((u - i * 0.18) / 0.82);
          if (p <= 0) return none();
          return circle(c.x, c.y, size * (0.6 + 2.6 * easeOut(p)) * m, 0, (1 - p) * 0.9, (2 + 8 * (1 - p)) * px);
        } });
      }
      break;
    case "flash":
      parts.push({ kind: "circle", update: (u) => circle(c.x, c.y, size * (1 + 1.6 * u) * m, 0.85 * Math.pow(1 - u, 2)) });
      break;
    case "aura":
      for (let k = 0; k < 3; k++) {
        parts.push({ kind: "circle", update: (u) =>
          circle(c.x, c.y, size * (1.4 + 0.28 * k + 0.1 * Math.sin(u * 16 + k)) * m, 0.17 * Math.sin(Math.PI * u)) });
      }
      break;
    case "burst": {
      const N = 12;
      for (let k = 0; k < N; k++) {
        const a = (k / N) * Math.PI * 2 + k * 0.3;
        parts.push({ kind: "circle", update: (u) => {
          const dist = size * (0.35 + 1.5 * easeOut(u)) * m;
          return circle(c.x + Math.cos(a) * dist, c.y + Math.sin(a) * dist, size * 0.16 * m * (1 - 0.5 * u), (1 - u) * 0.95);
        } });
      }
      break;
    }
    case "beam": {
      const H = size * 9;
      parts.push({ kind: "rect", update: (u) => ({
        x: c.x, y: c.y + size * 0.35 - H / 2, w: size * 0.9 * m * (1 - 0.4 * u), h: H,
        fo: 0.75 * Math.pow(1 - u, 1.5) * Math.min(1, u * 8), so: 0, sw: 0,
      }) });
      parts.push({ kind: "circle", update: (u) => (u < 0.05 ? none() : circle(c.x, c.y, size * (0.9 + 1.2 * u) * m, 0.8 * Math.pow(1 - u, 2))) });
      break;
    }
    case "magic": { // วงเวทมนตร์หมุนรอบ token แบบการอัญเชิญใน JRPG
      const env = (u: number) => (u < 0.2 ? easeOut(u / 0.2) : u > 0.8 ? 1 - (u - 0.8) / 0.2 : 1);
      const grow = (u: number) => 0.4 + 0.6 * easeOut(Math.min(1, u / 0.35));
      parts.push({ kind: "circle", update: (u) => circle(c.x, c.y, size * 2.3 * m * grow(u), 0.2 * env(u)) });
      parts.push({ kind: "circle", update: (u) => circle(c.x, c.y, size * 2.4 * m * grow(u), 0, 0.9 * env(u), 3 * px) });
      parts.push({ kind: "circle", dash: [size * 0.12, size * 0.08], update: (u) =>
        circle(c.x, c.y, size * 1.9 * m * grow(u), 0, 0.85 * env(u), 2.5 * px, u * 160) });
      parts.push({ kind: "circle", dash: [size * 0.05, size * 0.05], update: (u) =>
        circle(c.x, c.y, size * 1.3 * m * grow(u), 0, 0.85 * env(u), 2 * px, -u * 220) });
      for (let k = 0; k < 8; k++) {
        parts.push({ kind: "rect", update: (u) => {
          const a = (k / 8) * Math.PI * 2 + (u * 160 * Math.PI) / 180;
          const r = size * 1.2 * m * grow(u);
          return bar(c.x + Math.cos(a) * r, c.y + Math.sin(a) * r, size * 0.2 * m, size * 0.05 * m, (a * 180) / Math.PI, 0.85 * env(u));
        } });
      }
      break;
    }
    case "slash": { // รอยฟันเฉียงตัดผ่าน token
      const angles = [-38, 32, -88];
      angles.forEach((deg, i) => {
        parts.push({ kind: "rect", update: (u) => {
          const p = clamp((u - i * 0.14) / 0.4);
          if (p <= 0 || p >= 1) return none();
          return bar(c.x, c.y, size * 3.4 * m * easeOut(p), size * 0.07 * m * (1 - 0.7 * p) + 2, deg, Math.pow(1 - p, 0.8));
        } });
      });
      break;
    }
    case "rays": { // รัศมีแสงพุ่งออกจาก token แบบท่าไม้ตาย
      const N = 14;
      for (let k = 0; k < N; k++) {
        parts.push({ kind: "rect", update: (u) => {
          const a = (k / N) * Math.PI * 2 + u * 0.6;
          const r0 = size * 0.7 * m, len = size * (0.6 + 1.8 * easeOut(u)) * m;
          const rc = r0 + len / 2;
          return bar(c.x + Math.cos(a) * rc, c.y + Math.sin(a) * rc, len, size * 0.05 * (1 - 0.5 * u), (a * 180) / Math.PI,
            0.8 * Math.pow(1 - u, 1.2) * Math.min(1, u * 6));
        } });
      }
      break;
    }
    case "heal": { // ประกายลอยขึ้น
      const N = 14;
      for (let k = 0; k < N; k++) {
        parts.push({ kind: "circle", update: (u) => circle(
          c.x + (k / N - 0.5) * size * 1.4 * m + Math.sin(u * 6 + k) * size * 0.06,
          c.y + size * 0.5 * m - u * size * (1.4 + (k % 3) * 0.3) * m,
          size * (0.08 + 0.04 * (k % 3)) * m,
          Math.sin(Math.PI * u) * 0.9) });
      }
      break;
    }
    case "dust": { // ฝุ่นตอนตกถึงพื้น (ใช้ภายใน)
      for (let k = 0; k < 8; k++) {
        const side = k < 4 ? -1 : 1;
        parts.push({ kind: "circle", color: "#cdbb9d", update: (u) => circle(
          c.x + side * size * (0.3 + 0.9 * easeOut(u)) * (0.6 + 0.15 * (k % 4)),
          c.y + size * 0.45 - Math.sin(Math.PI * u) * size * 0.15,
          size * (0.2 + 0.3 * u), 0.6 * (1 - u)) });
      }
      break;
    }
    case "streak": { // เส้นความเร็วตอนพุ่งเข้ามา (ใช้ภายใน)
      const dir = fx.dir || 1;
      for (let k = 0; k < 5; k++) {
        parts.push({ kind: "rect", update: (u) => bar(
          c.x - dir * (size * 0.9 + size * 0.4 * k), c.y + (k - 2) * size * 0.18,
          size * (1.6 - 0.2 * k), size * 0.05, 0, 0.7 * (1 - u)) });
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

interface Pose { cx: number; cy: number; sx: number; sy: number; rot: number; } // sx, sy = ตัวคูณจากขนาดเดิม

const ENT_DUR: Record<string, number> = { pop: 0.7, drop: 1.1, slide: 0.75, spin: 0.9, rise: 1.1, warp: 0.9 };

function poseFor(kind: EntranceType, u: number, g: Geom, idx: number, rot0: number): Pose {
  const P: Pose = { cx: g.c.x, cy: g.c.y, sx: 1, sy: 1, rot: rot0 };
  const size = g.size;
  switch (kind) {
    case "pop": { // เด้งขยายแบบยางยืด
      const s = Math.max(0.001, easeOutBack(clamp(u / 0.85), 2.4));
      P.sx = P.sy = s;
      P.rot = rot0 + Math.sin(u * 16) * (1 - u) * 9;
      break;
    }
    case "drop": { // ตกลงมา ยืดตัวตอนตก ยุบตอนกระแทก เด้งสองครั้ง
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
        // เอียงฐานให้ชิดพื้นขณะยุบ
        P.cy += (g.h * (1 - P.sy)) / 2;
      }
      break;
    }
    case "slide": { // พุ่งเข้ามาจากข้าง เบรกแล้วไถลเกินนิดหน่อย
      const from = idx % 2 === 0 ? -1 : 1;
      const e = easeOutBack(clamp(u / 0.9), 1.1);
      P.cx = g.c.x + from * size * 6 * (1 - e);
      P.rot = rot0 - from * 14 * Math.pow(1 - u, 2);
      P.sx = 1 + 0.3 * Math.pow(1 - u, 3);
      P.sy = 1 - 0.1 * Math.pow(1 - u, 3);
      break;
    }
    case "spin": { // หมุนสองรอบพร้อมกระโดดเป็นวงโค้ง
      const e = easeOut(u);
      P.rot = rot0 - 720 * (1 - e);
      P.cy = g.c.y - Math.sin(Math.PI * u) * size * 0.55;
      const s = Math.max(0.001, easeOutBack(clamp(u / 0.8), 1.3));
      P.sx = P.sy = s;
      break;
    }
    case "rise": { // ผุดขึ้นจากพื้น ฐานล่างตรึงไว้
      const e = clamp(u / 0.85);
      P.sy = Math.max(0.01, easeOutBack(e, 1.6));
      P.sx = 0.55 + 0.45 * easeOut(e);
      P.cy = g.c.y + (g.h * (1 - P.sy)) / 2;
      break;
    }
    case "warp": { // แฟลชแล้ววาร์ปเข้ามา ยืดแนวตั้งแล้วหดกลับ
      if (u < 0.3) { P.sx = P.sy = 0.001; break; }
      const e = easeOut((u - 0.3) / 0.7);
      P.sx = 0.15 + 0.85 * e; P.sy = 1.9 - 0.9 * e;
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
  start: number; dur: number; imgId: string; created: boolean; hid: boolean; revealed: boolean; endAt: number; done: boolean;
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
        jobs.push({ type: "ent", fx, snap, geom: g, kind: fx.entrance, idx, start: t0 + delay, dur, imgId: "", created: false, hid: false, revealed: false, endAt: 0, done: false });
        // เอฟเฟกต์ประกอบการปรากฏตัวแต่ละแบบ
        switch (fx.entrance) {
          case "pop": addFx({ ...base, effect: "shockwave", duration: 0.7, size: 0.8 }, g, delay + dur * 0.15); break;
          case "drop":
            addFx({ ...base, effect: "dust", duration: 0.8 }, g, delay + dur * 0.5);
            addFx({ ...base, effect: "shockwave", duration: 0.7, size: 0.9 }, g, delay + dur * 0.5);
            break;
          case "slide": addFx({ ...base, effect: "streak", duration: 0.5, dir: idx % 2 === 0 ? -1 : 1 }, g, delay); break;
          case "rise": addFx({ ...base, effect: "magic", duration: 1.5, size: 1.0 }, g, delay); break;
          case "warp":
            addFx({ ...base, effect: "flash", duration: 0.5, size: 1.5 }, g, delay + dur * 0.28);
            addFx({ ...base, effect: "shockwave", duration: 0.7, size: 1.0 }, g, delay + dur * 0.3);
            break;
          case "spin": addFx({ ...base, effect: "aura", duration: 0.9, size: 1.0 }, g, delay); break;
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
