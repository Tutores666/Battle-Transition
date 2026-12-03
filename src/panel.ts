import OBR from "@owlbear-rodeo/sdk";
import { CH_PLAY, META_STATE, Fighter, PlayPayload } from "./shared";

const MAX_FIGHTERS = 6;

interface State {
  fighters: Fighter[];
  title: string;
  subtitle: string;
  sound: boolean;
}

let state: State = {
  fighters: [],
  title: "BATTLE START",
  subtitle: "เข้าสู่การต่อสู้",
  sound: true,
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function toast(msg: string) {
  $("toast").textContent = msg;
  window.setTimeout(() => ($("toast").textContent = ""), 3500);
}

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
    e.textContent = "ยังไม่มีตัวละคร เลือก token ผู้เล่นบนแมพ แล้วกด “เพิ่ม token ที่เลือกอยู่”";
    box.appendChild(e);
  }
  state.fighters.forEach((f, i) => {
    const row = document.createElement("div");
    row.className = "fighter";

    const img = document.createElement("img");
    img.src = f.img;
    img.alt = "";

    const fields = document.createElement("div");
    fields.className = "fields";
    const name = document.createElement("input");
    name.type = "text";
    name.value = f.name;
    name.setAttribute("aria-label", "ชื่อตัวละคร");
    name.oninput = () => { f.name = name.value; save(); };
    const url = document.createElement("input");
    url.type = "text";
    url.placeholder = "ลิงก์รูป portrait (ไม่ใส่ = ใช้รูป token)";
    url.value = f.img.startsWith(f.id) ? "" : (f as any).custom || "";
    url.setAttribute("aria-label", "ลิงก์รูป portrait");
    url.oninput = () => {
      (f as any).custom = url.value.trim();
      save();
    };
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
}

function buildPayload(): PlayPayload {
  return {
    fighters: state.fighters.map((f) => ({
      id: f.id,
      name: f.name,
      img: ((f as any).custom as string) || f.img,
    })),
    title: state.title.trim() || "BATTLE START",
    subtitle: state.subtitle.trim(),
    sound: state.sound,
  };
}

async function addSelected() {
  const sel = await OBR.player.getSelection();
  if (!sel || sel.length === 0) return toast("ยังไม่ได้เลือก token บนแมพ");
  const items = await OBR.scene.items.getItems(sel);
  let added = 0;
  for (const it of items) {
    if (it.type !== "IMAGE") continue;
    if (state.fighters.some((f) => f.id === it.id)) continue;
    if (state.fighters.length >= MAX_FIGHTERS) {
      toast(`ใส่ได้สูงสุด ${MAX_FIGHTERS} ตัว`);
      break;
    }
    const label = (it as any).text?.plainText || it.name || "Hero";
    state.fighters.push({ id: it.id, name: label, img: (it as any).image.url });
    added++;
  }
  if (added === 0) toast("ไม่พบ token รูปภาพที่เพิ่มได้");
  save(); render();
}

function validate(): boolean {
  if (state.fighters.length === 0) {
    toast("ต้องมีตัวละครอย่างน้อย 1 ตัว");
    return false;
  }
  return true;
}

OBR.onReady(async () => {
  const role = await OBR.player.getRole();
  if (role !== "GM") {
    $("gmView").style.display = "none";
    $("playerView").style.display = "block";
    return;
  }

  const meta = await OBR.room.getMetadata();
  const saved = meta[META_STATE] as State | undefined;
  if (saved) state = { ...state, ...saved };
  render();

  $("addSel").onclick = addSelected;
  $("clearAll").onclick = () => { state.fighters = []; save(); render(); };
  $("title").oninput = (e) => { state.title = (e.target as HTMLInputElement).value; save(); };
  $("subtitle").oninput = (e) => { state.subtitle = (e.target as HTMLInputElement).value; save(); };
  $("sound").onchange = (e) => { state.sound = (e.target as HTMLInputElement).checked; save(); };

  $("playAll").onclick = () => {
    if (!validate()) return;
    OBR.broadcast.sendMessage(CH_PLAY, buildPayload(), { destination: "ALL" });
  };
  $("preview").onclick = () => {
    if (!validate()) return;
    OBR.broadcast.sendMessage(CH_PLAY, buildPayload(), { destination: "LOCAL" });
  };
});
