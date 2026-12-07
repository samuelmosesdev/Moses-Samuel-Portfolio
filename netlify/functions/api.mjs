import { getStore } from "@netlify/blobs";
import { createHmac, timingSafeEqual, randomUUID } from "node:crypto";

const COOKIE = "mos_admin_session";
const SESSION_SECONDS = 8 * 60 * 60;
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);
const store = getStore("mos-portfolio");

function reply(statusCode, payload, headers = {}) {
  return {
    statusCode,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers },
    body: JSON.stringify(payload)
  };
}

function secret() {
  return process.env.ADMIN_PASSCODE || "";
}

function constantTimeEqual(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function sign(value) {
  return createHmac("sha256", secret()).update(value).digest("base64url");
}

function createSession() {
  const payload = Buffer.from(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

function validSession(event) {
  const cookieHeader = event.headers?.cookie || event.headers?.Cookie || "";
  const token = cookieHeader.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
  if (!token || !secret()) return false;
  const [payload, signature] = token.split(".");
  if (!payload || !signature || !constantTimeEqual(signature, sign(payload))) return false;
  try { return JSON.parse(Buffer.from(payload, "base64url").toString()).exp > Date.now() / 1000; }
  catch { return false; }
}

function route(event) {
  const path = new URL(event.rawUrl || `https://local${event.path || "/"}`).pathname;
  const parts = path.split("/").filter(Boolean);
  return parts.at(-1) || "";
}

function parseBody(event) {
  if (!event.body) return {};
  return JSON.parse(event.isBase64Encoded ? Buffer.from(event.body, "base64").toString("utf8") : event.body);
}

async function login(event) {
  if (!secret()) return reply(503, { error: "The manager is not configured. Set ADMIN_PASSCODE in Netlify and redeploy." });
  const body = parseBody(event);
  const ip = event.headers?.["x-nf-client-connection-ip"] || event.headers?.["x-forwarded-for"]?.split(",")[0] || "unknown";
  const key = `login-attempts/${Buffer.from(ip).toString("base64url")}`;
  const now = Date.now();
  const attempts = await store.get(key, { type: "json" }).catch(() => null);
  if (attempts && now - attempts.started < 10 * 60 * 1000 && attempts.count >= 8) {
    return reply(429, { error: "Too many incorrect attempts. Please wait 10 minutes before trying again." });
  }
  if (!constantTimeEqual(String(body.passcode || ""), secret())) {
    const next = attempts && now - attempts.started < 10 * 60 * 1000 ? { started: attempts.started, count: attempts.count + 1 } : { started: now, count: 1 };
    await store.setJSON(key, next);
    return reply(401, { error: "That passcode is not correct." });
  }
  await store.delete(key).catch(() => {});
  return reply(200, { ok: true }, { "Set-Cookie": `${COOKIE}=${createSession()}; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=${SESSION_SECONDS}` });
}

export default async function handler(event) {
  try {
    const method = event.httpMethod || "GET";
    const endpoint = route(event);
    if (method === "OPTIONS") return reply(204, {});

    if (endpoint === "login" && method === "POST") return await login(event);
    if (endpoint === "portfolio" && method === "GET") {
      const saved = await store.get("portfolio", { type: "json" });
      return saved ? reply(200, saved) : reply(404, { error: "No saved portfolio yet." });
    }
    if (endpoint === "image" && method === "GET") {
      const url = new URL(event.rawUrl);
      const key = url.searchParams.get("key") || "";
      if (!/^images\/[a-f0-9-]{36}$/.test(key)) return reply(400, { error: "Invalid image key." });
      const image = await store.get(key, { type: "arrayBuffer" });
      if (!image) return reply(404, { error: "Image not found." });
      const metadata = await store.getMetadata(key);
      return { statusCode: 200, headers: { "Content-Type": metadata?.metadata?.contentType || "image/jpeg", "Cache-Control": "public, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff" }, body: Buffer.from(image).toString("base64"), isBase64Encoded: true };
    }

    if (!validSession(event)) return reply(401, { error: "Please log in again to continue." });
    if (endpoint === "logout" && method === "POST") {
      return reply(200, { ok: true }, { "Set-Cookie": `${COOKIE}=; HttpOnly; Secure; SameSite=Strict; Path=/api; Max-Age=0` });
    }
    if (endpoint === "image" && method === "POST") {
      const body = parseBody(event);
      if (!ALLOWED_TYPES.has(body.contentType) || typeof body.data !== "string") return reply(400, { error: "Choose a JPG, PNG, or WebP image." });
      const bytes = Buffer.from(body.data, "base64");
      if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) return reply(413, { error: "Images must be smaller than 8 MB." });
      const key = `images/${randomUUID()}`;
      await store.set(key, bytes, { metadata: { contentType: body.contentType } });
      return reply(200, { src: `/api/image?key=${encodeURIComponent(key)}` });
    }
    if (endpoint === "save" && method === "POST") {
      const body = parseBody(event);
      if (!body || !Array.isArray(body.items) || body.items.length > 100) return reply(400, { error: "Portfolio data is invalid." });
      if (body.profile && typeof body.profile !== "string") return reply(400, { error: "Profile image is invalid." });
      const cleanItems = body.items.map((item) => ({
        src: String(item.src || "").slice(0, 1000),
        title: String(item.title || "").slice(0, 120),
        category: String(item.category || "other").slice(0, 40)
      })).filter((item) => item.src && !item.src.startsWith("data:"));
      const portfolio = { profile: body.profile || "assets/images/profile.jpg", items: cleanItems };
      await store.setJSON("portfolio", portfolio);
      return reply(200, { ok: true });
    }
    if (endpoint === "reset" && method === "POST") {
      await store.delete("portfolio");
      return reply(200, { ok: true });
    }
    return reply(404, { error: "Not found." });
  } catch (error) {
    console.error("Portfolio API error:", error);
    return reply(500, { error: "The request could not be completed. Please try again." });
  }
}
