/* Chip City API (Cloudflare Worker).
   /api/* always comes here first (run_worker_first in wrangler.toml), so a
   picture opened in its own tab is answered here, not by the 404 page.
   Transfer slips show names and account details: this file only ever says
   whether a transfer has one. The owner opens slips through admin.js.
   Files that exist in /public are served by Cloudflare without this code; any
   other path that reaches it is handed back to the static files (404.html). */

import { adminRoutes } from "./admin.js";
import { contentRoutes, loadContent, publicContent } from "./content.js";
import {
  assertSameOrigin,
  cleanText,
  clientKey,
  enforceRateLimit,
  fail,
  HttpError,
  imageResponse,
  imageUrl,
  isSignedIn,
  LIMITS,
  listDonations,
  loadSettingsAndNoteCount,
  NOT_A_SLIP_SQL,
  noteAddedStatements,
  ok,
  readJson,
} from "./lib.js";

const SUPPORTED_LANGS = new Set(["th", "en"]);
const SAFE_METHODS = new Set(["GET", "HEAD"]);
const DAY_SECONDS = 24 * 60 * 60;
// One day: long enough to spare the database, short enough that a deleted
// photo stops being shown soon after.
const IMAGE_CACHE = "public, max-age=86400";
const MISSING_TABLE = /no such table/i;

// Declared async so a failure while preparing a query is reported the same way
// as a failure while running it.
const listPhotos = async (db) =>
  db.prepare("SELECT id, taken_on, caption_th, caption_en, image_id FROM photos ORDER BY taken_on DESC, id DESC").all();

async function getPublic({ db }) {
  const [{ settings, noteCount }, donations, photos, content] = await Promise.all([
    loadSettingsAndNoteCount(db),
    listDonations(db),
    listPhotos(db),
    loadContent(db),
  ]);

  return ok({
    settings: {
      orphanageTh: settings.orphanageTh,
      orphanageEn: settings.orphanageEn,
      fundGoal: settings.fundGoal,
    },
    noteCount,
    fundTotal: donations.results.reduce((sum, row) => sum + row.amount, 0),
    donations: donations.results.map((row) => ({
      id: row.id,
      date: row.donated_on,
      amount: row.amount,
      hasSlip: row.image_id !== null,
    })),
    photos: photos.results.map((row) => ({
      id: row.id,
      date: row.taken_on,
      captionTh: row.caption_th,
      captionEn: row.caption_en,
      imageUrl: imageUrl(row.image_id),
    })),
    // What the owner set on the admin page; the page falls back to content.js for the rest.
    content: publicContent(content),
  });
}

async function postNote({ request, db, nowSeconds }) {
  const body = await readJson(request);
  const message = cleanText(body.message, { field: "message", min: 1, max: LIMITS.noteMax, multiline: true });
  const name = cleanText(body.name, { field: "name", max: LIMITS.nameMax });
  const lang = SUPPORTED_LANGS.has(body.lang) ? body.lang : "th";

  const visitor = await clientKey(request, db);
  await enforceRateLimit(db, {
    bucket: `note:${visitor}`,
    limit: LIMITS.notesPerWindow,
    windowSeconds: LIMITS.notesWindowSeconds,
    nowSeconds,
  });
  // A day cap per visitor too, so one person cannot use up everyone's daily allowance.
  await enforceRateLimit(db, {
    bucket: `noteday:${visitor}`,
    limit: LIMITS.notesPerVisitorPerDay,
    windowSeconds: DAY_SECONDS,
    nowSeconds,
    code: "too_many_today",
  });
  await enforceRateLimit(db, {
    bucket: "note:everyone",
    limit: LIMITS.notesPerDay,
    windowSeconds: DAY_SECONDS,
    nowSeconds,
  });

  // The "website" field is hidden from people; only bots fill it in.
  // They get a normal-looking answer so they don't learn to avoid it.
  const isBot = typeof body.website === "string" && body.website.trim() !== "";
  if (!isBot) {
    const insertNote = db
      .prepare("INSERT INTO notes (message, name, lang, created_at) VALUES (?, ?, ?, ?)")
      .bind(message, name, lang, new Date(nowSeconds * 1000).toISOString());
    await db.batch(noteAddedStatements(db, insertNote));
  }

  const { noteCount } = await loadSettingsAndNoteCount(db);
  return ok({ noteCount }, { status: 201 });
}

async function getImage({ db, params }) {
  const row = await db.prepare(`SELECT mime, bytes FROM images WHERE id = ? AND ${NOT_A_SLIP_SQL}`).bind(params[0]).first();
  if (!row) throw new HttpError(404, "not_found");
  return imageResponse(row, IMAGE_CACHE);
}

const routes = Object.freeze([
  { method: "GET", pattern: /^\/api\/public$/, handler: getPublic },
  { method: "POST", pattern: /^\/api\/notes$/, handler: postNote },
  { method: "GET", pattern: /^\/api\/images\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/, handler: getImage },
  ...adminRoutes,
  ...contentRoutes,
]);

function findRoute(method, pathname) {
  const sameMethod = method === "HEAD" ? "GET" : method;
  const candidates = routes.filter((route) => route.pattern.test(pathname));
  if (candidates.length === 0) throw new HttpError(404, "not_found");
  const route = candidates.find((candidate) => candidate.method === sameMethod);
  if (!route) throw new HttpError(405, "method_not_allowed");
  return { route, params: pathname.match(route.pattern).slice(1) };
}

async function handleApi(request, env, url) {
  if (!env.DB) throw new HttpError(503, "db_not_configured");
  const { route, params } = findRoute(request.method, url.pathname);
  const nowSeconds = Math.floor(Date.now() / 1000);

  if (!SAFE_METHODS.has(request.method)) assertSameOrigin(request, url);
  if (route.adminOnly && !(await isSignedIn(request, env.DB, nowSeconds))) {
    throw new HttpError(401, "unauthorized");
  }
  return route.handler({ request, env, db: env.DB, url, params, nowSeconds });
}

export default {
  /** @param {Request} request @param {{ DB?: object, ASSETS: { fetch: Function } }} env */
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);

    try {
      return await handleApi(request, env, url);
    } catch (error) {
      if (error instanceof HttpError) return fail(error.status, error.code, error.headers);
      // The database exists but its tables were never created (schema.sql was not run).
      if (MISSING_TABLE.test(String(error?.message ?? ""))) return fail(503, "db_not_set_up");
      // Full details stay in the Cloudflare log; the visitor only sees a generic code.
      console.error("Unhandled API error", { path: url.pathname, method: request.method, error });
      return fail(500, "server_error");
    }
  },
};
