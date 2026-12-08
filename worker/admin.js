/* Owner-only routes: set the first password (/start), sign in, read notes,
   record donations and open their slips, manage gallery photos and site
   settings. The shop details and page wording have their own routes in content.js. */

import {
  cleanText,
  clientKey,
  deviceCookie,
  endSession,
  enforceRateLimit,
  HttpError,
  imageResponse,
  insertImageStatement,
  isAcceptablePassword,
  isSignedIn,
  knownDeviceOf,
  LIMITS,
  listDonations,
  loadPasswordRecord,
  loadSettings,
  makePasswordRecord,
  noteCountRefreshStatement,
  nowIso,
  ok,
  parseDay,
  parseInteger,
  passwordMatches,
  readForm,
  readImage,
  readJson,
  sessionCookie,
  startSession,
  storeFirstPassword,
} from "./lib.js";

const NOTE_STATUSES = new Set(["new", "printed"]);
const ID_RULE = { field: "id", min: 1, max: Number.MAX_SAFE_INTEGER };

/* ---------- session ---------- */

/** Signs the owner in and marks the browser as hers: the password was just typed, at sign-in or at /start. */
async function signedInAnswer(db, record, url, nowSeconds, status = 200) {
  const token = await startSession(db, record, nowSeconds);
  const response = ok({ signedIn: true }, { status, headers: { "Set-Cookie": sessionCookie(token, LIMITS.sessionSeconds, url) } });
  response.headers.append("Set-Cookie", await deviceCookie(record, url));
  return response;
}

/**
 * A browser the owner signed in on before has its own allowance. Anyone else
 * counts per address and against one shared ceiling, which guessing spread
 * over many addresses can fill, but only for browsers the owner never used.
 */
async function enforceLoginLimits(request, db, record, nowSeconds) {
  const window = { limit: LIMITS.loginsPerWindow, windowSeconds: LIMITS.loginsWindowSeconds, nowSeconds };
  const device = await knownDeviceOf(request, record);
  if (device !== null) {
    await enforceRateLimit(db, { ...window, bucket: `login:device:${device}` });
    return;
  }
  await enforceRateLimit(db, { ...window, bucket: `login:${await clientKey(request, db)}` });
  await enforceRateLimit(db, { ...window, bucket: "login:everyone", limit: LIMITS.loginsGlobalPerWindow });
}

/**
 * /start: the first password, once. Anyone may call this until a password is
 * stored; after that it only ever answers already_set and never hashes anything.
 */
async function setup({ request, db, url, nowSeconds }) {
  if ((await loadPasswordRecord(db)) !== null) throw new HttpError(409, "already_set");
  const body = await readJson(request);
  if (!isAcceptablePassword(body.password)) throw new HttpError(400, "invalid_password");
  const record = await makePasswordRecord(body.password);
  if (!(await storeFirstPassword(db, record))) throw new HttpError(409, "already_set");
  return signedInAnswer(db, record, url, nowSeconds, 201);
}

async function login({ request, db, url, nowSeconds }) {
  const record = await loadPasswordRecord(db);
  if (!record) throw new HttpError(503, "admin_not_configured");
  await enforceLoginLimits(request, db, record, nowSeconds);

  const body = await readJson(request);
  if (!(await passwordMatches(record, body.password))) {
    throw new HttpError(401, "wrong_password");
  }
  return signedInAnswer(db, record, url, nowSeconds);
}

async function logout({ request, db, url }) {
  await endSession(request, db);
  return ok({ signedIn: false }, { headers: { "Set-Cookie": sessionCookie("", 0, url) } });
}

async function session({ request, db, nowSeconds }) {
  const [signedIn, record] = await Promise.all([isSignedIn(request, db, nowSeconds), loadPasswordRecord(db)]);
  return ok({ signedIn, configured: record !== null });
}

/* ---------- notes ---------- */

async function listNotes({ db, url }) {
  const status = url.searchParams.get("status");
  const beforeParam = url.searchParams.get("before");
  const filtered = NOTE_STATUSES.has(status);
  // Paging by "older than the last note shown" stays correct when new notes arrive.
  const conditions = [
    ...(filtered ? [{ sql: "status = ?", value: status }] : []),
    ...(beforeParam === null ? [] : [{ sql: "id < ?", value: parseInteger(beforeParam, { ...ID_RULE, field: "before" }) }]),
  ];
  const where = conditions.length > 0 ? `WHERE ${conditions.map((condition) => condition.sql).join(" AND ")}` : "";

  const [page, counts] = await Promise.all([
    db
      .prepare(`SELECT id, message, name, lang, status, created_at FROM notes ${where} ORDER BY id DESC LIMIT ?`)
      .bind(...conditions.map((condition) => condition.value), LIMITS.notesPageSize)
      .all(),
    db.prepare("SELECT status, COUNT(*) AS total FROM notes GROUP BY status").all(),
  ]);

  const byStatus = Object.fromEntries(counts.results.map((row) => [row.status, Number(row.total)]));
  const totals = { new: byStatus.new ?? 0, printed: byStatus.printed ?? 0 };

  return ok({
    notes: page.results.map((row) => ({
      id: row.id,
      message: row.message,
      name: row.name,
      lang: row.lang,
      status: row.status,
      createdAt: row.created_at,
    })),
    total: filtered ? totals[status] : totals.new + totals.printed,
    counts: totals,
    pageSize: LIMITS.notesPageSize,
  });
}

async function markPrinted({ request, db }) {
  const body = await readJson(request);
  // Only the notes the owner actually had on screen (oldest shown to newest shown).
  const fromId = parseInteger(body.fromId, { ...ID_RULE, field: "fromId" });
  const upToId = parseInteger(body.upToId, { ...ID_RULE, field: "upToId" });
  if (fromId > upToId) throw new HttpError(400, "invalid_fromId");
  const result = await db
    .prepare("UPDATE notes SET status = 'printed' WHERE status = 'new' AND id BETWEEN ? AND ?")
    .bind(fromId, upToId)
    .run();
  return ok({ changed: result.meta.changes });
}

async function updateNote({ request, db, params }) {
  const id = parseInteger(params[0], ID_RULE);
  const body = await readJson(request);
  if (!NOTE_STATUSES.has(body.status)) throw new HttpError(400, "invalid_status");
  const result = await db.prepare("UPDATE notes SET status = ? WHERE id = ?").bind(body.status, id).run();
  if (result.meta.changes === 0) throw new HttpError(404, "not_found");
  return ok({ id, status: body.status });
}

async function deleteNote({ db, params }) {
  const id = parseInteger(params[0], ID_RULE);
  const [removed] = await db.batch([
    db.prepare("DELETE FROM notes WHERE id = ?").bind(id),
    noteCountRefreshStatement(db),
  ]);
  if (removed.meta.changes === 0) throw new HttpError(404, "not_found");
  return ok({ id });
}

/** Deletes every note the owner had on screen at once, e.g. after a burst of spam. */
async function deleteNotes({ request, db }) {
  const body = await readJson(request);
  const list = Array.isArray(body.ids) ? body.ids : [];
  if (list.length === 0 || list.length > LIMITS.notesDeleteMax) throw new HttpError(400, "invalid_ids");
  const ids = list.map((id) => parseInteger(id, { ...ID_RULE, field: "ids" }));
  // One bound value holding the whole list: D1 allows only 100 bound values per query.
  const [removed] = await db.batch([
    db.prepare("DELETE FROM notes WHERE id IN (SELECT value FROM json_each(?))").bind(JSON.stringify(ids)),
    noteCountRefreshStatement(db),
  ]);
  return ok({ changed: removed.meta.changes });
}

/* ---------- donations and photos ---------- */

async function createDonation({ request, db, nowSeconds }) {
  const form = await readForm(request);
  const date = parseDay(form.get("date"));
  const amount = parseInteger(form.get("amount"), { field: "amount", min: 1, max: LIMITS.amountMax });
  const proof = await readImage(form, "proof", { required: false });
  const createdAt = nowIso(nowSeconds);

  const insertDonation = db
    .prepare("INSERT INTO donations (donated_on, amount, image_id, created_at) VALUES (?, ?, ?, ?)")
    .bind(date, amount, proof ? proof.id : null, createdAt);
  await db.batch(proof ? [insertImageStatement(db, proof, createdAt), insertDonation] : [insertDonation]);

  return ok({ date, amount }, { status: 201 });
}

// The public page only learns whether a slip exists; the owner sees it here.
async function listDonationsWithSlips({ db }) {
  const { results } = await listDonations(db);
  return ok({
    donations: results.map((row) => ({
      id: row.id,
      date: row.donated_on,
      amount: row.amount,
      slipUrl: row.image_id ? `/api/admin/donations/${row.id}/slip` : null,
    })),
  });
}

async function getSlip({ db, params }) {
  const row = await db
    .prepare("SELECT images.mime, images.bytes FROM donations JOIN images ON images.id = donations.image_id WHERE donations.id = ?")
    .bind(parseInteger(params[0], ID_RULE))
    .first();
  if (!row) throw new HttpError(404, "not_found");
  // Kept out of every cache, so a slip never outlives its sign-in or its deletion.
  return imageResponse(row, "private, no-store");
}

async function createPhoto({ request, db, nowSeconds }) {
  const form = await readForm(request);
  const date = parseDay(form.get("date"));
  const captionTh = cleanText(form.get("captionTh"), { field: "captionTh", max: LIMITS.captionMax });
  const captionEn = cleanText(form.get("captionEn"), { field: "captionEn", max: LIMITS.captionMax });
  const image = await readImage(form, "image", { required: true });
  const createdAt = nowIso(nowSeconds);

  await db.batch([
    insertImageStatement(db, image, createdAt),
    db.prepare("INSERT INTO photos (taken_on, caption_th, caption_en, image_id, created_at) VALUES (?, ?, ?, ?, ?)")
      .bind(date, captionTh, captionEn, image.id, createdAt),
  ]);

  return ok({ date }, { status: 201 });
}

/** Deletes a row and the picture it points to in one transaction. */
function deleteWithImage(table) {
  return async ({ db, params }) => {
    const id = parseInteger(params[0], ID_RULE);
    const row = await db.prepare(`SELECT image_id FROM ${table} WHERE id = ?`).bind(id).first();
    if (!row) throw new HttpError(404, "not_found");

    const deleteRow = db.prepare(`DELETE FROM ${table} WHERE id = ?`).bind(id);
    const deleteImage = db.prepare("DELETE FROM images WHERE id = ?").bind(row.image_id);
    await db.batch(row.image_id ? [deleteRow, deleteImage] : [deleteRow]);
    return ok({ id });
  };
}

/* ---------- settings ---------- */

async function getSettings({ db }) {
  return ok(await loadSettings(db));
}

async function saveSettings({ request, db }) {
  const body = await readJson(request);
  const settings = {
    orphanageTh: cleanText(body.orphanageTh, { field: "orphanageTh", max: LIMITS.orphanageMax }),
    orphanageEn: cleanText(body.orphanageEn, { field: "orphanageEn", max: LIMITS.orphanageMax }),
    fundGoal: parseInteger(body.fundGoal, { field: "fundGoal", min: 0, max: LIMITS.fundGoalMax }),
    noteOffset: parseInteger(body.noteOffset, { field: "noteOffset", min: 0, max: LIMITS.noteOffsetMax }),
  };

  const upsert = db.prepare(
    "INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
  );
  await db.batch(Object.entries(settings).map(([key, value]) => upsert.bind(key, String(value))));
  return ok(settings);
}

export const adminRoutes = Object.freeze([
  { method: "POST", pattern: /^\/api\/setup$/, handler: setup },
  { method: "POST", pattern: /^\/api\/admin\/login$/, handler: login },
  { method: "POST", pattern: /^\/api\/admin\/logout$/, handler: logout },
  { method: "GET", pattern: /^\/api\/admin\/session$/, handler: session },
  { method: "GET", pattern: /^\/api\/admin\/notes$/, handler: listNotes, adminOnly: true },
  { method: "POST", pattern: /^\/api\/admin\/notes\/mark-printed$/, handler: markPrinted, adminOnly: true },
  { method: "POST", pattern: /^\/api\/admin\/notes\/delete$/, handler: deleteNotes, adminOnly: true },
  { method: "PATCH", pattern: /^\/api\/admin\/notes\/(\d{1,15})$/, handler: updateNote, adminOnly: true },
  { method: "DELETE", pattern: /^\/api\/admin\/notes\/(\d{1,15})$/, handler: deleteNote, adminOnly: true },
  { method: "GET", pattern: /^\/api\/admin\/donations$/, handler: listDonationsWithSlips, adminOnly: true },
  { method: "POST", pattern: /^\/api\/admin\/donations$/, handler: createDonation, adminOnly: true },
  { method: "GET", pattern: /^\/api\/admin\/donations\/(\d{1,15})\/slip$/, handler: getSlip, adminOnly: true },
  { method: "DELETE", pattern: /^\/api\/admin\/donations\/(\d{1,15})$/, handler: deleteWithImage("donations"), adminOnly: true },
  { method: "POST", pattern: /^\/api\/admin\/photos$/, handler: createPhoto, adminOnly: true },
  { method: "DELETE", pattern: /^\/api\/admin\/photos\/(\d{1,15})$/, handler: deleteWithImage("photos"), adminOnly: true },
  { method: "GET", pattern: /^\/api\/admin\/settings$/, handler: getSettings, adminOnly: true },
  { method: "PUT", pattern: /^\/api\/admin\/settings$/, handler: saveSettings, adminOnly: true },
]);
