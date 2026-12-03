import OBR from "@owlbear-rodeo/sdk";
import { CH_PLAY, PlayPayload } from "./shared";
import { openOverlay } from "./overlayControl";

// รันอยู่เบื้องหลังในเครื่องของทุกคน คอยรับคำสั่งจาก GM
OBR.onReady(() => {
  OBR.broadcast.onMessage(CH_PLAY, (event: any) => {
    openOverlay(event.data as PlayPayload);
  });
});
