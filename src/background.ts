import OBR from "@owlbear-rodeo/sdk";
import { CH_PLAY, PlayPayload } from "./shared";
import { openOverlay } from "./overlayControl";
import { loadProfile, publishProfile } from "./playerProfile";

// รันอยู่เบื้องหลังในเครื่องของทุกคน คอยรับคำสั่งจาก GM
OBR.onReady(async () => {
  OBR.broadcast.onMessage(CH_PLAY, (event: any) => {
    openOverlay(event.data as PlayPayload);
  });

  // ประกาศรูป/ชื่อตัวละครของผู้เล่นให้ GM เห็น ทุกครั้งที่เข้าห้อง
  const p = loadProfile();
  if (!p.name) p.name = await OBR.player.getName();
  publishProfile(p).catch(() => {});
});
