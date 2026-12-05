import { T } from "./shared";

// เสียงทั้งหมดสังเคราะห์ด้วย Web Audio ไม่ต้องมีไฟล์เสียง
export class BattleAudio {
  private ctx: AudioContext;
  private master: GainNode;
  private noise: AudioBuffer;
  private reverb?: ConvolverNode;
  enabled = false;

  constructor() {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    this.ctx = new AC();
    this.master = this.ctx.createGain();
    this.master.gain.value = 0.85;
    const comp = this.ctx.createDynamicsCompressor();
    this.master.connect(comp).connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2;
    this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  // คืนค่า true ถ้าเบราว์เซอร์ยอมให้เล่นเสียง
  async unlock(): Promise<boolean> {
    try {
      await Promise.race([this.ctx.resume(), new Promise((r) => setTimeout(r, 200))]);
    } catch {}
    this.enabled = this.ctx.state === "running";
    return this.enabled;
  }

  private getReverb() {
    if (!this.reverb) {
      const sr = this.ctx.sampleRate, len = Math.floor(sr * 1.5);
      const buf = this.ctx.createBuffer(2, len, sr);
      for (let c = 0; c < 2; c++) {
        const d = buf.getChannelData(c);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.4);
      }
      const conv = this.ctx.createConvolver();
      conv.buffer = buf;
      const wet = this.ctx.createGain();
      wet.gain.value = 0.32;
      conv.connect(wet).connect(this.master);
      this.reverb = conv;
    }
    return this.reverb;
  }

  private out(node: AudioNode, wet = false) {
    node.connect(this.master);
    if (wet) node.connect(this.getReverb());
  }

  private env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private burst(t: number, dur: number, type: BiquadFilterType, f0: number, f1: number, peak: number, attack = 0.005, q = 1, wet = false) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(Math.max(f1, 20), t + dur);
    const g = this.ctx.createGain();
    this.env(g, t, peak, attack, dur);
    src.connect(f).connect(g);
    this.out(g, wet);
    src.start(t, Math.random() * 1.5, dur + attack + 0.05);
  }

  private tone(t: number, dur: number, type: OscillatorType, f0: number, f1: number, peak: number, attack = 0.005, cutoff = 0, wet = false) {
    const o = this.ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = this.ctx.createGain();
    this.env(g, t, peak, attack, dur);
    let node: AudioNode = o;
    if (cutoff) {
      const lp = this.ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.frequency.value = cutoff;
      o.connect(lp);
      node = lp;
    }
    node.connect(g);
    this.out(g, wet);
    o.start(t);
    o.stop(t + attack + dur + 0.05);
  }

  play(nPanels: number, custom = false) {
    if (!this.enabled) return;
    const t0 = this.ctx.currentTime + 0.05;
    const at = (s: number) => t0 + s;

    // 1) รอยร้าวแตก
    [0, 0.09, 0.2, 0.34].forEach((s, i) => {
      this.burst(at(s), 0.12, "highpass", 3500 + i * 700, 1800, 0.5, 0.002);
      this.tone(at(s), 0.08, "triangle", 900 - i * 120, 300, 0.12, 0.002);
    });
    this.tone(at(0), 0.6, "sine", 70, 38, 0.7, 0.004); // ตุบแรก

    // 2) เสียงไต่ขึ้นก่อนกระจกแตกเต็มจอ
    this.burst(at(0.1), T.slam - 0.1, "bandpass", 250, 5200, 0.45, 0.4, 1.2);

    // 3) กระจกชนกัน
    this.tone(at(T.slam), 0.7, "sine", 150, 32, 1.0, 0.003);
    this.burst(at(T.slam), 0.5, "lowpass", 3000, 120, 0.9, 0.002);
    for (let i = 0; i < 14; i++) {
      const f = 2200 + Math.random() * 4800;
      this.tone(at(T.slam + Math.random() * 0.25), 0.35 + Math.random() * 0.4, "sine", f, f * 0.98, 0.07, 0.002);
    }

    // 4) ภาพตัวละครสไลด์เข้า
    for (let i = 0; i < nPanels; i++) {
      const s = T.panels + 0.04 + i * 0.12;
      this.burst(at(s), 0.28, "bandpass", 700, 2600, 0.35, 0.01, 2);
      this.tone(at(s + 0.12), 0.25, "sine", 110 + i * 14, 70, 0.3, 0.004);
    }

    // 5) ข้อความกระแทก + คอร์ด
    this.tone(at(T.title), 0.9, "sine", 90, 34, 0.9, 0.003);
    this.burst(at(T.title), 0.35, "lowpass", 2500, 150, 0.6, 0.002);
    [110, 165, 220, 277.2, 330].forEach((f, i) => {
      this.tone(at(T.title + 0.02), 1.9, "sawtooth", f, f, 0.1 - i * 0.006, 0.02, 1400);
      this.tone(at(T.title + 0.02), 1.9, "sawtooth", f * 1.004, f * 1.004, 0.07, 0.02, 1400);
    });

    // 6) กระจกแตกกระจาย
    this.shatter(at(T.exit), custom);
  }

  // เสียงกระจกแตก: เสียงกระแทกแรก + เศษกระทบกันถี่ๆ + เสียงกริ๊งหายไปช้าๆ + เศษตกพื้น
  shatter(te: number, custom = false) {
    this.tone(te, 0.8, "sine", 120, 30, 0.9, 0.003); // ตุบ
    this.burst(te, 0.5, "lowpass", 1800, 200, 0.5, 0.003); // เศษหนักๆ
    if (custom) return;
    // เสียงแตกคมๆ ตอนแรก
    this.burst(te, 0.14, "highpass", 1500, 900, 1.0, 0.001, 1, true);
    this.burst(te, 0.3, "bandpass", 4200, 2200, 0.7, 0.001, 0.8, true);
    this.burst(te + 0.03, 0.2, "bandpass", 6500, 3000, 0.45, 0.001, 1.2, true);
    // เศษกระทบกัน หนาแน่นช่วงแรกแล้วเบาบาง
    for (let i = 0; i < 90; i++) {
      const s = Math.pow(Math.random(), 1.9) * 1.25;
      const fade = Math.max(0.05, 1 - s / 1.4);
      this.burst(te + 0.01 + s, 0.02 + Math.random() * 0.08, "bandpass", 2200 + Math.random() * 7000, 1500, 0.32 * fade, 0.001, 3 + Math.random() * 6, true);
    }
    // เสียงกริ๊งของเศษเล็กๆ
    for (let i = 0; i < 46; i++) {
      const s = te + Math.pow(Math.random(), 1.4) * 1.1;
      const f = 2600 + Math.random() * 6800;
      const pk = 0.04 + Math.random() * 0.09;
      this.tone(s, 0.25 + Math.random() * 0.6, "sine", f, f * 0.995, pk, 0.001, 0, true);
      this.tone(s, 0.15 + Math.random() * 0.3, "sine", f * 1.51, f * 1.5, pk * 0.5, 0.001, 0, true);
    }
    // เศษตกถึงพื้น
    for (let i = 0; i < 14; i++) {
      const s = te + 0.7 + Math.random() * 1.0;
      this.burst(s, 0.04 + Math.random() * 0.06, "bandpass", 3000 + Math.random() * 4000, 2500, 0.09 + Math.random() * 0.08, 0.001, 5, true);
    }
  }

  // ปุ่มทดสอบเสียงในหน้าควบคุม
  async test() {
    const ok = await this.unlock();
    if (!ok) return false;
    this.shatter(this.ctx.currentTime + 0.05);
    this.close();
    return true;
  }

  close(delay = 3500) {
    setTimeout(() => this.ctx.close().catch(() => {}), delay);
  }
}
