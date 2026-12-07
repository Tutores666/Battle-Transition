import OBR from "@owlbear-rodeo/sdk";
import { META_PLAYER, PlayerProfile } from "./shared";

// เก็บในเบราว์เซอร์ของผู้เล่นเอง (จำข้ามห้อง/ข้ามวัน) แล้วประกาศให้ GM เห็นผ่าน player metadata
export function loadProfile(): PlayerProfile {
  try {
    const p = JSON.parse(localStorage.getItem(META_PLAYER) || "");
    return { name: p.name || "", img: p.img || "" };
  } catch {
    return { name: "", img: "" };
  }
}

export function saveProfile(p: PlayerProfile) {
  try { localStorage.setItem(META_PLAYER, JSON.stringify(p)); } catch {}
}

export async function publishProfile(p: PlayerProfile) {
  await OBR.player.setMetadata({ [META_PLAYER]: p });
}
