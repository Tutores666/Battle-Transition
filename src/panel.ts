import OBR from "@owlbear-rodeo/sdk";
import { AUDIO_ID, BattleStyle, CH_FX, CH_PLAY, META_PLAYER, META_STATE, Fighter, EntranceType, FxSettings, FxType, PlayPayload, PlayerProfile, TokenEntry, TokenFx } from "./shared";
import { BattleAudio } from "./audio";
import { setTokensVisible, snapshotTokens } from "./tokenFx";
import { loadProfile, publishProfile, saveProfile } from "./playerProfile";

const MAX_FIGHTERS = 6;

interface State {
  fighters: Fighter[];
  title: string;
  subtitle: string;
  sound: boolean;
  shatterUrl: string;
  style: BattleStyle;
  fxEnabled: boolean;
  tokens: TokenEntry[];
}

let state: State = {
  fighters: [],
  title: "BATTLE START",
  subtitle: "เข้าสู่การต่อสู้",
  sound: true,
  shatterUrl: "",
  style: "crack",
  fxEnabled: true,
  tokens: [],
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function toast(msg: string, id = "toast") {
  $(id).textContent = msg;
  window.setTimeout(() => ($(id).textContent = ""), 4500);
}

// เปิดหน้าเล็กๆ มุมซ้ายล่างค้างไว้ ให้กดครั้งเดียวเพื่อปลดล็อกเสียง
async function openAudioHost() {
  try {
    const h = await OBR.viewport.getHeight();
    await OBR.popover.open({
      id: AUDIO_ID,
      url: "/audio-host.html",
      width: 210,
      height: 48,
      anchorReference: "POSITION",
      anchorPosition: { left: 12, top: Math.max(0, h - 70) },
      anchorOrigin: { horizontal: "LEFT", vertical: "TOP" },
      transformOrigin: { horizontal: "LEFT", vertical: "TOP" },
      disableClickAway: true,
      marginThreshold: 0,
    } as any);
  } catch {}
}

// ================= มุมมอง GM =================
let saveTimer: number | undefined;
function save() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    OBR.room.setMetadata({ [META_STATE]: state }).catch(() => {});
  }, 400);
}

function render() {
  const box = $("roster");
  box.innerHTML = "";
  if (state.fighters.length === 0) {
    const e = document.createElement("div");
    e.className = "empty";
    e.textContent = "ยังไม่มีตัวละคร กด “ดึงรูปจากผู้เล่นทุกคน” หรือเลือก token บนแมพแล้วกด “เพิ่ม token”";
    box.appendChild(e);
  }
  state.fighters.forEach((f, i) => {
    const row = document.createElement("div");
    row.className = "fighter";

    const img = document.createElement("img");
    img.src = f.custom || f.img;
    img.alt = "";
    img.title = f.playerId ? "รูปจากผู้เล่น" : "รูปจาก token";

    const fields = document.createElement("div");
    fields.className = "fields";
    const name = document.createElement("input");
    name.type = "text";
    name.value = f.name;
    name.setAttribute("aria-label", "ชื่อตัวละคร");
    name.oninput = () => { f.name = name.value; save(); };
    const url = document.createElement("input");
    url.type = "text";
    url.placeholder = f.playerId ? "รูปจากผู้เล่น (ใส่ลิงก์เพื่อทับ)" : "ลิงก์รูป portrait (ไม่ใส่ = ใช้รูป token)";
    url.value = f.custom || "";
    url.setAttribute("aria-label", "ลิงก์รูป portrait");
    url.oninput = () => { f.custom = url.value.trim(); save(); };
    fields.append(name, url);

    const btns = document.createElement("div");
    btns.className = "btns";
    const up = document.createElement("button");
    up.className = "small"; up.textContent = "↑"; up.title = "เลื่อนขึ้น";
    up.onclick = () => {
      if (i === 0) return;
      [state.fighters[i - 1], state.fighters[i]] = [state.fighters[i], state.fighters[i - 1]];
      save(); render();
    };
    const del = document.createElement("button");
    del.className = "small"; del.textContent = "✕"; del.title = "เอาออก";
    del.onclick = () => { state.fighters.splice(i, 1); save(); render(); };
    btns.append(up, del);

    row.append(img, fields, btns);
    box.appendChild(row);
  });

  ($("title") as HTMLInputElement).value = state.title;
  ($("subtitle") as HTMLInputElement).value = state.subtitle;
  ($("sound") as HTMLInputElement).checked = state.sound;
  ($("shatterUrl") as HTMLInputElement).value = state.shatterUrl;
  ($("style") as HTMLSelectElement).value = state.style;
}

const FX_LABELS: Record<FxType, string> = {
  none: "ไม่มีเอฟเฟกต์",
  shockwave: "คลื่นกระแทก",
  flash: "แฟลชสว่าง",
  aura: "ออร่าเรืองแสง",
  burst: "ประกายระเบิด",
  beam: "ลำแสงตกลงมา",
  magic: "วงเวทมนตร์ (อัญเชิญ)",
  slash: "รอยฟันเฉียง",
  rays: "รัศมีแสงพุ่งออก (ท่าไม้ตาย)",
  heal: "ประกายลอยขึ้น (ฮีล)",
};

const ENT_LABELS: Record<EntranceType, string> = {
  none: "ไม่มี (token อยู่ที่เดิม)",
  pop: "ป๊อปเด้งขยาย",
  drop: "ตกลงมากระแทกพื้น (เด้ง 2 ครั้ง)",
  slide: "พุ่งเข้ามาจากข้างแล้วไถล",
  spin: "หมุน 2 รอบกระโดดเข้ามา",
  rise: "ผุดขึ้นจากพื้นพร้อมวงเวท",
  warp: "วาร์ปเข้ามาพร้อมแฟลช",
};

function defaultFx(idx: number): FxSettings {
  return { effect: "shockwave", entrance: "pop", color: "#8f7bff", duration: 1.2, delay: Math.round(idx * 15) / 100, size: 1 };
}

// รายการเอฟเฟกต์ของ token (ถ่ายข้อมูล token ไปด้วย เพราะ token ที่ซ่อนอยู่ผู้เล่นอ่านไม่ได้)
async function makeTokenFx(trigger: "transition" | "manual" | "all", only?: string[]): Promise<TokenFx[]> {
  const entries = state.tokens.filter((t) =>
    (trigger === "all" || t.trigger === trigger) && (!only || only.includes(t.tokenId)) &&
    !(t.fx.effect === "none" && (!t.fx.entrance || t.fx.entrance === "none")));
  if (entries.length === 0) return [];
  const snaps = await snapshotTokens(entries.map((t) => t.tokenId));
  const out: TokenFx[] = [];
  for (const t of entries) {
    const snap = snaps.get(t.tokenId);
    if (snap) out.push({ tokenId: t.tokenId, ...t.fx, snap });
  }
  return out;
}

async function testFx(dest: "ALL" | "LOCAL", trigger: "transition" | "manual" | "all", only?: string[]) {
  const list = await makeTokenFx(trigger, only);
  if (list.length === 0) return toast("ไม่พบ token ที่จะเล่น (ลบออกจากแมพหรือยังไม่ได้ตั้งเอฟเฟกต์)");
  OBR.broadcast.sendMessage(CH_FX, list, { destination: dest });
}

async function addTokens() {
  const sel = await OBR.player.getSelection();
  if (!sel || sel.length === 0) return toast("เลือก token บนแมพก่อน (เลือกได้หลายตัว เช่นศัตรูทั้งกลุ่ม)");
  const items = await OBR.scene.items.getItems(sel);
  let added = 0;
  for (const it of items as any[]) {
    if (it.type !== "IMAGE" || state.tokens.some((t) => t.tokenId === it.id)) continue;
    state.tokens.push({
      tokenId: it.id,
      name: it.text?.plainText || it.name || "Token",
      img: it.image.url,
      trigger: "manual",
      fx: defaultFx(state.tokens.length % 6),
    });
    added++;
  }
  if (!added) toast("ไม่มี token ใหม่ให้เพิ่ม");
  save(); renderFx();
}

function renderFx() {
  const box = $("fxList");
  box.innerHTML = "";
  ($("fxEnabled") as HTMLInputElement).checked = state.fxEnabled;
  if (state.tokens.length === 0) {
    const e = document.createElement("div");
    e.className = "empty";
    e.textContent = "ยังไม่มี token เลือก token บนแมพ (ตัวผู้เล่น ศัตรู หรืออะไรก็ได้) แล้วกด “เพิ่ม token ที่เลือก”";
    box.appendChild(e);
    return;
  }
  state.tokens.forEach((t, i) => {
    const fx = t.fx;
    if (fx.entrance === undefined) fx.entrance = "pop";
    const card = document.createElement("div");
    card.className = "fxcard";

    const head = document.createElement("div");
    head.className = "fxhead";
    const img = document.createElement("img");
    img.src = t.img; img.alt = "";
    const meta = document.createElement("div");
    const nm = document.createElement("input");
    nm.type = "text"; nm.value = t.name; nm.setAttribute("aria-label", "ชื่อ");
    nm.oninput = () => { t.name = nm.value; save(); };
    meta.append(nm);
    const btns = document.createElement("div");
    btns.className = "btns";
    const play = document.createElement("button");
    play.className = "small"; play.textContent = "▶"; play.title = "เล่นเอฟเฟกต์ตัวนี้ให้ทุกคนเห็น";
    play.onclick = () => testFx("ALL", "all", [t.tokenId]);
    const hide = document.createElement("button");
    hide.className = "small"; hide.textContent = "ซ่อน"; hide.title = "ซ่อน token ไว้ก่อน แล้วกด ▶ เพื่อเปิดตัว";
    hide.onclick = async () => { await setTokensVisible([t.tokenId], false); toast(`ซ่อน ${t.name} แล้ว กด ▶ เพื่อเปิดตัว`); };
    const del = document.createElement("button");
    del.className = "small"; del.textContent = "✕"; del.title = "เอาออกจากรายการ";
    del.onclick = () => { state.tokens.splice(i, 1); save(); renderFx(); };
    btns.append(play, hide, del);
    head.append(img, meta, btns);

    const grid = document.createElement("div");
    grid.className = "fxgrid";
    const field = (label: string, input: HTMLElement) => {
      const w = document.createElement("div");
      const l = document.createElement("label");
      l.textContent = label;
      w.append(l, input);
      return w;
    };
    const mkSel = <K extends string>(labels: Record<K, string>, val: K, set: (v: K) => void) => {
      const s2 = document.createElement("select");
      (Object.keys(labels) as K[]).forEach((k) => {
        const o = document.createElement("option");
        o.value = k; o.textContent = labels[k];
        s2.appendChild(o);
      });
      s2.value = val;
      s2.onchange = () => { set(s2.value as K); save(); };
      return s2;
    };
    const trig = mkSel<"transition" | "manual">(
      { transition: "เล่นต่อจากทรานซิชันอัตโนมัติ", manual: "เล่นด้วยปุ่มเอง (เช่นเปิดตัวศัตรู)" },
      t.trigger, (v) => (t.trigger = v));
    const trigField = field("ตอนไหนเล่น", trig);
    trigField.style.gridColumn = "1 / -1";
    const entField = field("การปรากฏตัวของ token", mkSel<EntranceType>(ENT_LABELS, fx.entrance || "pop", (v) => (fx.entrance = v)));
    entField.style.gridColumn = "1 / -1";
    const col = document.createElement("input");
    col.type = "color"; col.value = fx.color;
    col.oninput = () => { fx.color = col.value; save(); };
    const range = (min: number, max: number, step: number, val: number, set: (v: number) => void, unit: string) => {
      const wrap = document.createElement("div");
      const r = document.createElement("input");
      r.type = "range"; r.min = String(min); r.max = String(max); r.step = String(step); r.value = String(val);
      const out = document.createElement("span");
      out.className = "fxlink"; out.textContent = `${val}${unit}`;
      r.oninput = () => { const v = Number(r.value); set(v); out.textContent = `${v}${unit}`; save(); };
      wrap.append(r, out);
      return wrap;
    };
    grid.append(
      trigField,
      entField,
      field("เอฟเฟกต์รอบ token", mkSel<FxType>(FX_LABELS, fx.effect, (v) => (fx.effect = v))),
      field("สี", col),
      field("ความยาวเอฟเฟกต์", range(0.5, 3, 0.1, fx.duration, (v) => (fx.duration = v), " วิ")),
      field("เริ่มหลังทรานซิชัน/ปุ่มเล่น", range(0, 4, 0.05, fx.delay, (v) => (fx.delay = v), " วิ")),
      field("ขนาด", range(0.5, 2.5, 0.1, fx.size, (v) => (fx.size = v), "x")),
    );
    card.append(head, grid);
    box.appendChild(card);
  });
}

function showTab(which: "main" | "fx") {
  $("tabMain").style.display = which === "main" ? "block" : "none";
  $("tabFx").style.display = which === "fx" ? "block" : "none";
  $("tabBtnMain").classList.toggle("on", which === "main");
  $("tabBtnFx").classList.toggle("on", which === "fx");
  if (which === "fx") renderFx();
}

// อ่านโปรไฟล์ล่าสุดของผู้เล่นในห้อง (ไม่นับ GM)
async function getPlayerProfiles() {
  const players = await OBR.party.getPlayers();
  return players
    .filter((pl: any) => pl.role === "PLAYER")
    .map((pl: any) => {
      const prof = pl.metadata?.[META_PLAYER] as PlayerProfile | undefined;
      return { id: pl.id as string, name: (prof?.name || pl.name) as string, img: (prof?.img || "") as string };
    });
}

async function pullPlayers() {
  const profs = await getPlayerProfiles();
  if (profs.length === 0) return toast("ยังไม่มีผู้เล่นอื่นในห้อง");
  let added = 0;
  const missing: string[] = [];
  for (const p of profs) {
    if (!p.img) { missing.push(p.name); continue; }
    const ex = state.fighters.find((f) => f.playerId === p.id);
    if (ex) { ex.name = p.name; ex.img = p.img; continue; }
    if (state.fighters.length >= MAX_FIGHTERS) { toast(`ใส่ได้สูงสุด ${MAX_FIGHTERS} ตัว`); break; }
    state.fighters.push({ id: p.id, playerId: p.id, name: p.name, img: p.img });
    added++;
  }
  save(); render();
  if (missing.length) toast(`ยังไม่ได้ตั้งรูป: ${missing.join(", ")}`);
  else toast(added ? `เพิ่ม ${added} คนแล้ว` : "อัปเดตรูปล่าสุดแล้ว");
}

async function addSelected() {
  const sel = await OBR.player.getSelection();
  if (!sel || sel.length === 0) return toast("ยังไม่ได้เลือก token บนแมพ");
  const items = await OBR.scene.items.getItems(sel);
  let added = 0;
  for (const it of items) {
    if (it.type !== "IMAGE") continue;
    if (state.fighters.some((f) => f.id === it.id)) continue;
    if (state.fighters.length >= MAX_FIGHTERS) { toast(`ใส่ได้สูงสุด ${MAX_FIGHTERS} ตัว`); break; }
    const label = (it as any).text?.plainText || it.name || "Hero";
    state.fighters.push({ id: it.id, name: label, img: (it as any).image.url });
    added++;
  }
  if (added === 0) toast("ไม่พบ token รูปภาพที่เพิ่มได้");
  save(); render();
}

// ก่อนเล่นทุกครั้ง ดึงรูปล่าสุดของผู้เล่นที่อยู่ในรายการ
async function buildPayload(): Promise<PlayPayload> {
  if (state.fighters.some((f) => f.playerId)) {
    try {
      const profs = await getPlayerProfiles();
      for (const f of state.fighters) {
        const p = profs.find((x: any) => x.id === f.playerId);
        if (p?.img) f.img = p.img;
      }
    } catch {}
  }
  return {
    fighters: state.fighters.map((f) => ({ id: f.id, name: f.name, img: f.custom || f.img })),
    title: state.title.trim() || "BATTLE START",
    subtitle: state.subtitle.trim(),
    sound: state.sound,
    shatterUrl: state.shatterUrl.trim(),
    style: state.style,
    tokenFx: state.fxEnabled ? await makeTokenFx("transition") : [],
  };
}

function validate(): boolean {
  if (state.fighters.length === 0) { toast("ต้องมีตัวละครอย่างน้อย 1 ตัว"); return false; }
  return true;
}

async function startGM() {
  $("gmView").style.display = "block";
  const meta = await OBR.room.getMetadata();
  const saved = meta[META_STATE] as State | undefined;
  if (saved) state = { ...state, ...saved };
  render();

  $("tabBtnMain").onclick = () => showTab("main");
  $("tabBtnFx").onclick = () => showTab("fx");
  $("fxEnabled").onchange = (e) => { state.fxEnabled = (e.target as HTMLInputElement).checked; save(); };
  $("fxAddTokens").onclick = addTokens;
  $("fxPlayManual").onclick = () => testFx("ALL", "manual");
  $("fxHideManual").onclick = async () => {
    const ids = state.tokens.filter((t) => t.trigger === "manual").map((t) => t.tokenId);
    await setTokensVisible(ids, false);
    toast(ids.length ? "ซ่อน token กลุ่มปุ่มเองแล้ว กด “เล่นกลุ่มปุ่มเอง” เพื่อเปิดตัว" : "ยังไม่มี token กลุ่มนี้");
  };
  $("fxTestMe").onclick = () => testFx("LOCAL", "all");
  $("pullPlayers").onclick = pullPlayers;
  $("openAudioGM").onclick = openAudioHost;
  $("addSel").onclick = addSelected;
  $("clearAll").onclick = () => { state.fighters = []; save(); render(); };
  $("title").oninput = (e) => { state.title = (e.target as HTMLInputElement).value; save(); };
  $("subtitle").oninput = (e) => { state.subtitle = (e.target as HTMLInputElement).value; save(); };
  $("style").onchange = (e) => { state.style = (e.target as HTMLSelectElement).value as BattleStyle; save(); };
  $("shatterUrl").oninput = (e) => { state.shatterUrl = (e.target as HTMLInputElement).value; save(); };
  $("testSound").onclick = async () => {
    const url = state.shatterUrl.trim();
    if (url) {
      try { await new Audio(url).play(); toast("กำลังเล่นไฟล์เสียงของคุณ"); }
      catch { toast("เล่นไฟล์เสียงไม่ได้ ตรวจลิงก์อีกครั้ง"); }
      return;
    }
    const ok = await new BattleAudio().test();
    toast(ok ? "กำลังเล่นเสียงทดสอบ" : "เบราว์เซอร์ไม่ให้เล่นเสียง");
  };
  $("sound").onchange = (e) => { state.sound = (e.target as HTMLInputElement).checked; save(); };

  $("playAll").onclick = async () => {
    if (!validate()) return;
    OBR.broadcast.sendMessage(CH_PLAY, await buildPayload(), { destination: "ALL" });
  };
  $("preview").onclick = async () => {
    if (!validate()) return;
    OBR.broadcast.sendMessage(CH_PLAY, await buildPayload(), { destination: "LOCAL" });
  };
}

// ================= มุมมองผู้เล่น =================
async function startPlayer() {
  $("playerView").style.display = "block";
  const prof = loadProfile();
  if (!prof.name) prof.name = await OBR.player.getName();
  const nameEl = $("meName") as HTMLInputElement;
  const urlEl = $("meUrl") as HTMLInputElement;
  const imgEl = $("meImg") as HTMLImageElement;
  nameEl.value = prof.name;
  urlEl.value = prof.img;
  imgEl.src = prof.img;

  const commit = async (msg = "บันทึกแล้ว") => {
    const p: PlayerProfile = { name: nameEl.value.trim(), img: urlEl.value.trim() };
    saveProfile(p);
    imgEl.src = p.img;
    try { await publishProfile(p); toast(msg, "meToast"); }
    catch { toast("บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง", "meToast"); }
  };

  $("meSave").onclick = () => commit();
  $("openAudioP").onclick = openAudioHost;
  urlEl.onchange = () => commit();

  $("pickAsset").onclick = async () => {
    try {
      // เปิดคลังรูปของผู้เล่นเองใน Owlbear ให้เลือก
      const picked = await (OBR as any).assets.downloadImages(false, undefined, "CHARACTER");
      if (picked && picked.length > 0) {
        urlEl.value = picked[0].image.url;
        await commit("ตั้งรูปแล้ว");
      }
    } catch {
      toast("เปิดคลังรูปไม่ได้ ลองวางลิงก์รูปแทน", "meToast");
    }
  };
}

OBR.onReady(async () => {
  const role = await OBR.player.getRole();
  if (role === "GM") startGM();
  else startPlayer();
});
