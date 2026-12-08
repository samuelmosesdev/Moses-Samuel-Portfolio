"use strict";

const $ = (s, r = document) => r.querySelector(s);
const abs = (s) => (/^(https?:|\/|data:|blob:)/.test(s) ? s : "/" + s);
const KNOWN = { flyers: "Flyers", logos: "Logos", branding: "Branding", social: "Social Media", other: "Other" };
const label = (c) => KNOWN[c] || c.replace(/\b\w/g, (m) => m.toUpperCase());
const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;

$("#year").textContent = new Date().getFullYear();

/* ---------- role rotation ---------- */
const roles = ["Graphic Designer", "Brand Designer", "Visual Designer", "Video Editor"];
const roleEl = $("#roles");
let ri = 0;
if (!reduced) setInterval(() => {
  ri = (ri + 1) % roles.length;
  roleEl.classList.add("swap");
  setTimeout(() => { roleEl.textContent = roles[ri]; roleEl.classList.remove("swap"); }, 300);
}, 2600);

/* ---------- nav, progress, scroll-spy ---------- */
const navbar = $("#navbar"), navLinks = $("#navLinks"), hamburger = $("#hamburger"), progress = $("#progress");
const setMenu = (open) => { navLinks.classList.toggle("active", open); hamburger.setAttribute("aria-expanded", String(open)); };
hamburger.addEventListener("click", () => setMenu(!navLinks.classList.contains("active")));
navLinks.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });

const spyTargets = [["top", $(".hero")], ["about", $("#about")], ["portfolio", $("#portfolio")], ["tools", $("#tools")], ["contact", $("#contact")]];
let ticking = false;
function onScroll() {
  ticking = false;
  const y = window.scrollY, max = document.documentElement.scrollHeight - innerHeight;
  navbar.classList.toggle("scrolled", y > 10);
  progress.style.transform = `scaleX(${max > 0 ? Math.min(1, y / max) : 0})`;
  let current = "top";
  for (const [id, el] of spyTargets) if (el && el.getBoundingClientRect().top <= innerHeight * 0.35) current = id;
  navLinks.querySelectorAll("a[data-spy]").forEach((a) => a.classList.toggle("active", a.dataset.spy === current));
}
window.addEventListener("scroll", () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
onScroll();

/* ---------- reveal on scroll ---------- */
const io = "IntersectionObserver" in window
  ? new IntersectionObserver((entries) => entries.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { threshold: 0.12, rootMargin: "0px 0px -6% 0px" })
  : null;
document.querySelectorAll(".reveal").forEach((el) => (io ? io.observe(el) : el.classList.add("in")));

/* ---------- gentle portrait parallax (desktop only) ---------- */
if (!reduced && matchMedia("(pointer:fine)").matches) {
  const hero = $(".hero"), portrait = $("#portrait");
  hero.addEventListener("mousemove", (e) => {
    const x = (e.clientX / innerWidth - 0.5) * 14, y = (e.clientY / innerHeight - 0.5) * 14;
    portrait.style.transform = `translate(${x}px,${y}px)`;
  });
}

/* ---------- load portfolio ----------
   Edits made in the Studio come from /api/portfolio. If nothing has been edited
   (404) or the API is unreachable, fall back to the defaults in content/portfolio.json. */
async function getJSON(url, ms = 7000) {
  const c = new AbortController(), t = setTimeout(() => c.abort(), ms);
  try {
    const r = await fetch(url, { signal: c.signal, cache: "no-cache" });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
async function loadPortfolio() {
  const [saved, defaults] = await Promise.allSettled([getJSON("/api/portfolio"), getJSON("/content/portfolio.json")]);
  if (saved.status === "fulfilled" && Array.isArray(saved.value?.items)) return saved.value;
  if (defaults.status === "fulfilled") return defaults.value;
  return { items: [] };
}

/* ---------- masonry + filters ---------- */
const grid = $("#portfolioGrid"), filters = $("#filters"), tabsInd = $("#tabsInd"), emptyNote = $("#emptyNote");
let works = [], activeFilter = "all", lastCols = 0, relayoutTimer = null;

function makeCard(w, i) {
  const fig = document.createElement("figure");
  fig.className = "work";
  const btn = document.createElement("button");
  btn.type = "button"; btn.className = "work-btn"; btn.dataset.id = w.id;
  btn.setAttribute("aria-label", `View ${w.title || "design"} larger`);
  const img = document.createElement("img");
  img.src = w.src; img.alt = w.title || "Design by Moses Samuel";
  img.loading = i < 6 ? "eager" : "lazy"; img.decoding = "async";
  if (w.w && w.h) { img.width = w.w; img.height = w.h; }
  else img.addEventListener("load", () => { w.w = img.naturalWidth; w.h = img.naturalHeight; scheduleRelayout(); }, { once: true });
  btn.appendChild(img); fig.appendChild(btn);
  if (w.title || w.sub) {
    const cap = document.createElement("figcaption");
    cap.innerHTML = '<span class="cat mono"></span><span class="ttl"></span><span class="sb"></span>';
    cap.children[0].textContent = label(w.category);
    cap.children[1].textContent = w.title || "";
    cap.children[2].textContent = w.sub || "";
    fig.appendChild(cap);
  }
  fig.addEventListener("animationend", () => fig.classList.remove("enter"));
  return fig;
}

const colCount = () => Math.max(2, Math.min(5, Math.round((grid.clientWidth || innerWidth) / 280)));
const visible = () => works.filter((w) => activeFilter === "all" || w.category === activeFilter);

function layout(animate) {
  const n = colCount(); lastCols = n;
  const cols = Array.from({ length: n }, () => { const c = document.createElement("div"); c.className = "mcol"; return c; });
  const heights = Array(n).fill(0);
  visible().forEach((w, i) => {
    const k = heights.indexOf(Math.min(...heights));
    cols[k].appendChild(w.el);
    heights[k] += (w.w && w.h ? w.h / w.w : 1.25) + 0.03;
    if (animate && !reduced) {
      w.el.classList.remove("enter"); void w.el.offsetWidth;
      w.el.style.setProperty("--i", Math.min(i, 14) * 0.06 + "s");
      w.el.classList.add("enter");
    }
  });
  grid.replaceChildren(...cols);
}
function scheduleRelayout() { clearTimeout(relayoutTimer); relayoutTimer = setTimeout(() => layout(false), 250); }
let rz; window.addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (colCount() !== lastCols) layout(false); placeInd(); }, 150); });

function placeInd() {
  const b = filters.querySelector("button.active");
  if (!b) return;
  tabsInd.style.left = b.offsetLeft + "px";
  tabsInd.style.top = b.offsetTop + "px";
  tabsInd.style.width = b.offsetWidth + "px";
  tabsInd.style.height = b.offsetHeight + "px";
  if (filters.scrollWidth > filters.clientWidth) filters.scrollTo({ left: b.offsetLeft - 24, behavior: "smooth" });
}

function buildFilters() {
  const counts = {};
  works.forEach((w) => { counts[w.category] = (counts[w.category] || 0) + 1; });
  const cats = Object.keys(counts);
  filters.querySelectorAll("button").forEach((b) => b.remove());
  if (cats.length < 2) { filters.hidden = true; return; }
  filters.hidden = false;
  [["all", "All", works.length], ...cats.map((c) => [c, label(c), counts[c]])].forEach(([key, text, n]) => {
    const b = document.createElement("button");
    b.type = "button"; b.dataset.filter = key;
    b.className = key === activeFilter ? "active" : "";
    b.setAttribute("aria-pressed", String(key === activeFilter));
    b.innerHTML = `<span></span><sup>${n}</sup>`;
    b.firstChild.textContent = text;
    filters.appendChild(b);
  });
  requestAnimationFrame(placeInd);
  if (document.fonts?.ready) document.fonts.ready.then(placeInd);
}

filters.addEventListener("click", (e) => {
  const b = e.target.closest("button[data-filter]");
  if (!b || b.dataset.filter === activeFilter) return;
  activeFilter = b.dataset.filter;
  filters.querySelectorAll("button").forEach((x) => { x.classList.toggle("active", x === b); x.setAttribute("aria-pressed", String(x === b)); });
  placeInd();
  updateCount();
  grid.classList.add("fade");
  setTimeout(() => { layout(true); grid.classList.remove("fade"); }, reduced ? 0 : 220);
});

function updateCount() {
  const n = visible().length;
  $("#workCount").textContent = works.length ? `${String(n).padStart(2, "0")} ${n === 1 ? "design" : "designs"}` : "";
}

function render(data) {
  const profile = data.profile ? abs(data.profile) : null;
  if (profile) ["#navAvatar", "#portraitImg"].forEach((s) => { $(s).src = profile; });

  works = (data.items || []).filter((i) => i && i.src).map((it, i) => {
    const w = { id: it.id || "w" + i, src: abs(it.src), title: it.title || "", sub: it.sub || "", category: (it.category || "other").toLowerCase(), w: it.w, h: it.h };
    w.el = makeCard(w, i);
    return w;
  });
  grid.removeAttribute("aria-busy");
  emptyNote.hidden = works.length > 0;
  buildFilters();
  updateCount();
  layout(true);
}

/* spotlight that follows the cursor over a card */
grid.addEventListener("mousemove", (e) => {
  const card = e.target.closest(".work");
  if (!card) return;
  const r = card.getBoundingClientRect();
  card.style.setProperty("--mx", e.clientX - r.left + "px");
  card.style.setProperty("--my", e.clientY - r.top + "px");
});

/* ---------- lightbox ---------- */
const box = $("#imagePopup"), boxImg = $("#popupImg");
let list = [], pos = 0, lastFocus = null;

function show(p) {
  pos = (p + list.length) % list.length;
  const w = list[pos];
  boxImg.style.animation = "none"; void boxImg.offsetWidth; boxImg.style.animation = "";
  boxImg.src = w.src; boxImg.alt = w.title || "";
  $("#popupCat").textContent = label(w.category);
  $("#popupTitle").textContent = w.title || "";
  $("#popupSub").textContent = w.sub || "";
  $("#popupCount").textContent = `${String(pos + 1).padStart(2, "0")} / ${String(list.length).padStart(2, "0")}`;
  $("#popupPrev").hidden = $("#popupNext").hidden = list.length < 2;
  [list[(pos + 1) % list.length], list[(pos - 1 + list.length) % list.length]].forEach((n) => { new Image().src = n.src; });
}
function openBox(id) {
  list = visible();
  const start = list.findIndex((w) => w.id === id);
  lastFocus = document.activeElement;
  box.hidden = false; document.body.classList.add("no-scroll");
  show(Math.max(0, start));
  $("#closePopup").focus();
}
function closeBox() {
  box.hidden = true; boxImg.removeAttribute("src");
  document.body.classList.remove("no-scroll");
  lastFocus?.focus?.();
}
grid.addEventListener("click", (e) => { const b = e.target.closest(".work-btn"); if (b) openBox(b.dataset.id); });
$("#closePopup").addEventListener("click", closeBox);
$("#popupPrev").addEventListener("click", () => show(pos - 1));
$("#popupNext").addEventListener("click", () => show(pos + 1));
box.addEventListener("click", (e) => { if (e.target === box) closeBox(); });
document.addEventListener("keydown", (e) => {
  if (box.hidden) return;
  if (e.key === "Escape") closeBox();
  if (e.key === "ArrowLeft") show(pos - 1);
  if (e.key === "ArrowRight") show(pos + 1);
});
let tx = null;
box.addEventListener("touchstart", (e) => { tx = e.touches[0].clientX; }, { passive: true });
box.addEventListener("touchend", (e) => {
  if (tx === null || list.length < 2) return;
  const dx = e.changedTouches[0].clientX - tx;
  if (Math.abs(dx) > 50) show(pos + (dx < 0 ? 1 : -1));
  tx = null;
});

loadPortfolio().then(render);
