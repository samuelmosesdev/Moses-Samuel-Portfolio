"use strict";

const $ = (s) => document.querySelector(s);
const abs = (s) => (/^(https?:|\/|data:|blob:)/.test(s || "") ? s : "/" + (s || ""));
const BASE_CATEGORIES = [["flyers", "Flyers"], ["logos", "Logos"], ["branding", "Branding"], ["social", "Social Media"], ["other", "Other"]];
const extraCategories = new Set();   // categories typed in by the owner
const catLabel = (c) => (BASE_CATEGORIES.find(([v]) => v === c) || [])[1] || c.replace(/\b\w/g, (m) => m.toUpperCase());
const MAX_SIDE = 1600;

let state = { profile: { src: "/assets/images/profile.jpg" }, items: [] };
let dirty = false, busy = false, dragId = null;

const uid = () => "i" + Math.random().toString(36).slice(2, 10);
const say = (msg, kind = "") => { const el = $("#saveStatus"); el.textContent = msg; el.className = "status " + kind; };
const prettyName = (n) => n.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").replace(/\s+/g, " ").trim().replace(/\b\w/g, (c) => c.toUpperCase()) || "New design";

function markDirty(v = true) {
  dirty = v;
  $("#saveBtn").disabled = !v || busy;
  $("#discardBtn").disabled = !v || busy;
  if (v) say("You have unsaved changes");
  updateSummary();
}
window.addEventListener("beforeunload", (e) => { if (dirty) { e.preventDefault(); e.returnValue = ""; } });

function updateSummary() {
  const cats = new Set(state.items.map((i) => i.category));
  const n = state.items.length;
  $("#summary").textContent = `${n} ${n === 1 ? "design" : "designs"} · ${cats.size} ${cats.size === 1 ? "category" : "categories"}`;
}

/* ---------- API ---------- */
async function api(path, options = {}) {
  const isBlob = options.body instanceof Blob;
  const res = await fetch(`/api/${path}`, {
    credentials: "same-origin", cache: "no-store", ...options,
    headers: { ...(options.body && !isBlob ? { "Content-Type": "application/json" } : {}), ...(options.headers || {}) },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || `Request failed (${res.status}).`); e.status = res.status; throw e; }
  return data;
}

/* ---------- image processing (in the browser) ---------- */
function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error(`"${file.name}" could not be opened as an image.`)); };
    img.src = url;
  });
}
const toBlob = (c, t, q) => new Promise((r) => c.toBlob(r, t, q));
async function processImage(file) {
  if (file.size > 30 * 1024 * 1024) throw new Error(`"${file.name}" is bigger than 30 MB.`);
  const img = await loadImage(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, w, h);
  // WebP keeps transparent logos transparent; fall back to JPEG where unsupported.
  let blob = await toBlob(canvas, "image/webp", 0.9);
  if (!blob || blob.type !== "image/webp") {
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, w, h);
    blob = await toBlob(canvas, "image/jpeg", 0.88);
  }
  if (!blob) throw new Error("Could not convert the image.");
  return { blob, w, h, preview: URL.createObjectURL(blob) };
}

/* ---------- data ---------- */
async function loadData() {
  let data = null;
  try { data = await api("portfolio"); } catch { /* none saved yet */ }
  if (!data || !Array.isArray(data.items)) data = await (await fetch("/content/portfolio.json", { cache: "no-store" })).json();
  state = {
    profile: { src: abs(data.profile || "/assets/images/profile.jpg") },
    items: data.items.map((i) => ({ id: i.id || uid(), src: abs(i.src), title: i.title || "", sub: i.sub || "", category: (i.category || "other").toLowerCase(), w: i.w, h: i.h })),
  };
  state.items.forEach((i) => { if (!BASE_CATEGORIES.some(([v]) => v === i.category)) extraCategories.add(i.category); });
  render();
  markDirty(false);
  say("No changes yet");
}

/* ---------- render ---------- */
function categoryOptions(selected) {
  const opts = [...BASE_CATEGORIES.map(([v, l]) => [v, l]), ...[...extraCategories].map((c) => [c, catLabel(c)])];
  return opts.map(([v, l]) => `<option value="${v}"${v === selected ? " selected" : ""}>${l}</option>`).join("") + '<option value="__new__">+ New category…</option>';
}

function render() {
  $("#profileImg").src = state.profile.preview || state.profile.src;
  $("#emptyMsg").hidden = state.items.length > 0;
  const list = $("#items");
  list.innerHTML = "";
  state.items.forEach((it, i) => {
    const card = document.createElement("div");
    card.className = "item" + (it.blob ? " changed" : "");
    card.dataset.id = it.id;
    card.innerHTML = `
      <div class="thumb">
        <img alt="">
        <span class="num">${String(i + 1).padStart(2, "0")}</span>
        ${it.blob ? '<span class="badge">NEW</span>' : ""}
        <span class="grip" draggable="true" title="Drag to reorder" aria-hidden="true">⋮⋮</span>
      </div>
      <div class="item-body">
        <label for="t-${it.id}">Title</label>
        <input type="text" id="t-${it.id}" data-f="title" maxlength="120" placeholder="e.g. Birthday Flyer">
        <label for="s-${it.id}">Subtitle (optional)</label>
        <input type="text" id="s-${it.id}" data-f="sub" maxlength="140" placeholder="e.g. Event promo for a church">
        <label for="c-${it.id}">Category</label>
        <select id="c-${it.id}" data-f="category">${categoryOptions(it.category)}</select>
        <div class="item-actions">
          <label class="btn wide" style="margin:0;text-transform:none;letter-spacing:0;font-size:.82rem;color:var(--text)">Replace picture<input type="file" accept="image/*" data-act="replace" hidden></label>
          <button class="btn" type="button" data-act="left" aria-label="Move earlier" ${i === 0 ? "disabled" : ""}>← Earlier</button>
          <button class="btn" type="button" data-act="right" aria-label="Move later" ${i === state.items.length - 1 ? "disabled" : ""}>Later →</button>
          <button class="btn remove wide" type="button" data-act="remove">Remove</button>
        </div>
      </div>`;
    card.querySelector("img").src = it.preview || it.src;
    card.querySelector('[data-f="title"]').value = it.title;
    card.querySelector('[data-f="sub"]').value = it.sub;
    list.appendChild(card);
  });
  updateSummary();
}

/* ---------- editing ---------- */
const hit = (el) => {
  const card = el.closest(".item");
  const idx = state.items.findIndex((i) => i.id === card?.dataset.id);
  return idx < 0 ? null : { idx, item: state.items[idx], card };
};
const move = (from, to) => { const [x] = state.items.splice(from, 1); state.items.splice(to, 0, x); render(); markDirty(); };

$("#items").addEventListener("input", (e) => {
  const f = e.target.dataset.f, h = f && f !== "category" && hit(e.target);
  if (h) { h.item[f] = e.target.value; markDirty(); }
});

$("#items").addEventListener("change", async (e) => {
  const h = hit(e.target);
  if (!h) return;
  if (e.target.dataset.f === "category") {
    let v = e.target.value;
    if (v === "__new__") {
      const name = (prompt("Name the new category (e.g. Packaging)") || "").trim().toLowerCase().replace(/[^a-z0-9 &-]/g, "").slice(0, 40);
      v = name || h.item.category;
      if (name && !BASE_CATEGORIES.some(([k]) => k === name)) extraCategories.add(name);
    }
    h.item.category = v;
    render(); markDirty();
    return;
  }
  if (e.target.dataset.act === "replace") {
    const file = e.target.files[0];
    if (!file) return;
    try {
      say("Preparing picture…");
      const out = await processImage(file);
      Object.assign(h.item, { blob: out.blob, preview: out.preview, w: out.w, h: out.h });
      render(); markDirty();
    } catch (err) { say(err.message, "error"); }
  }
});

$("#items").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-act]");
  const h = b && hit(b);
  if (!h) return;
  const a = b.dataset.act;
  if (a === "left" && h.idx > 0) move(h.idx, h.idx - 1);
  else if (a === "right" && h.idx < state.items.length - 1) move(h.idx, h.idx + 1);
  else if (a === "remove" && confirm(`Remove "${h.item.title || "this picture"}" from the portfolio?`)) { state.items.splice(h.idx, 1); render(); markDirty(); }
});

/* drag to reorder (desktop) */
$("#items").addEventListener("dragstart", (e) => {
  const grip = e.target.closest(".grip");
  if (!grip) return;
  const card = grip.closest(".item");
  dragId = card.dataset.id;
  e.dataTransfer.effectAllowed = "move";
  e.dataTransfer.setData("text/plain", dragId);
  e.dataTransfer.setDragImage(card, 30, 30);
  setTimeout(() => card.classList.add("dragging"), 0);
});
$("#items").addEventListener("dragover", (e) => {
  const card = e.target.closest(".item");
  if (!card || !dragId) return;
  e.preventDefault();
  document.querySelectorAll(".drop-before,.drop-after").forEach((x) => x.classList.remove("drop-before", "drop-after"));
  if (card.dataset.id === dragId) return;
  const r = card.getBoundingClientRect();
  card.classList.add(e.clientX < r.left + r.width / 2 ? "drop-before" : "drop-after");
});
$("#items").addEventListener("drop", (e) => {
  const card = e.target.closest(".item");
  if (!card || !dragId) return;
  e.preventDefault();
  const before = card.classList.contains("drop-before");
  const from = state.items.findIndex((i) => i.id === dragId);
  let to = state.items.findIndex((i) => i.id === card.dataset.id);
  if (from < 0 || to < 0 || from === to) return;
  const [x] = state.items.splice(from, 1);
  to = state.items.findIndex((i) => i.id === card.dataset.id);
  state.items.splice(before ? to : to + 1, 0, x);
  dragId = null; render(); markDirty();
});
$("#items").addEventListener("dragend", () => {
  dragId = null;
  document.querySelectorAll(".dragging,.drop-before,.drop-after").forEach((x) => x.classList.remove("dragging", "drop-before", "drop-after"));
});

/* add pictures */
$("#addFiles").addEventListener("change", async (e) => {
  const files = [...e.target.files];
  e.target.value = "";
  if (!files.length) return;
  const category = state.items.length ? state.items[state.items.length - 1].category : "flyers";
  const errors = [];
  for (const [n, file] of files.entries()) {
    try {
      say(`Preparing picture ${n + 1} of ${files.length}…`);
      const out = await processImage(file);
      state.items.unshift({ id: uid(), src: "", title: prettyName(file.name), sub: "", category, blob: out.blob, preview: out.preview, w: out.w, h: out.h });
    } catch (err) { errors.push(err.message); }
  }
  render(); markDirty();
  if (errors.length) say(errors.join(" "), "error");
  else window.scrollTo({ top: 0, behavior: "smooth" });
});

$("#profileFile").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  e.target.value = "";
  if (!file) return;
  try {
    const out = await processImage(file);
    state.profile = { ...state.profile, blob: out.blob, preview: out.preview };
    render(); markDirty();
  } catch (err) { say(err.message, "error"); }
});

/* ---------- save / discard / reset ---------- */
const upload = async (blob) => (await api("image", { method: "POST", body: blob, headers: { "Content-Type": blob.type } })).src;

$("#saveBtn").addEventListener("click", async () => {
  if (busy) return;
  busy = true; $("#saveBtn").disabled = true; $("#discardBtn").disabled = true;
  try {
    const todo = state.items.filter((i) => i.blob).length + (state.profile.blob ? 1 : 0);
    let done = 0;
    const tick = () => say(`Uploading pictures… ${++done}/${todo}`);
    const uploaded = new Map();
    if (state.profile.blob) { uploaded.set(state.profile, await upload(state.profile.blob)); tick(); }
    for (const it of state.items) if (it.blob) { uploaded.set(it, await upload(it.blob)); tick(); }

    say("Saving…");
    const payload = {
      profile: uploaded.get(state.profile) || state.profile.src,
      items: state.items.map((it) => ({ id: it.id, src: uploaded.get(it) || it.src, title: it.title.trim(), sub: it.sub.trim(), category: it.category, w: it.w, h: it.h })),
    };
    const res = await api("save", { method: "POST", body: JSON.stringify(payload) });
    state.profile = { src: res.portfolio.profile };
    state.items = res.portfolio.items.map((i) => ({ ...i }));
    render();
    markDirty(false);
    say("Saved. Your live site is updated.", "ok");
  } catch (err) {
    if (err.status === 401) { say("Session expired. Please log in again.", "error"); showLogin(); }
    else say(err.message, "error");
  } finally {
    busy = false;
    $("#saveBtn").disabled = !dirty; $("#discardBtn").disabled = !dirty;
  }
});

$("#discardBtn").addEventListener("click", async () => {
  if (!confirm("Discard all unsaved changes?")) return;
  await loadData();
});

$("#resetBtn").addEventListener("click", async () => {
  if (!confirm("This removes ALL your edits and uploaded pictures and restores the original portfolio. Continue?")) return;
  try {
    await api("reset", { method: "POST", body: "{}" });
    await loadData();
    say("Restored the original portfolio.", "ok");
  } catch (err) { say(err.message, "error"); }
});

/* ---------- login / session ---------- */
function showLogin() { dirty = false; $("#studioView").hidden = true; $("#loginView").hidden = false; $("#passcode").focus(); }
async function showStudio() {
  $("#loginView").hidden = true; $("#studioView").hidden = false;
  try { await loadData(); } catch (e) { say("Could not load the portfolio: " + e.message, "error"); }
}

$("#togglePw").addEventListener("click", () => {
  const i = $("#passcode"), show = i.type === "password";
  i.type = show ? "text" : "password";
  $("#togglePw").textContent = show ? "Hide" : "Show";
});

$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const btn = $("#loginBtn"), st = $("#loginStatus");
  btn.disabled = true; st.textContent = "Checking…"; st.className = "status";
  try {
    await api("login", { method: "POST", body: JSON.stringify({ passcode: $("#passcode").value }) });
    $("#passcode").value = ""; st.textContent = "";
    await showStudio();
  } catch (err) { st.textContent = err.message; st.className = "status error"; }
  finally { btn.disabled = false; }
});

$("#logoutBtn").addEventListener("click", async () => {
  if (dirty && !confirm("You have unsaved changes. Log out anyway?")) return;
  try { await api("logout", { method: "POST", body: "{}" }); } catch { /* ignore */ }
  showLogin();
  $("#loginStatus").textContent = "You have been logged out.";
});

// Resume an existing session after a refresh (valid for 8 hours)
api("session").then(showStudio).catch(() => {});
