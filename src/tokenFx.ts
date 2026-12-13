import OBR from "@owlbear-rodeo/sdk";
import { FX_JOB_KEY, FX_MODAL_ID, MODAL_ID, TokenFx, TokenSnap } from "./shared";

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
        position: { ...it.position }, scale: { ...it.scale }, rotation: it.rotation || 0, layer: it.layer || "CHARACTER",
      });
    }
  } catch {}
  return out;
}

async function isGM() {
  try { return (await OBR.player.getRole()) === "GM"; } catch { return false; }
}

// ซ่อน token ด้วยการย่อให้เล็กจนมองไม่เห็น (ใช้ visible=false แล้ว GM จะเห็นเป็นเงาจางๆ ซ้อนกับเอฟเฟกต์)
export async function hideTokens(ids: string[]) {
  try {
    if (ids.length === 0 || !(await OBR.scene.isReady())) return;
    await OBR.scene.items.updateItems(ids, (its: any[]) => { for (const it of its) it.scale = { x: 0.001, y: 0.001 }; });
  } catch {}
}

// คืนขนาดเดิมให้ token (ทำให้กลับมาปรากฏ)
export async function showTokens(list: { id: string; scale: { x: number; y: number } }[]) {
  try {
    if (list.length === 0 || !(await OBR.scene.isReady())) return;
    const map = new Map(list.map((l) => [l.id, l.scale]));
    await OBR.scene.items.updateItems([...map.keys()], (its: any[]) => {
      for (const it of its) { const sc = map.get(it.id); if (sc) it.scale = { ...sc }; }
    });
  } catch {}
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
