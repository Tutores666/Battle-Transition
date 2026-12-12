import OBR from "@owlbear-rodeo/sdk";
import { AUDIO_FLAG, AUDIO_ID, CH_START, T } from "./shared";
import { BattleAudio } from "./audio";

// หน้าเล็กๆ ที่เปิดค้างไว้ ผู้เล่นแตะครั้งเดียว เบราว์เซอร์จึงยอมให้เล่นเสียงได้
// (เอฟเฟกต์เต็มจอเป็นหน้าใหม่ทุกครั้ง เบราว์เซอร์เลยมักบล็อกเสียงของมัน)
const b = document.getElementById("b") as HTMLButtonElement;
const x = document.getElementById("x") as HTMLButtonElement;
let unlocked = false;

OBR.onReady(() => {
  b.onclick = async () => {
    const a = new BattleAudio();
    const ok = await a.unlock();
    if (!ok) { b.textContent = "⚠ เบราว์เซอร์บล็อกเสียง"; return; }
    a.close(500);
    unlocked = true;
    b.textContent = "🔊 เสียงเปิดอยู่";
    b.classList.add("on");
    const beat = () => { try { localStorage.setItem(AUDIO_FLAG, String(Date.now())); } catch {} };
    beat();
    window.setInterval(beat, 1000);
  };
  x.onclick = () => {
    try { localStorage.removeItem(AUDIO_FLAG); } catch {}
    OBR.popover.close(AUDIO_ID);
  };

  // หน้าเอฟเฟกต์ส่งสัญญาณมาตอนเริ่มเล่นจริง เสียงจะได้ตรงกับภาพ
  OBR.broadcast.onMessage(CH_START, async (event: any) => {
    if (!unlocked) return;
    const d = event.data as { n: number; sound: boolean; shatterUrl: string; exit?: number; kind?: "shatter" | "slash" | "chime"; introUrl?: string; volume?: number; endSec?: number };
    const exit = d.exit ?? T.exit;
    if (!d.sound) return;
    const vol = Math.min(1, Math.max(0, d.volume ?? 0.85));
    // เพลง/เสียงตอนเริ่ม ค่อยๆ เบาลงช่วงท้าย
    if (d.introUrl) {
      const intro = new Audio(d.introUrl);
      intro.volume = vol;
      intro.play().catch(() => {});
      const endAt = performance.now() + (d.endSec ?? 5.5) * 1000;
      const fade = window.setInterval(() => {
        const left = (endAt - performance.now()) / 1000;
        if (left <= 0) { window.clearInterval(fade); intro.pause(); return; }
        intro.volume = vol * Math.min(1, left / 0.8);
      }, 50);
    }
    const a = new BattleAudio(vol);
    if (!(await a.unlock())) return;
    const custom = !!d.shatterUrl;
    a.play(d.n, custom, exit, d.kind || "shatter");
    if (custom) {
      const el = new Audio(d.shatterUrl);
      el.preload = "auto";
      el.volume = vol;
      window.setTimeout(() => el.play().catch(() => {}), exit * 1000);
    }
    a.close(9000);
  });
});
