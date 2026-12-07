import OBR from "@owlbear-rodeo/sdk";
import { AUDIO_ID, BattleStyle, CH_FX, CH_PLAY, META_PLAYER, META_STATE, Fighter, EntranceType, FxSettings, FxType, PlayPayload, PlayerProfile, TokenFx } from "./shared";
import { BattleAudio } from "./audio";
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
}

let state: State = {
  fighters: [],
  title: "BATTLE START",
  subtitle: "เข้าสู่การต่อสู้",
  sound: true,
  shatterUrl: "",
  style: "crack",
  fxEnabled: true,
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
  pop: "ป๊อปขยายออก",
  drop: "ตกลงมากระแทกพื้น",
  dash: "พุ่งเข้ามาจากข้าง",
  spin: "หมุนเข้ามา",
};

function defaultFx(i: number): FxSettings {
  return { effect: "shockwave", entrance: "pop", color: "#8f7bff", duration: 1.2, delay: Math.round(i * 15) / 100, size: 1 };
}

// รายการเอฟเฟกต์ของ token ที่ผูกไว้ (ไม่รวมตัวที่ตั้งเป็น "ไม่มี")
function makeTokenFx(): TokenFx[] {
  const out: TokenFx[] = [];
  state.fighters.forEach((f, i) => {
    if (!f.tokenId) return;
    const fx = f.fx || defaultFx(i);
    if (fx.effect === "none" && (!fx.entrance || fx.entrance === "none")) return;
    out.push({ tokenId: f.tokenId, ...fx });
  });
  return out;
}

async function testFx(dest: "ALL" | "LOCAL") {
  const list = makeTokenFx();
  if (list.length === 0) return toast("ยังไม่มีตัวละครที่ผูก token และเปิดเอฟเฟกต์ไว้");
  OBR.broadcast.sendMessage(CH_FX, list, { destination: dest });
}

async function linkToken(f: Fighter) {
  const sel = await OBR.player.getSelection();
  if (!sel || sel.length === 0) return toast("เลือก token บนแมพก่อน แล้วกดผูกอีกครั้ง");
  const items = await OBR.scene.items.getItems(sel);
  const it = items.find((x: any) => x.type === "IMAGE");
  if (!it) return toast("ต้องเป็น token รูปภาพ");
  f.tokenId = it.id;
  save(); renderFx();
}

function renderFx() {
  const box = $("fxList");
  box.innerHTML = "";
  ($("fxEnabled") as HTMLInputElement).checked = state.fxEnabled;
  if (state.fighters.length === 0) {
    const e = document.createElement("div");
    e.className = "empty";
    e.textContent = "ยังไม่มีตัวละครในรายการ เพิ่มที่แท็บ “ทรานซิชัน” ก่อน";
    box.appendChild(e);
    return;
  }
  state.fighters.forEach((f, i) => {
    if (!f.fx) f.fx = defaultFx(i);
    const fx = f.fx;
    if (fx.entrance === undefined) fx.entrance = "pop";
    const card = document.createElement("div");
    card.className = "fxcard";

    const head = document.createElement("div");
    head.className = "fxhead";
    const img = document.createElement("img");
    img.src = f.custom || f.img; img.alt = "";
    const meta = document.createElement("div");
    const nm = document.createElement("div");
    nm.className = "fxname"; nm.textContent = f.name;
    const lk = document.createElement("div");
    lk.className = "fxlink" + (f.tokenId ? " ok" : "");
    lk.textContent = f.tokenId ? "✓ ผูกกับ token แล้ว" : "ยังไม่ได้ผูกกับ token บนแมพ";
    meta.append(nm, lk);
    const linkBtn = document.createElement("button");
    linkBtn.className = "small";
    linkBtn.textContent = f.tokenId ? "เปลี่ยน token" : "ผูกกับ token ที่เลือก";
    linkBtn.onclick = () => linkToken(f);
    head.append(img, meta, linkBtn);

    const grid = document.createElement("div");
    grid.className = "fxgrid";
    const field = (label: string, input: HTMLElement) => {
      const w = document.createElement("div");
      const l = document.createElement("label");
      l.textContent = label;
      w.append(l, input);
      return w;
    };
    const sel = document.createElement("select");
    (Object.keys(FX_LABELS) as FxType[]).forEach((k) => {
      const o = document.createElement("option");
      o.value = k; o.textContent = FX_LABELS[k];
      sel.appendChild(o);
    });
    sel.value = fx.effect;
    sel.onchange = () => { fx.effect = sel.value as FxType; save(); };
    const entSel = document.createElement("select");
    (Object.keys(ENT_LABELS) as EntranceType[]).forEach((k) => {
      const o = document.createElement("option");
      o.value = k; o.textContent = ENT_LABELS[k];
      entSel.appendChild(o);
    });
    entSel.value = fx.entrance || "pop";
    entSel.onchange = () => { fx.entrance = entSel.value as EntranceType; save(); };
    const entField = field("การปรากฏตัวของ token (เฉพาะ GM ขยับ ทุกคนเห็น)", entSel);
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
      entField,
      field("เอฟเฟกต์รอบ token", sel),
      field("สี", col),
      field("ความยาว", range(0.5, 3, 0.1, fx.duration, (v) => (fx.duration = v), " วิ")),
      field("เริ่มหลังทรานซิชัน", range(0, 3, 0.05, fx.delay, (v) => (fx.delay = v), " วิ")),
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
    state.fighters.push({ id: it.id, tokenId: it.id, name: label, img: (it as any).image.url });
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
    tokenFx: state.fxEnabled ? makeTokenFx() : [],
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
  $("fxTestAll").onclick = () => testFx("ALL");
  $("fxTestMe").onclick = () => testFx("LOCAL");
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
