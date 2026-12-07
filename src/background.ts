import OBR from "@owlbear-rodeo/sdk";
import { CH_FX, CH_PLAY, PlayPayload, TokenFx } from "./shared";
import { prepareEntrances, runTokenFx } from "./tokenFx";
import { openOverlay } from "./overlayControl";
import { loadProfile, publishProfile } from "./playerProfile";

// รันอยู่เบื้องหลังในเครื่องของทุกคน คอยรับคำสั่งจาก GM
OBR.onReady(async () => {
  OBR.broadcast.onMessage(CH_PLAY, (event: any) => {
    const pl = event.data as PlayPayload;
    prepareEntrances(pl.tokenFx);
    openOverlay(pl);
  });

  // เอฟเฟกต์บน token หลังทรานซิชันจบ
  OBR.broadcast.onMessage(CH_FX, (event: any) => {
    runTokenFx(event.data as TokenFx[]);
  });

  // ประกาศรูป/ชื่อตัวละครของผู้เล่นให้ GM เห็น ทุกครั้งที่เข้าห้อง
  const p = loadProfile();
  if (!p.name) p.name = await OBR.player.getName();
  publishProfile(p).catch(() => {});
});
