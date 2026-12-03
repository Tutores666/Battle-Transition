import OBR from "@owlbear-rodeo/sdk";
import { MODAL_ID, PlayPayload } from "./shared";

let busy = false;

export async function openOverlay(p: PlayPayload) {
  if (busy) return;
  busy = true;
  try {
    await OBR.modal.close(MODAL_ID).catch(() => {});
    await OBR.modal.open({
      id: MODAL_ID,
      url: `${new URL("overlay.html", location.href).href}?d=${encodeURIComponent(JSON.stringify(p))}`,
      fullScreen: true,
      hidePaper: true,
    } as any);
  } finally {
    // ปล่อยล็อกหลังเอฟเฟกต์จบ (เผื่อปิดไม่สำเร็จ)
    setTimeout(() => (busy = false), 6500);
  }
}
