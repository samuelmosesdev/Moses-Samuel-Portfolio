"use strict";
const $ = (selector) => document.querySelector(selector);
const CATEGORY_LABELS = { flyers: "Flyers", logos: "Logos", branding: "Branding", social: "Social Media", other: "Other" };
$("#year").textContent = new Date().getFullYear();
const roles = ["Graphic Designer", "Product Designer", "Visual Designer", "Brand Designer"];
let roleIndex = 0;
setInterval(() => { roleIndex = (roleIndex + 1) % roles.length; $("#roles").textContent = roles[roleIndex]; }, 2400);
const hamburger = $("#hamburger");
const navLinks = $("#navLinks");
hamburger.addEventListener("click", () => { const open = !navLinks.classList.contains("active"); navLinks.classList.toggle("active", open); hamburger.setAttribute("aria-expanded", String(open)); });
navLinks.addEventListener("click", (event) => { if (event.target.closest("a")) { navLinks.classList.remove("active"); hamburger.setAttribute("aria-expanded", "false"); } });
const navbar = $("#navbar");
window.addEventListener("scroll", () => navbar.classList.toggle("scrolled", window.scrollY > 10), { passive: true });

async function getJSON(url) {
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Request failed: ${response.status}`);
  return response.json();
}
async function loadPortfolio() {
  try { const saved = await getJSON("/api/portfolio"); if (Array.isArray(saved.items)) return saved; } catch (_) { /* No edits saved yet, or opened outside Netlify. */ }
  try { return await getJSON("content/portfolio.json"); } catch (_) { return { items: [] }; }
}
const grid = $("#portfolioGrid");
const filters = $("#filters");
const emptyNote = $("#emptyNote");
let works = [];
let activeFilter = "all";
function render(data) {
  works = (data.items || []).filter((item) => item && item.src);
  if (data.profile) { $("#navAvatar").src = data.profile; $("#aboutPhoto").src = data.profile; }
  grid.replaceChildren();
  emptyNote.hidden = works.length > 0;
  works.forEach((work, index) => {
    const figure = document.createElement("figure"); figure.className = "work"; figure.dataset.category = work.category || "other";
    const button = document.createElement("button"); button.type = "button"; button.className = "work-btn"; button.dataset.index = index; button.setAttribute("aria-label", `View ${work.title || "design"} larger`);
    const image = document.createElement("img"); image.src = work.src; image.alt = work.title || "Design by Moses Samuel"; image.loading = index < 4 ? "eager" : "lazy"; image.decoding = "async";
    button.append(image); figure.append(button);
    if (work.title) { const caption = document.createElement("figcaption"); caption.textContent = work.title; figure.append(caption); }
    grid.append(figure);
  });
  buildFilters();
}
function buildFilters() {
  const categories = [...new Set(works.map((work) => work.category || "other"))]; filters.replaceChildren();
  if (categories.length < 2) { filters.hidden = true; return; }
  filters.hidden = false;
  [["all", "All"], ...categories.map((category) => [category, CATEGORY_LABELS[category] || category])].forEach(([key, label]) => {
    const button = document.createElement("button"); button.type = "button"; button.textContent = label; button.dataset.filter = key; button.className = key === activeFilter ? "active" : ""; button.setAttribute("aria-pressed", String(key === activeFilter)); filters.append(button);
  });
}
filters.addEventListener("click", (event) => {
  const button = event.target.closest("button[data-filter]"); if (!button) return;
  activeFilter = button.dataset.filter;
  filters.querySelectorAll("button").forEach((item) => { const active = item === button; item.classList.toggle("active", active); item.setAttribute("aria-pressed", String(active)); });
  grid.querySelectorAll(".work").forEach((figure) => { figure.hidden = !(activeFilter === "all" || figure.dataset.category === activeFilter); });
});
const popup = $("#imagePopup"); const popupImg = $("#popupImg"); const popupCaption = $("#popupCaption");
let visibleList = []; let cursor = 0; let lastFocus = null;
function showAt(position) {
  if (!visibleList.length) return;
  cursor = (position + visibleList.length) % visibleList.length; const work = works[visibleList[cursor]];
  popupImg.src = work.src; popupImg.alt = work.title || ""; popupCaption.textContent = work.title || "";
  const multi = visibleList.length > 1; $("#popupPrev").hidden = $("#popupNext").hidden = !multi;
}
function openPopup(index) {
  visibleList = [...grid.querySelectorAll(".work")].filter((figure) => !figure.hidden).map((figure) => Number(figure.querySelector(".work-btn").dataset.index));
  lastFocus = document.activeElement; popup.hidden = false; document.body.classList.add("no-scroll"); showAt(Math.max(0, visibleList.indexOf(index))); $("#closePopup").focus();
}
function closePopup() { popup.hidden = true; popupImg.removeAttribute("src"); document.body.classList.remove("no-scroll"); if (lastFocus) lastFocus.focus(); }
grid.addEventListener("click", (event) => { const button = event.target.closest(".work-btn"); if (button) openPopup(Number(button.dataset.index)); });
$("#closePopup").addEventListener("click", closePopup); $("#popupPrev").addEventListener("click", () => showAt(cursor - 1)); $("#popupNext").addEventListener("click", () => showAt(cursor + 1));
popup.addEventListener("click", (event) => { if (event.target === popup) closePopup(); });
document.addEventListener("keydown", (event) => { if (popup.hidden) return; if (event.key === "Escape") closePopup(); if (event.key === "ArrowLeft") showAt(cursor - 1); if (event.key === "ArrowRight") showAt(cursor + 1); });
loadPortfolio().then(render);
