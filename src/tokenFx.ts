import OBR from "@owlbear-rodeo/sdk";
import { FX_JOB_KEY, FX_MODAL_ID, MODAL_ID, ORIG_KEY, TokenFx, TokenSnap } from "./shared";

// ถ่ายข้อมูล token ไว้ใช้วาดเอฟเฟกต์ (GM อ่านได้แม้ token ถูกย่อ)
export async function snapshotTokens(ids: string[]): Promise<Map<string, TokenSnap>> {
  const out = new Map<string, TokenSnap>();
  try {
    const items: any[] = await OBR.scene.items.getItems(ids);
    for (const it of items) {
      if (!it.image) continue;
      out.set(it.id, {
        image: { width: it.image.width, height: it.image.height, mime: it.image.mime, url: it.image.url },
        grid: { dpi: it.grid?.dpi || it.image.width, offset: { ...(it.grid?.offset ?? { x: it.image.width / 2, y: it.image.height / 2 }) } },
        // ถ้า token ถูกย่อซ่อนอยู่ ใช้ขนาดเดิมที่เก็บไว้ในตัว token
        position: { ...it.position }, scale: { ...(it.metadata?.[ORIG_KEY] ?? it.scale) }, rotation: it.rotation || 0, layer: it.layer || "CHARACTER",
      });
    }
  } catch {}
  return out;
}

async function isGM() {
  try { return (await OBR.player.getRole()) === "GM"; } catch { return false; }
}

// ซ่อน token ด้วยการย่อให้เล็กจนมองไม่เห็น และจดขนาดเดิมไว้ในตัว token เอง (กันขนาดหายถ้าสั่งซ้ำ/ค้าง)
export async function hideTokens(ids: string[]) {
  try {
    if (ids.length === 0 || !(await OBR.scene.isReady())) return;
    await OBR.scene.items.updateItems(ids, (its: any[]) => {
      for (const it of its) {
        if (it.metadata[ORIG_KEY] === undefined && it.scale.x >= 0.01) it.metadata[ORIG_KEY] = { x: it.scale.x, y: it.scale.y };
        it.scale = { x: 0.001, y: 0.001 };
      }
    });
  } catch {}
}

// คืนขนาดเดิมให้ token (ทำให้กลับมาปรากฏ) ใช้ขนาดที่จดไว้ในตัว token ก่อน
export async function showTokens(list: { id: string; scale: { x: number; y: number } }[]) {
  try {
    if (list.length === 0 || !(await OBR.scene.isReady())) return;
    const map = new Map(list.map((l) => [l.id, l.scale]));
    await OBR.scene.items.updateItems([...map.keys()], (its: any[]) => {
      for (const it of its) {
        const o = it.metadata[ORIG_KEY] ?? map.get(it.id);
        if (o && o.x >= 0.01) it.scale = { x: o.x, y: o.y };
        delete it.metadata[ORIG_KEY];
      }
    });
  } catch {}
}

// กู้คืน token ทุกตัวที่ยังถูกย่อซ่อนค้างอยู่ (ปุ่ม "หยุด/กู้คืน")
export async function restoreAllHidden() {
  try {
    if (!(await OBR.scene.isReady())) return 0;
    const hidden: any[] = await OBR.scene.items.getItems((it: any) => it.metadata && it.metadata[ORIG_KEY] !== undefined);
    await showTokens(hidden.map((h) => ({ id: h.id, scale: h.metadata[ORIG_KEY] })));
    return hidden.length;
  } catch { return 0; }
}

const pendingShow = new Map<string, { x: number; y: number }>();

// เรียกตอนทรานซิชันเริ่ม: ซ่อน token ที่จะปรากฏตัว (เฉพาะ GM) ให้ไปโผล่หลังกระจกแตก
export async function prepareEntrances(list?: TokenFx[]) {
  try {
    const ents = (list || []).filter((f) => f.entrance && f.entrance !== "none" && f.snap);
    if (ents.length === 0 || !(await isGM())) return;
    ents.forEach((f) => pendingShow.set(f.tokenId, { ...f.snap!.scale }));
    await hideTokens(ents.map((f) => f.tokenId));
    // กันค้าง: ถ้าเอฟเฟกต์ไม่ถูกเล่นภายใน 25 วินาที ให้ token กลับมาเห็นเอง
    window.setTimeout(() => {
      const left = [...pendingShow.entries()].map(([id, scale]) => ({ id, scale }));
      pendingShow.clear();
      showTokens(left);
    }, 25000);
  } catch {}
}

export function markRevealed(ids: string[]) { ids.forEach((i) => pendingShow.delete(i)); }

// เล่นเอฟเฟกต์ token: เปิดหน้าโปร่งใสเต็มจอที่วาดด้วย canvas (ลื่น 60 เฟรม ไม่ต้องคุยกับ Owlbear ทีละเฟรม)
export async function runTokenFx(list: TokenFx[]) {
  try {
    const todo = (list || []).filter((f) => (f.effect && f.effect !== "none") || (f.entrance && f.entrance !== "none"));
    if (todo.length === 0) return;
    try { localStorage.setItem(FX_JOB_KEY, JSON.stringify(todo)); } catch {}
    await OBR.modal.close(MODAL_ID).catch(() => {});
    await OBR.modal.close(FX_MODAL_ID).catch(() => {});
    await OBR.modal.open({
      id: FX_MODAL_ID,
      url: "/token-fx.html",
      fullScreen: true,
      hidePaper: true,
      disablePointerEvents: true,
    } as any);
  } catch {}
}
