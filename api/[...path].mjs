import { del, list, put } from "@vercel/blob";
import { createHandler } from "../netlify/functions/api.mjs";

const localLoginAttempts = new Map();

function blobToken() {
  const token = process.env.BLOB_READ_WRITE_TOKEN;
  if (!token) throw new Error("Connect a Vercel Blob store to enable the portfolio API.");
  return token;
}

function getLocalLoginAttempt(pathname) {
  const attempt = localLoginAttempts.get(pathname);
  if (attempt && Date.now() - attempt.started >= 10 * 60 * 1000) {
    localLoginAttempts.delete(pathname);
    return null;
  }
  return attempt || null;
}

async function findBlob(pathname) {
  const { blobs } = await list({ prefix: pathname, token: blobToken() });
  return blobs.find((blob) => blob.pathname === pathname) || null;
}

async function fetchBlob(pathname) {
  const blob = await findBlob(pathname);
  if (!blob) return null;
  const response = await fetch(blob.url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Could not read stored portfolio data (${response.status}).`);
  return { blob, response };
}

const store = {
  async get(pathname, { type } = {}) {
    if (!process.env.BLOB_READ_WRITE_TOKEN) {
      if (pathname === "portfolio") return null;
      if (pathname.startsWith("login-attempts/")) return getLocalLoginAttempt(pathname);
    }
    const stored = await fetchBlob(pathname);
    if (!stored) return null;
    if (type === "json") return stored.response.json();
    if (type === "arrayBuffer") return stored.response.arrayBuffer();
    return stored.response.text();
  },

  async getWithMetadata(pathname) {
    const stored = await fetchBlob(pathname);
    if (!stored) return null;
    return {
      data: await stored.response.arrayBuffer(),
      metadata: { contentType: stored.blob.contentType },
    };
  },

  async set(pathname, value, { metadata = {} } = {}) {
    await put(pathname, value, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: metadata.contentType || "application/octet-stream",
      token: blobToken(),
    });
  },

  async setJSON(pathname, value) {
    if (!process.env.BLOB_READ_WRITE_TOKEN && pathname.startsWith("login-attempts/")) {
      if (localLoginAttempts.size >= 1000 && !localLoginAttempts.has(pathname)) {
        localLoginAttempts.delete(localLoginAttempts.keys().next().value);
      }
      localLoginAttempts.set(pathname, value);
      return;
    }
    await this.set(pathname, JSON.stringify(value), {
      metadata: { contentType: "application/json; charset=utf-8" },
    });
  },

  async delete(pathname) {
    if (!process.env.BLOB_READ_WRITE_TOKEN && pathname.startsWith("login-attempts/")) {
      localLoginAttempts.delete(pathname);
      return;
    }
    const blob = await findBlob(pathname);
    if (blob) await del(blob.url, { token: blobToken() });
  },
};

const portfolioHandler = createHandler({
  getStore: () => store,
  getSecret: () => process.env.ADMIN_PASSCODE,
});

async function requestBody(req) {
  if (req.body !== undefined && req.body !== null) {
    if (Buffer.isBuffer(req.body) || req.body instanceof Uint8Array || typeof req.body === "string") {
      return Buffer.from(req.body);
    }
    return Buffer.from(JSON.stringify(req.body));
  }

  const chunks = [];
  for await (const chunk of req) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

export default async function handler(req, res) {
  const endpoint = new URL(req.url, "https://localhost").pathname.split("/").filter(Boolean).at(-1);
  const requiresBlob = (endpoint === "image" && ["GET", "POST"].includes(req.method))
    || (["save", "reset"].includes(endpoint) && req.method === "POST");
  if (requiresBlob && !process.env.BLOB_READ_WRITE_TOKEN) {
    res.statusCode = 503;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify({ error: "Connect a Vercel Blob store to save portfolio edits and uploaded images." }));
    return;
  }

  try {
    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (Array.isArray(value)) headers.set(name, value.join(", "));
      else if (value !== undefined) headers.set(name, value);
    }

    const protocol = headers.get("x-forwarded-proto")?.split(",")[0] || "https";
    const host = headers.get("x-forwarded-host") || headers.get("host") || "localhost";
    const init = { method: req.method, headers };
    if (!["GET", "HEAD"].includes(req.method)) init.body = await requestBody(req);
    const request = new Request(new URL(req.url, `${protocol}://${host}`), init);
    const response = await portfolioHandler(request, {
      ip: headers.get("x-forwarded-for")?.split(",")[0],
    });

    res.statusCode = response.status;
    response.headers.forEach((value, name) => {
      if (name !== "set-cookie") res.setHeader(name, value);
    });
    const cookies = response.headers.getSetCookie?.();
    if (cookies?.length) res.setHeader("Set-Cookie", cookies);
    else {
      const cookie = response.headers.get("set-cookie");
      if (cookie) res.setHeader("Set-Cookie", cookie);
    }
    res.end(Buffer.from(await response.arrayBuffer()));
  } catch (error) {
    console.error("Vercel portfolio API error:", error);
    res.statusCode = 500;
    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify({ error: "The request could not be completed. Please try again." }));
  }
}
