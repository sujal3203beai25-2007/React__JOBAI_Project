/**
 * JobAI API Client
 * Syllabus Concept: fetch API, async/await, Promises, HTTP verbs (GET/POST/PUT/PATCH/DELETE),
 * JSON serialisation, error handling, Bearer-token authentication.
 *
 * All requests go to /api/* — Vite proxies this to the Node + MySQL server (port 3001)
 * during development, and the same server serves the built app in production.
 */
const TOKEN_KEY = "jobai-token";

export class ApiError extends Error {
  constructor(message, status, network = false) {
    super(message);
    this.status = status;
    this.network = network;
  }
}

export const tokenStore = {
  get: () => {
    try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
  },
  set: (t) => {
    try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch { /* ignore */ }
  }
};

let onUnauthorized = null;
export const setUnauthorizedHandler = (fn) => { onUnauthorized = fn; };

async function request(method, path, body) {
  const headers = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers["Content-Type"] = "application/json";

  let res;
  try {
    const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "";

res = await fetch(`${API_BASE_URL}/api${path}`, {
  method,
  headers,
  body: body !== undefined ? JSON.stringify(body) : undefined
});
  } catch {
    throw new ApiError("Cannot reach the JobAI database server. Start it with `npm run dev`.", 0, true);
  }

  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }

  if (!res.ok) {
    if (res.status === 401 && token && onUnauthorized && !path.startsWith("/auth/")) onUnauthorized();
    throw new ApiError(data?.error || `Request failed (${res.status})`, res.status);
  }
  return data;
}

export const api = {
  get: (p) => request("GET", p),
  post: (p, b = {}) => request("POST", p, b),
  put: (p, b = {}) => request("PUT", p, b),
  patch: (p, b = {}) => request("PATCH", p, b),
  del: (p) => request("DELETE", p)
};

/** Fire-and-forget write with a console warning on failure (optimistic UI updates). */
export function background(promise, label = "sync") {
  promise.catch((e) => console.warn(`[JobAI ${label}]`, e.message));
}
