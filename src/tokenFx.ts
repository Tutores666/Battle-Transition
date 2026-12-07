import OBR, { buildShape } from "@owlbear-rodeo/sdk";
import { EntranceType, TokenFx } from "./shared";

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
const easeOutBack = (x: number) => {
  const c1 = 1.70158, c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
};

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
//  การปรากฏตัวของ token จริงบนแมพ (GM เป็นคนขยับ ทุกคนเห็นผ่านการซิงก์)
// ---------------------------------------------------------------
interface Orig { position: { x: number; y: number }; scale: { x: number; y: number }; rotation: number; }
const hidden = new Map<string, Orig>();
const ENT_DUR: Record<string, number> = { pop: 0.6, drop: 0.95, dash: 0.55, spin: 0.8 };

function pose(kind: EntranceType, u: number, o: Orig, size: number, idx: number) {
  const out = { x: o.position.x, y: o.position.y, sx: o.scale.x, sy: o.scale.y, rot: o.rotation };
  if (kind === "pop") {
    const s = Math.max(0.001, easeOutBack(u));
    out.sx *= s; out.sy *= s;
  } else if (kind === "drop") {
    const H = size * 4;
    if (u < 0.6) out.y = o.position.y - (1 - Math.pow(u / 0.6, 2)) * H;
    else if (u < 0.8) out.y = o.position.y - Math.sin((Math.PI * (u - 0.6)) / 0.2) * size * 0.12;
  } else if (kind === "dash") {
    const from = idx % 2 === 0 ? -1 : 1;
    out.x = o.position.x + from * size * 5 * (1 - easeOut(u));
  } else if (kind === "spin") {
    const s = Math.max(0.001, easeOut(u));
    out.sx *= s; out.sy *= s;
    out.rot = o.rotation - (1 - easeOut(u)) * 540;
  }
  return out;
}

async function isGM() {
  try { return (await OBR.player.getRole()) === "GM"; } catch { return false; }
}

// เรียกตอนทรานซิชันเริ่ม: ซ่อน token ที่จะมีการปรากฏตัวไว้ก่อน (เฉพาะ GM) เพื่อให้ไปโผล่หลังกระจกแตก
export async function prepareEntrances(list?: TokenFx[]) {
  try {
    const ents = (list || []).filter((f) => f.entrance && f.entrance !== "none");
    if (ents.length === 0 || !(await isGM()) || !(await OBR.scene.isReady())) return;
    const ids = ents.map((f) => f.tokenId);
    const items: any[] = await OBR.scene.items.getItems(ids);
    for (const it of items) {
      if (!hidden.has(it.id)) hidden.set(it.id, { position: { ...it.position }, scale: { ...it.scale }, rotation: it.rotation || 0 });
    }
    await OBR.scene.items.updateItems(ids, (its: any[]) => { for (const it of its) it.visible = false; });
    // กันค้าง: ถ้าเอฟเฟกต์ไม่ถูกเล่นภายใน 20 วินาที ให้คืนค่าเดิม
    window.setTimeout(() => restoreHidden(), 20000);
  } catch {}
}

async function restoreHidden() {
  try {
    if (hidden.size === 0) return;
    const ids = [...hidden.keys()];
    const snap = new Map(hidden);
    hidden.clear();
    await OBR.scene.items.updateItems(ids, (its: any[]) => {
      for (const it of its) {
        const o = snap.get(it.id);
        it.visible = true;
        if (o) { it.position = o.position; it.scale = o.scale; it.rotation = o.rotation; }
      }
    });
  } catch {}
}

// ---------------------------------------------------------------
interface FxJob {
  type: "fx";
  fx: TokenFx;
  parts: PartDef[];
  ids: string[];
  start: number; dur: number;
  created: boolean; done: boolean;
}
interface EntJob {
  type: "ent";
  tokenId: string; kind: EntranceType; orig: Orig; size: number; idx: number;
  start: number; dur: number;
  started: boolean; done: boolean;
}

export async function runTokenFx(list: TokenFx[]) {
  try {
    const todo = (list || []).filter((f) => (f.effect && f.effect !== "none") || (f.entrance && f.entrance !== "none"));
    if (todo.length === 0) return;
    if (!(await OBR.scene.isReady())) return;
    const gm = await isGM();
    const items: any[] = await OBR.scene.items.getItems(todo.map((f) => f.tokenId));
    const dpi: number = await OBR.scene.grid.getDpi();
    const t0 = performance.now();
    const jobs: (FxJob | EntJob)[] = [];

    const addFx = (fx: TokenFx, c: { x: number; y: number }, size: number, delayMs: number) => {
      const parts = partsFor(fx, c, size);
      if (parts.length === 0) return;
      jobs.push({ type: "fx", fx, parts, ids: [], start: t0 + delayMs, dur: Math.max(300, (fx.duration || 1.2) * 1000), created: false, done: false });
    };

    todo.forEach((fx, idx) => {
      const item = items.find((i) => i.id === fx.tokenId);
      if (!item) return;
      const img = item.image, g = item.grid;
      const gridDpi = g?.dpi || img?.width || dpi;
      const scale = item.scale?.x ?? 1;
      const k = (dpi / gridDpi) * scale;
      const size = (img?.width ?? gridDpi) * k;
      const off = g?.offset ?? { x: (img?.width || 0) / 2, y: (img?.height || 0) / 2 };
      const orig: Orig = hidden.get(item.id) || { position: { ...item.position }, scale: { ...item.scale }, rotation: item.rotation || 0 };
      const k0 = (dpi / gridDpi) * orig.scale.x;
      const c = {
        x: orig.position.x + ((img?.width || 0) / 2 - off.x) * k0,
        y: orig.position.y + ((img?.height || 0) / 2 - off.y) * k0,
      };
      const delay = Math.max(0, fx.delay || 0) * 1000;

      // 1) การปรากฏตัวของ token (เฉพาะ GM)
      if (fx.entrance && fx.entrance !== "none") {
        const dur = (ENT_DUR[fx.entrance] || 0.7) * 1000;
        if (gm) jobs.push({ type: "ent", tokenId: fx.tokenId, kind: fx.entrance, orig, size, idx, start: t0 + delay, dur, started: false, done: false });
        if (fx.entrance === "drop") addFx({ ...fx, effect: "dust", duration: 0.8 }, c, size, delay + dur * 0.6);
        if (fx.entrance === "dash") addFx({ ...fx, effect: "streak", duration: 0.5, dir: idx % 2 === 0 ? -1 : 1 }, c, size, delay);
      }
      // 2) เอฟเฟกต์รอบ token เริ่มพร้อมกัน
      if (fx.effect && fx.effect !== "none") addFx(fx, c, size, delay);
    });
    if (jobs.length === 0) return;

    let busy = false;
    const timer = window.setInterval(async () => {
      if (busy) return;
      busy = true;
      try {
        const now = performance.now();
        const poses = new Map<string, ReturnType<typeof pose> & { final?: boolean }>();

        for (const job of jobs) {
          if (job.done) continue;
          const u = (now - job.start) / job.dur;
          if (u < 0) continue;

          if (job.type === "ent") {
            if (u >= 1) {
              poses.set(job.tokenId, { ...pose(job.kind, 1, job.orig, job.size, job.idx), final: true });
              job.done = true;
              hidden.delete(job.tokenId);
            } else {
              poses.set(job.tokenId, pose(job.kind, u, job.orig, job.size, job.idx));
            }
            job.started = true;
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
            await OBR.scene.local.addItems(shapes);
            job.created = true;
          }
          if (u >= 1) {
            await OBR.scene.local.deleteItems(job.ids);
            job.done = true;
            continue;
          }
          const ups = job.parts.map((p) => p.update(u));
          await OBR.scene.local.updateItems(job.ids, (its: any[]) => {
            for (const it of its) {
              const idx = job.ids.indexOf(it.id);
              if (idx < 0) continue;
              const up = ups[idx], kind = job.parts[idx].kind;
              const w = Math.max(1, up.w), h = Math.max(1, up.h);
              it.width = w; it.height = h;
              if (kind === "circle") {
                it.position = { x: up.x, y: up.y };
              } else {
                // หมุนรอบจุดกึ่งกลาง: คำนวณมุมซ้ายบนใหม่
                const th = ((up.rot || 0) * Math.PI) / 180;
                it.position = {
                  x: up.x - ((w / 2) * Math.cos(th) - (h / 2) * Math.sin(th)),
                  y: up.y - ((w / 2) * Math.sin(th) + (h / 2) * Math.cos(th)),
                };
              }
              it.rotation = up.rot || 0;
              it.style.fillOpacity = clamp(up.fo);
              it.style.strokeOpacity = clamp(up.so);
              it.style.strokeWidth = up.sw;
            }
          });
        }

        // ขยับ token จริงทั้งชุดในครั้งเดียว
        if (poses.size > 0) {
          await OBR.scene.items.updateItems([...poses.keys()], (its: any[]) => {
            for (const it of its) {
              const p = poses.get(it.id);
              if (!p) continue;
              it.visible = true;
              it.position = { x: p.x, y: p.y };
              it.scale = { x: p.sx, y: p.sy };
              it.rotation = p.rot;
            }
          });
        }
        if (jobs.every((j) => j.done)) window.clearInterval(timer);
      } catch {
        // ข้ามเฟรมที่พัง ไม่ให้กระทบส่วนอื่น
      } finally {
        busy = false;
      }
    }, 33);

    // กันค้าง: ถ้ายังมี token ที่ซ่อนอยู่หลังเอฟเฟกต์ควรจบแล้ว ให้คืนค่า
    window.setTimeout(() => restoreHidden(), 12000 + Math.max(...todo.map((f) => (f.delay || 0) * 1000)));
  } catch {}
}
