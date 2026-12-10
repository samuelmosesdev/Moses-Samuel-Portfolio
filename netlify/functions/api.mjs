// Portfolio API (Netlify Functions v2 + Netlify Blobs)
//
// Public:   GET  /api/portfolio   saved portfolio (404 if never edited)
//           GET  /api/image?key=  an uploaded image
// Session:  POST /api/login       { passcode }  -> sets a signed cookie (8 h)
//           GET  /api/session     200 if logged in, otherwise 401
//           POST /api/logout
// Admin:    POST /api/image       raw image bytes (or legacy JSON {contentType,data})
//           POST /api/save        { profile, items:[{id,src,title,sub,category,w,h}] }
//           POST /api/reset
//
// The passcode comes from the ADMIN_PASSCODE environment variable (Netlify dashboard).

import { getStore } from "@netlify/blobs";
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";

const COOKIE = "mos_admin_session";
const SESSION_SECONDS = 8 * 60 * 60;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_ITEMS = 150;
const MAX_ATTEMPTS = 8;
const LOCK_MS = 10 * 60 * 1000;
const KEY_RE = /^images\/[a-f0-9-]{36}$/;

const json = (status, payload, headers = {}) =>
  new Response(status === 204 ? null : JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
  });

function sniffImage(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return null;
}

const text = (v, max) => String(v ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const dim = (v) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n > 0 && n < 20000 ? n : undefined; };

// Image sources we accept: our own uploads or files that ship in /assets.
// Always stored with a leading slash and the key URL-encoded.
function cleanSrc(raw) {
  const s = String(raw || "").trim();
  if (s.startsWith("/api/image?") || s.startsWith("api/image?")) {
    const key = new URL(s.replace(/^(?!\/)/, "/"), "http://x").searchParams.get("key") || "";
    return KEY_RE.test(key) ? `/api/image?key=${encodeURIComponent(key)}` : null;
  }
  const path = s.replace(/^\/?/, "/");
  return /^\/assets\/[\w\-./ ]+$/.test(path) && !path.includes("..") ? path : null;
}
const keyOf = (src) => {
  if (typeof src !== "string" || !src.includes("/api/image?")) return null;
  const k = new URL(src, "http://x").searchParams.get("key");
  return k && KEY_RE.test(k) ? k : null;
};
const usedKeys = (m) => new Set([m?.profile, ...(m?.items || []).map((i) => i.src)].map(keyOf).filter(Boolean));

function sanitize(body) {
  if (!body || !Array.isArray(body.items)) throw new Error("Portfolio data is invalid.");
  if (body.items.length > MAX_ITEMS) throw new Error(`Too many items (max ${MAX_ITEMS}).`);
  const seen = new Set();
  const items = body.items.map((it, i) => {
    const src = cleanSrc(it?.src);
    if (!src) throw new Error(`Picture ${i + 1} has an invalid image.`);
    let id = text(it.id, 40).replace(/[^\w-]/g, "") || randomUUID().slice(0, 8);
    while (seen.has(id)) id += "x";
    seen.add(id);
    const out = {
      id, src,
      title: text(it.title, 120),
      sub: text(it.sub, 140),
      category: text(it.category, 40).toLowerCase().replace(/[^a-z0-9 &-]/g, "") || "other",
    };
    const w = dim(it.w), h = dim(it.h);
    if (w && h) { out.w = w; out.h = h; }
    return out;
  });
  return { profile: cleanSrc(body.profile) || "/assets/images/profile.jpg", items, updated: new Date().toISOString() };
}

export function createHandler({ getStore: store, getSecret }) {
  const secret = () => String(getSecret() || "").trim().replace(/^["']|["']$/g, "");
  const equal = (a, b) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };
  const sign = (v) => createHmac("sha256", secret()).update(v).digest("base64url");
  const newSession = () => {
    const p = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS })).toString("base64url");
    return `${p}.${sign(p)}`;
  };
  const flags = (req) => {
    const proto = req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "");
    return `HttpOnly; ${proto === "https" ? "Secure; " : ""}SameSite=Strict; Path=/api`;
  };
  const validSession = (req) => {
    const token = (req.headers.get("cookie") || "").split(";").map((s) => s.trim()).find((s) => s.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
    if (!token || !secret()) return false;
    const [p, sig] = token.split(".");
    if (!p || !sig || !equal(sig, sign(p))) return false;
    try { return JSON.parse(Buffer.from(p, "base64url").toString()).exp > Date.now() / 1000; } catch { return false; }
  };

  async function login(req, context) {
    if (!secret()) return json(503, { error: "The manager is not configured. Set ADMIN_PASSCODE in your hosting provider and redeploy." });
    let body = {};
    try { body = JSON.parse((await req.text()) || "{}"); } catch { /* empty */ }
    const ip = context?.ip || req.headers.get("x-nf-client-connection-ip") || req.headers.get("x-forwarded-for")?.split(",")[0] || "unknown";
    const key = `login-attempts/${createHmac("sha256", secret()).update(ip).digest("hex")}`;
    const now = Date.now();
    const s = store();
    const a = await s.get(key, { type: "json" }).catch(() => null);
    const locked = a && now - a.started < LOCK_MS;
    if (locked && a.count >= MAX_ATTEMPTS) return json(429, { error: "Too many incorrect attempts. Please wait 10 minutes before trying again." });
    if (!equal(String(body.passcode || "").trim(), secret())) {
      await s.setJSON(key, locked ? { started: a.started, count: a.count + 1 } : { started: now, count: 1 });
      return json(401, { error: "That passcode is not correct." });
    }
    await s.delete(key).catch(() => {});
    return json(200, { ok: true }, { "Set-Cookie": `${COOKIE}=${newSession()}; ${flags(req)}; Max-Age=${SESSION_SECONDS}` });
  }

  return async function handler(req, context) {
    try {
      const url = new URL(req.url);
      const endpoint = url.pathname.split("/").filter(Boolean).at(-1) || "";
      const m = req.method;
      if (m === "OPTIONS") return json(204, {});

      if (endpoint === "login" && m === "POST") return await login(req, context);

      if (endpoint === "portfolio" && m === "GET") {
        const saved = await store().get("portfolio", { type: "json" });
        return saved ? json(200, saved, { "Cache-Control": "public, max-age=0, must-revalidate" }) : json(404, { error: "No saved portfolio yet." });
      }

      if (endpoint === "image" && m === "GET") {
        const key = url.searchParams.get("key") || "";
        if (!KEY_RE.test(key)) return json(400, { error: "Invalid image key." });
        const img = await store().getWithMetadata(key, { type: "arrayBuffer" });
        if (!img?.data) return json(404, { error: "Image not found." });
        return new Response(img.data, { status: 200, headers: { "Content-Type": img.metadata?.contentType || "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" } });
      }

      if (!validSession(req)) return json(401, { error: "Please log in again to continue." });

      if (endpoint === "session" && m === "GET") return json(200, { ok: true });
      if (endpoint === "logout" && m === "POST") return json(200, { ok: true }, { "Set-Cookie": `${COOKIE}=; ${flags(req)}; Max-Age=0` });

      if (endpoint === "image" && m === "POST") {
        let bytes;
        if ((req.headers.get("content-type") || "").includes("application/json")) {   // legacy base64 form
          let b = {}; try { b = JSON.parse(await req.text()); } catch { /* empty */ }
          if (typeof b.data !== "string") return json(400, { error: "Choose a JPG, PNG, or WebP image." });
          bytes = Buffer.from(b.data, "base64");
        } else bytes = Buffer.from(await req.arrayBuffer());
        if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) return json(413, { error: "Images must be smaller than 5 MB." });
        const contentType = sniffImage(bytes);
        if (!contentType) return json(415, { error: "Choose a JPG, PNG, or WebP image." });
        const key = `images/${randomUUID()}`;
        await store().set(key, bytes, { metadata: { contentType } });
        return json(200, { src: `/api/image?key=${encodeURIComponent(key)}` });
      }

      if (endpoint === "save" && m === "POST") {
        let body; try { body = JSON.parse(await req.text()); } catch { return json(400, { error: "Portfolio data is invalid." }); }
        let portfolio; try { portfolio = sanitize(body); } catch (e) { return json(400, { error: e.message }); }
        const s = store();
        const previous = await s.get("portfolio", { type: "json" }).catch(() => null);
        await s.setJSON("portfolio", portfolio);
        const keep = usedKeys(portfolio);
        for (const k of usedKeys(previous)) if (!keep.has(k)) await s.delete(k).catch(() => {});   // tidy up replaced / removed pictures
        return json(200, { ok: true, portfolio });
      }

      if (endpoint === "reset" && m === "POST") {
        const s = store();
        const previous = await s.get("portfolio", { type: "json" }).catch(() => null);
        await s.delete("portfolio");
        for (const k of usedKeys(previous)) await s.delete(k).catch(() => {});
        return json(200, { ok: true });
      }

      return json(404, { error: "Not found." });
    } catch (error) {
      console.error("Portfolio API error:", error);
      return json(500, { error: "The request could not be completed. Please try again." });
    }
  };
}

const handler = createHandler({
  getStore: () => getStore("mos-portfolio"),
  getSecret: () => process.env.ADMIN_PASSCODE,
});

export default handler;
export const config = { path: "/api/*" };
