"use strict";
const $ = (selector, root = document) => root.querySelector(selector);
const loginPanel = $("#loginPanel"), editor = $("#editor"), itemsElement = $("#items");
const loginStatus = $("#loginStatus"), editorStatus = $("#editorStatus");
let portfolio = { profile: "assets/images/profile.jpg", items: [] };
let busy = false;
function status(element, message, kind = "") { element.textContent = message; element.className = `status ${kind}`.trim(); }
async function api(path, options = {}) {
  const response = await fetch(`/api/${path}`, { credentials: "same-origin", cache: "no-store", ...options, headers: { ...(options.body ? { "Content-Type": "application/json" } : {}), ...options.headers } });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}
async function loadData() {
  try { portfolio = await api("portfolio"); }
  catch (_) { const response = await fetch("../content/portfolio.json", { cache: "no-store" }); portfolio = response.ok ? await response.json() : { profile: "../assets/images/profile.jpg", items: [] }; }
  if (!portfolio.profile) portfolio.profile = "../assets/images/profile.jpg";
  portfolio.items ||= [];
  render(); loginPanel.hidden = true; editor.hidden = false;
}
function makeInput(label, value, onChange) {
  const wrap = document.createElement("div"), title = document.createElement("label"), input = document.createElement("input");
  title.textContent = label; input.type = "text"; input.value = value || ""; input.addEventListener("input", () => onChange(input.value)); wrap.append(title, input); return wrap;
}
function render() {
  $("#profilePreview").src = portfolio.profile;
  itemsElement.replaceChildren();
  portfolio.items.forEach((item, index) => {
    const card = document.createElement("article"); card.className = "item";
    const image = document.createElement("img"); image.src = item.src; image.alt = item.title || "Portfolio image";
    const fields = document.createElement("div"); fields.className = "item-fields";
    fields.append(makeInput("Title", item.title, (value) => { item.title = value; }));
    fields.append(makeInput("Category (e.g. flyers, logos, branding)", item.category, (value) => { item.category = value.toLowerCase().trim() || "other"; }));
    const tools = document.createElement("div"); tools.className = "item-tools";
    const move = (delta) => { const target = index + delta; if (target >= 0 && target < portfolio.items.length) { [portfolio.items[index], portfolio.items[target]] = [portfolio.items[target], portfolio.items[index]]; render(); } };
    const up = document.createElement("button"); up.type = "button"; up.textContent = "↑ Move up"; up.disabled = index === 0; up.addEventListener("click", () => move(-1));
    const down = document.createElement("button"); down.type = "button"; down.textContent = "↓ Move down"; down.disabled = index === portfolio.items.length - 1; down.addEventListener("click", () => move(1));
    const replaceLabel = document.createElement("label"); replaceLabel.textContent = "Replace image"; const file = document.createElement("input"); file.type = "file"; file.accept = "image/jpeg,image/png,image/webp"; file.addEventListener("change", async () => { if (!file.files[0]) return; try { status(editorStatus, "Uploading replacement…"); item.src = await upload(file.files[0]); render(); status(editorStatus, "Image ready. Remember to save changes.", "success"); } catch (error) { status(editorStatus, error.message, "error"); } }); replaceLabel.append(file);
    const remove = document.createElement("button"); remove.type = "button"; remove.textContent = "Remove"; remove.className = "remove"; remove.addEventListener("click", () => { portfolio.items.splice(index, 1); render(); });
    tools.append(up, down, replaceLabel, remove); fields.append(tools); card.append(image, fields); itemsElement.append(card);
  });
}
function resizeImage(file) {
  return new Promise((resolve, reject) => {
    if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) return reject(new Error("Choose a JPG, PNG, or WebP image."));
    if (file.size > 20 * 1024 * 1024) return reject(new Error("Choose an image smaller than 20 MB."));
    const url = URL.createObjectURL(file), image = new Image();
    image.onload = () => { URL.revokeObjectURL(url); const scale = Math.min(1, 1600 / Math.max(image.naturalWidth, image.naturalHeight)); const canvas = document.createElement("canvas"); canvas.width = Math.max(1, Math.round(image.naturalWidth * scale)); canvas.height = Math.max(1, Math.round(image.naturalHeight * scale)); const context = canvas.getContext("2d"); context.fillStyle = "#fff"; context.fillRect(0, 0, canvas.width, canvas.height); context.drawImage(image, 0, 0, canvas.width, canvas.height); canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("Could not convert the image.")), "image/jpeg", .86); };
    image.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Could not open that image.")); }; image.src = url;
  });
}
async function upload(file) {
  const blob = await resizeImage(file); const data = await new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(",")[1]); reader.onerror = reject; reader.readAsDataURL(blob); });
  return (await api("image", { method: "POST", body: JSON.stringify({ contentType: "image/jpeg", data }) })).src;
}
$("#loginForm").addEventListener("submit", async (event) => {
  event.preventDefault(); status(loginStatus, "Signing in…");
  try { await api("login", { method: "POST", body: JSON.stringify({ passcode: $("#passcode").value }) }); $("#passcode").value = ""; await loadData(); }
  catch (error) { status(loginStatus, error.message, "error"); }
});
$("#addImages").addEventListener("click", () => $("#newImages").click());
$("#newImages").addEventListener("change", async (event) => {
  const files = [...event.target.files]; if (!files.length) return;
  status(editorStatus, `Adding ${files.length} image(s)…`);
  try { for (const file of files) { const src = await upload(file); portfolio.items.push({ src, title: file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " "), category: "other" }); } render(); status(editorStatus, "Images added. Remember to save changes.", "success"); }
  catch (error) { status(editorStatus, error.message, "error"); }
  event.target.value = "";
});
$("#profileFile").addEventListener("change", async (event) => { if (!event.target.files[0]) return; try { status(editorStatus, "Uploading profile photo…"); portfolio.profile = await upload(event.target.files[0]); render(); status(editorStatus, "Profile photo ready. Remember to save changes.", "success"); } catch (error) { status(editorStatus, error.message, "error"); } event.target.value = ""; });
$("#save").addEventListener("click", async () => { if (busy) return; busy = true; $("#save").disabled = true; status(editorStatus, "Saving changes…"); try { await api("save", { method: "POST", body: JSON.stringify(portfolio) }); status(editorStatus, "Saved! Your portfolio is updated.", "success"); } catch (error) { status(editorStatus, error.message, "error"); } finally { busy = false; $("#save").disabled = false; } });
$("#reset").addEventListener("click", async () => { if (!confirm("Reset all edits and restore the original portfolio?")) return; try { await api("reset", { method: "POST", body: "{}" }); await loadData(); status(editorStatus, "Restored the original portfolio.", "success"); } catch (error) { status(editorStatus, error.message, "error"); } });
$("#logout").addEventListener("click", async () => { try { await api("logout", { method: "POST", body: "{}" }); } catch (_) {} editor.hidden = true; loginPanel.hidden = false; status(loginStatus, "You have been logged out."); });
