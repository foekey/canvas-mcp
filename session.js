import { chromium, request } from "playwright-core";
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";

const LOCAL = process.env.LOCALAPPDATA || "";
// Any Chromium browser works for sign-in; Brave is preferred, then Chrome, then Edge.
const BROWSER = [
  process.env.BROWSER_PATH,
  "C:\\Program Files\\BraveSoftware\\Brave-Browser\\Application\\brave.exe",
  join(LOCAL, "BraveSoftware\\Brave-Browser\\Application\\brave.exe"),
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  join(LOCAL, "Google\\Chrome\\Application\\chrome.exe"),
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
  "/Applications/Brave Browser.app/Contents/MacOS/Brave Browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/brave-browser", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge",
].find((p) => p && existsSync(p));

// Everything lives in one folder: a dedicated browser profile (the everyday browser locks its own), cookies, settings.
export const DIR = process.env.CANVAS_MCP_DIR || join(homedir(), ".canvas-mcp");
const PROFILE = join(DIR, "profile"), COOKIES = join(DIR, "cookies.json"), CONFIG = join(DIR, "config.json");

// shortcut: one-time move of a pre-3.0 sign-in, so auto-updated users stay signed in. Delete in 2027.
const OLD = join(homedir(), ".hull-mcp-profile");
if (!existsSync(DIR) && existsSync(OLD + ".cookies.json")) {
  try {
    mkdirSync(DIR, { recursive: true });
    renameSync(OLD + ".cookies.json", COOKIES);
    if (existsSync(OLD)) renameSync(OLD, PROFILE);
    writeFileSync(CONFIG, JSON.stringify({ canvas: "https://canvas.hull.ac.uk", panopto: "https://uoh.cloud.panopto.eu" }));
  } catch { /* keep going: worst case the user signs in again */ }
}

let saved = {};
try { saved = JSON.parse(readFileSync(CONFIG, "utf8")); } catch { /* first run */ }
const save = () => { mkdirSync(DIR, { recursive: true }); writeFileSync(CONFIG, JSON.stringify(saved, null, 2)); };
const origin = (u) => (u ? new URL(/^https?:\/\//.test(u) ? u : "https://" + u).origin : "");
export const canvasUrl = () => {
  const u = origin(process.env.CANVAS_URL || saved.canvas);
  if (!u) throw new Error("No school set yet. Call `login` with your school's name or Canvas address, e.g. school=\"University of Leeds\" or \"canvas.example.edu\".");
  return u;
};
export const panoptoUrl = () => origin(process.env.PANOPTO_URL || saved.panopto);

// Canvas's public school directory (the one the Canvas Student app uses to "find my school").
export async function findSchool(q) {
  q = q.trim();
  if (/^https?:\/\//.test(q) || (/\./.test(q) && !/\s/.test(q))) return { url: origin(q) };
  const r = await fetch(`https://canvas.instructure.com/api/v1/accounts/search?name=${encodeURIComponent(q)}&per_page=15`, { signal: AbortSignal.timeout(10_000) });
  const list = r.ok ? await r.json() : [];
  const exact = list.filter((s) => s.name.toLowerCase() === q.toLowerCase());
  if (exact.length === 1) return { url: origin(exact[0].domain), name: exact[0].name };
  return { matches: list.map((s) => `${s.name} | ${s.domain}`) };
}

// Normal calls are plain HTTP with saved cookies (no browser). The browser only starts to log in or refresh a lapsed session.
let api = null;
async function getApi() {
  if (api) return api;
  let cookies = [];
  try { cookies = JSON.parse(readFileSync(COOKIES, "utf8")); } catch { /* not logged in yet */ }
  const exp = Date.now() / 1000 + 14 * 864e3; // session cookies have no expiry; give them one
  api = await request.newContext({
    storageState: { cookies: cookies.map((k) => (k.expires > 0 ? k : { ...k, expires: exp })), origins: [] },
    extraHTTPHeaders: { Accept: "application/json" },
  });
  return api;
}
export const resetApi = async () => { await api?.dispose(); api = null; };

function launch(headless) {
  if (!BROWSER) throw new Error("No Brave/Chrome/Edge found. Set BROWSER_PATH to its executable.");
  return chromium.launchPersistentContext(PROFILE, { executablePath: BROWSER, headless, viewport: { width: 1280, height: 900 } });
}

// Brave restores last session's tabs, so keep exactly one tab and drop late arrivals.
async function soloTab(c) {
  const page = c.pages()[0] ?? (await c.newPage());
  const drop = (p) => { if (p !== page) p.close().catch(() => {}); };
  c.pages().forEach(drop);
  c.on("page", drop);
  return page;
}

// Microsoft's "pick an account" screen: the profile only ever holds the school account, so pick it.
const pickAccount = (p) =>
  p.url().includes("login.microsoftonline.com") && p.locator('[data-test-id*="@"]').first().click({ timeout: 1500 }).catch(() => {});

async function canvasSignedIn(c) {
  const r = await c.request.get(canvasUrl() + "/api/v1/users/self", { headers: { Accept: "application/json" } });
  return r.ok() ? (await r.json()).name : null;
}
const get = async (c, path) => {
  const r = await c.request.get(canvasUrl() + "/api/v1" + path, { headers: { Accept: "application/json" } });
  return r.ok() ? r.json() : null;
};

// Panopto signs you in through the course's LTI link, the same way clicking it in Canvas does. Works at any school.
async function findPanoptoTool(c) {
  if (saved.panoptoTool) return saved.panoptoTool;
  for (const course of (await get(c, "/users/self/favorites/courses?per_page=50")) || []) {
    const tab = ((await get(c, `/courses/${course.id}/tabs`)) || []).find((t) => t.type === "external" && /panopto/i.test(t.label));
    if (tab) return { course: course.id, tool: tab.id.replace("context_external_tool_", "") };
    // the tab may be called "Lecture Recordings"; the tool list (when students may read it) shows the real host
    const tool = ((await get(c, `/courses/${course.id}/external_tools?include_parents=true&per_page=100`)) || []).find((t) => /panopto/i.test(t.domain || t.url || ""));
    if (tool) return { course: course.id, tool: String(tool.id) };
  }
  return null;
}
async function signInPanopto(c, p, ms) {
  const tool = await findPanoptoTool(c);
  const starts = [];
  // the course's own tool page does the LTI launch in the browser; the API's sessionless_launch is teacher-only (403 for students)
  if (tool) starts.push(`${canvasUrl()}/courses/${tool.course}/external_tools/${tool.tool}?display=borderless`);
  if (panoptoUrl()) starts.push(panoptoUrl() + "/Panopto/Pages/Home.aspx"); // Panopto's own "Sign in" button, if the LTI route fails
  if (!starts.length) return "no Panopto in your courses";
  const end = Date.now() + ms;
  for (const [i, start] of starts.entries()) {
    await p.goto(start).catch(() => {});
    const until = i < starts.length - 1 ? Date.now() + ms / 2 : end;
    while (Date.now() < until) {
      const u = new URL(p.url());
      if (/panopto\./i.test(u.hostname) && !/Login\.aspx/i.test(u.pathname)) {
        const r = await c.request.post(u.origin + "/Panopto/Services/Data.svc/GetSessions", { data: { queryParameters: { maxResults: 1 } } }).catch(() => null);
        if (r && (r.headers()["content-type"] || "").includes("json")) {
          saved.panopto = u.origin;
          if (tool && i === 0 && starts[0] !== panoptoUrl() + "/Panopto/Pages/Home.aspx") saved.panoptoTool = tool;
          save();
          return "ok";
        }
      }
      if (/Login\.aspx/i.test(u.pathname)) await p.getByText("Sign in", { exact: true }).first().click({ timeout: 1500 }).catch(() => {});
      await pickAccount(p);
      await p.waitForTimeout(1500).catch(() => {});
    }
  }
  return "NOT signed in, run login again";
}

let reauthing = null; // one refresh at a time, shared by parallel calls
let loggingIn = null; // two browsers on one profile would pop an extra window, so login and refresh never overlap
function reauth(panoptoToo) {
  if (loggingIn) return loggingIn;
  return (reauthing ??= (async () => {
    const c = await launch(true);
    try {
      const p = await soloTab(c);
      await p.goto(canvasUrl());
      const until = Date.now() + 60_000;
      while (Date.now() < until && !(p.url().startsWith(canvasUrl()) && (await canvasSignedIn(c)))) {
        await pickAccount(p);
        await p.waitForTimeout(1500).catch(() => {});
      }
      if (!(await canvasSignedIn(c))) throw new Error("Session expired and needs a password. Run the `login` tool.");
      if (panoptoToo) await signInPanopto(c, p, 60_000);
      mkdirSync(DIR, { recursive: true });
      writeFileSync(COOKIES, JSON.stringify(await c.cookies()));
    } finally { await c.close().catch(() => {}); reauthing = null; await resetApi(); }
  })());
}

const cache = new Map(); // url -> {t, v}
// Canvas REST call; follows Link rel=next; cached for ttl ms; refreshes the session once if it lapsed.
export async function canvas(path, { ttl = 60_000, all = true } = {}) {
  const base = canvasUrl();
  let url = path.startsWith("http") ? path : base + "/api/v1" + path;
  const key = url + all;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < ttl) return hit.v;
  const out = [];
  let retried = false;
  for (let i = 0; url && i < 50; i++) {
    const r = await (await getApi()).get(url);
    if (r.status() === 401 || !(r.headers()["content-type"] || "").includes("json")) {
      if (!existsSync(COOKIES)) throw new Error("Not signed in. Run the `login` tool.");
      if (retried) throw new Error("Not signed in. Run the `login` tool.");
      retried = true; await reauth(false); i--; continue;
    }
    if (!r.ok()) throw new Error(`Canvas ${r.status()} for ${url.replace(base, "")}`);
    const body = await r.json();
    if (!Array.isArray(body)) { cache.set(key, { t: Date.now(), v: body }); return body; }
    out.push(...body);
    url = all ? /<([^>]+)>;\s*rel="next"/.exec(r.headers().link || "")?.[1] : null;
  }
  cache.set(key, { t: Date.now(), v: out });
  return out;
}

// Raw bytes for a file download URL.
export async function download(url) {
  const r = await (await getApi()).get(url, { headers: { Accept: "*/*" } });
  if (!r.ok()) throw new Error(`Download failed (${r.status()}).`);
  return r.body();
}

// Panopto call; kind: "json" | "form".
export async function panopto(path, data, kind = "json") {
  if (!panoptoUrl()) throw new Error("Panopto isn't connected. Run `login` again (it finds Panopto through your courses), or set PANOPTO_URL.");
  const send = async () => {
    const r = await (await getApi()).post(panoptoUrl() + path, kind === "json" ? { data } : { form: data });
    return (r.headers()["content-type"] || "").includes("json") ? r.json() : null;
  };
  let out = await send();
  if (!out) { await reauth(true); out = await send(); }
  if (!out) throw new Error("Panopto session expired. Run the `login` tool.");
  return out;
}

export function login({ school } = {}) {
  return (loggingIn ??= (async () => {
    await reauthing?.catch(() => {});
    if (school) {
      const s = await findSchool(school);
      if (s.matches) return s.matches.length
        ? `Which one? Call login again with school set to the address:\n${s.matches.join("\n")}`
        : `No Canvas school called "${school}". Pass its Canvas address instead (the site you log in to, e.g. canvas.example.edu).`;
      if (s.url !== saved.canvas) saved = { canvas: s.url }; // new school: forget the old Panopto link
      save();
    }
    canvasUrl(); // throws a helpful message if no school is known
    return interactiveLogin();
  })().finally(() => { loggingIn = null; }));
}

async function interactiveLogin() {
  const c = await launch(false);
  try {
    const page = await soloTab(c);
    await page.goto(canvasUrl());
    const until = Date.now() + 5 * 60_000;
    while (Date.now() < until) {
      if (page.url().startsWith(canvasUrl())) {
        const name = await canvasSignedIn(c);
        if (name) {
          const pan = await signInPanopto(c, page, 2 * 60_000);
          mkdirSync(DIR, { recursive: true });
          writeFileSync(COOKIES, JSON.stringify(await c.cookies()));
          await resetApi();
          return `Signed in to ${canvasUrl()} as ${name}. Panopto: ${pan}${saved.panopto ? ` (${saved.panopto})` : ""}.`;
        }
      }
      await page.waitForTimeout(1500).catch(() => {});
    }
    throw new Error("Timed out waiting for sign-in (5 min).");
  } finally { await c.close().catch(() => {}); }
}
