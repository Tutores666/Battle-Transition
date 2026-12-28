import OBR from "@owlbear-rodeo/sdk";
import { BUSY_KEY, CH_FX, CH_FXC, CH_PLAY, CH_STOP, FX_MODAL_ID, MODAL_ID, PlayPayload, STYLE_END, TokenFx } from "./shared";
import { prepareEntrances, restoreAllHidden, runTokenFx } from "./tokenFx";
import { openOverlay } from "./overlayControl";
import { loadProfile, publishProfile } from "./playerProfile";
import { ENT_DUR } from "./entrance";

// ล็อกกันเล่นซ้อน: ถ้ากำลังเล่นอนิเมชันอยู่ จะไม่รับคำสั่งเล่นใหม่ (กันค้าง/token หาย)
const busyNow = () => { try { return Date.now() < Number(localStorage.getItem(BUSY_KEY) || 0); } catch { return false; } };
const setBusy = (ms: number) => { try { localStorage.setItem(BUSY_KEY, String(Date.now() + ms)); } catch {} };
const clearBusy = () => { try { localStorage.removeItem(BUSY_KEY); } catch {} };

// ประมาณเวลาที่เอฟเฟกต์ token ทั้งชุดจะเล่น (มิลลิวินาที)
function estFxMs(list?: TokenFx[]) {
  let ms = 0;
  for (const f of list || []) {
    const ent = (ENT_DUR[f.entrance || ""] || 0) * 1000;
    const eff = ((f.duration || 1.2) * 1000) + 300;
    ms = Math.max(ms, (f.delay || 0) * 1000 + Math.max(ent + 400, eff));
  }
  return ms ? ms + 900 : 0;
}

// รันอยู่เบื้องหลังในเครื่องของทุกคน คอยรับคำสั่งจาก GM
OBR.onReady(async () => {
  OBR.broadcast.onMessage(CH_PLAY, (event: any) => {
    if (busyNow()) return;
    const pl = event.data as PlayPayload;
    const speed = Math.min(1.6, Math.max(0.6, pl.speed || 1));
    setBusy((STYLE_END[pl.style || "crack"] || 5.6) / speed * 1000 + 1800);
    prepareEntrances(pl.tokenFx);
    openOverlay(pl);
  });

  // เอฟเฟกต์บน token ที่ GM สั่งเล่นเอง
  OBR.broadcast.onMessage(CH_FX, (event: any) => {
    if (busyNow()) return;
    const list = event.data as TokenFx[];
    setBusy(estFxMs(list) + 600);
    runTokenFx(list);
  });

  // เอฟเฟกต์ที่ต่อจากทรานซิชันจบ (ผ่านล็อกได้ แล้วขยายเวลาล็อกให้ครอบเอฟเฟกต์)
  OBR.broadcast.onMessage(CH_FXC, (event: any) => {
    const list = event.data as TokenFx[];
    setBusy(estFxMs(list) + 800);
    runTokenFx(list);
  });

  // ปุ่มหยุดฉุกเฉิน: ปิดหน้าอนิเมชันที่ค้าง ปลดล็อก และ GM กู้ token ที่ถูกซ่อนค้าง
  OBR.broadcast.onMessage(CH_STOP, async () => {
    clearBusy();
    await OBR.modal.close(MODAL_ID).catch(() => {});
    await OBR.modal.close(FX_MODAL_ID).catch(() => {});
    try { if ((await OBR.player.getRole()) === "GM") await restoreAllHidden(); } catch {}
  });

  // ประกาศรูป/ชื่อตัวละครของผู้เล่นให้ GM เห็น ทุกครั้งที่เข้าห้อง
  const p = loadProfile();
  if (!p.name) p.name = await OBR.player.getName();
  publishProfile(p).catch(() => {});
});
