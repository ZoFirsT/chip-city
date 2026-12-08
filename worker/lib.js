/* Shared helpers for the Chip City API: responses, input checks,
   sessions and throttling. No route logic lives here. */

export const LIMITS = Object.freeze({
  noteMax: 300,
  nameMax: 40,
  captionMax: 120,
  orphanageMax: 80,
  amountMax: 10_000_000,
  fundGoalMax: 100_000_000,
  noteOffsetMax: 1_000_000,
  jsonMaxBytes: 10_000,
  imageMaxBytes: 1_500_000,
  uploadMaxBytes: 2_000_000,
  notesPageSize: 50,
  notesDeleteMax: 500,
  notesPerWindow: 20,
  notesWindowSeconds: 10 * 60,
  notesPerVisitorPerDay: 50, // roomy, because people on one Wi-Fi or phone network can share an address
  notesPerDay: 2_000,
  loginsPerWindow: 5,
  loginsWindowSeconds: 15 * 60,
  loginsGlobalPerWindow: 60,
  sessionSeconds: 7 * 24 * 60 * 60,
  deviceSeconds: 365 * 24 * 60 * 60, // how long a browser stays "one the owner signed in on"
  passwordMin: 10,
  passwordMax: 200,
});

export const SESSION_COOKIE = "cc_session";
const DAY_SECONDS = 24 * 60 * 60;
const CLEANUP_CHANCE = 0.02;

const API_HEADERS = Object.freeze({
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "same-origin",
});

/** An error that is safe to show to the caller as a short code. */
export class HttpError extends Error {
  /**
   * @param {number} status
   * @param {string} code
   * @param {Record<string, string>} [headers]
   */
  constructor(status, code, headers = {}) {
    super(code);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

/** @param {unknown} data @param {{ status?: number, headers?: Record<string,string> }} [init] */
export function ok(data, init = {}) {
  return new Response(JSON.stringify({ success: true, data, error: null }), {
    status: init.status ?? 200,
    headers: { ...API_HEADERS, ...init.headers },
  });
}

/** @param {number} status @param {string} code @param {Record<string,string>} [headers] */
export function fail(status, code, headers = {}) {
  return new Response(JSON.stringify({ success: false, data: null, error: code }), {
    status,
    headers: { ...API_HEADERS, ...headers },
  });
}

/* ---------- input checks ---------- */

// Everything below U+0020 except the line feed, DEL and the C1 block, plus the
// characters that flip text direction (they could scramble a printed note).
const CONTROL_CHARS = /[\u0000-\u0009\u000B-\u001F\u007F-\u009F\u202A-\u202E\u2066-\u2069]/g;

/**
 * Cleans one text field or throws invalid_<field>.
 * @param {unknown} value
 * @param {{ field: string, max: number, min?: number, multiline?: boolean }} rule
 * @returns {string}
 */
export function cleanText(value, { field, max, min = 0, multiline = false }) {
  if (value === undefined || value === null) {
    if (min === 0) return "";
    throw new HttpError(400, `invalid_${field}`);
  }
  if (typeof value !== "string") throw new HttpError(400, `invalid_${field}`);

  const unified = value.normalize("NFC").replace(/\r\n?/g, "\n").replace(CONTROL_CHARS, "");
  const shaped = multiline ? unified.replace(/\n{3,}/g, "\n\n") : unified.replace(/\n/g, " ");
  const text = shaped.trim();
  const length = [...text].length;
  if (length < min || length > max) throw new HttpError(400, `invalid_${field}`);
  return text;
}

/**
 * @param {unknown} value
 * @param {{ field: string, min: number, max: number }} rule
 * @returns {number}
 */
export function parseInteger(value, { field, min, max }) {
  const text = typeof value === "number" ? String(value) : value;
  if (typeof text !== "string" || !/^-?\d{1,15}$/.test(text.trim())) {
    throw new HttpError(400, `invalid_${field}`);
  }
  const number = Number(text.trim());
  if (number < min || number > max) throw new HttpError(400, `invalid_${field}`);
  return number;
}

/** Accepts only a real calendar day written as YYYY-MM-DD. */
export function parseDay(value, field = "date") {
  if (typeof value !== "string" || !/^20\d{2}-\d{2}-\d{2}$/.test(value)) {
    throw new HttpError(400, `invalid_${field}`);
  }
  const parsed = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, `invalid_${field}`);
  }
  return value;
}

/** Requests that change data must come from this site's own pages. */
export function assertSameOrigin(request, url) {
  if (request.headers.get("Origin") !== url.origin) throw new HttpError(403, "bad_origin");
}

/**
 * @param {Request} request
 * @param {{ maxBytes?: number }} [options]  larger only for the admin's wording and shop details
 * @returns {Promise<Record<string, unknown>>}
 */
export async function readJson(request, { maxBytes = LIMITS.jsonMaxBytes } = {}) {
  if (!(request.headers.get("Content-Type") ?? "").includes("application/json")) {
    throw new HttpError(415, "json_required");
  }
  // Refuse an announced oversize before spending time reading it.
  if (Number(request.headers.get("Content-Length") ?? 0) > maxBytes) {
    throw new HttpError(413, "payload_too_large");
  }
  const text = await request.text();
  if (text.length > maxBytes) throw new HttpError(413, "payload_too_large");
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new HttpError(400, "invalid_json");
  }
  if (parsed === null || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new HttpError(400, "invalid_json");
  }
  return parsed;
}

/** @returns {Promise<FormData>} */
export async function readForm(request) {
  if (!(request.headers.get("Content-Type") ?? "").includes("multipart/form-data")) {
    throw new HttpError(415, "form_required");
  }
  if (Number(request.headers.get("Content-Length") ?? 0) > LIMITS.uploadMaxBytes) {
    throw new HttpError(413, "image_too_large");
  }
  try {
    return await request.formData();
  } catch {
    throw new HttpError(400, "invalid_form");
  }
}

const IMAGE_SIGNATURES = Object.freeze([
  { mime: "image/jpeg", matches: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/png", matches: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  {
    mime: "image/webp",
    matches: (b) =>
      b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50,
  },
]);

/** Decides the picture type from its first bytes, never from what the upload claims. */
export function sniffImageMime(bytes) {
  return IMAGE_SIGNATURES.find((signature) => signature.matches(bytes))?.mime ?? null;
}

/**
 * @param {FormData} form
 * @param {string} field
 * @param {{ required: boolean }} options
 * @returns {Promise<{ id: string, mime: string, bytes: ArrayBuffer } | null>}
 */
export async function readImage(form, field, { required }) {
  const file = form.get(field);
  if (file === null || typeof file === "string" || file.size === 0) {
    if (required) throw new HttpError(400, "image_required");
    return null;
  }
  if (file.size > LIMITS.imageMaxBytes) throw new HttpError(413, "image_too_large");
  const bytes = await file.arrayBuffer();
  const mime = sniffImageMime(new Uint8Array(bytes));
  if (!mime) throw new HttpError(400, "invalid_image");
  return { id: crypto.randomUUID(), mime, bytes };
}

/** @param {object} db @param {{ id: string, mime: string, bytes: ArrayBuffer }} image @param {string} createdAt */
export const insertImageStatement = (db, image, createdAt) =>
  db.prepare("INSERT INTO images (id, mime, bytes, created_at) VALUES (?, ?, ?, ?)")
    .bind(image.id, image.mime, image.bytes, createdAt);

/** Where a stored picture is served from, or null when there is none. */
export const imageUrl = (id) => (id ? `/api/images/${id}` : null);

export const nowIso = (nowSeconds) => new Date(nowSeconds * 1000).toISOString();

/* ---------- the owner's password and sessions ---------- */

const encoder = new TextEncoder();
const sha256 = (text) => crypto.subtle.digest("SHA-256", encoder.encode(text));

function toBase64Url(buffer) {
  const binary = String.fromCharCode(...new Uint8Array(buffer));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(text) {
  return Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (char) => char.charCodeAt(0));
}

// PBKDF2 rounds for a new password: about 3 ms of work. The free plan allows
// roughly 10 ms per request, and each stored record keeps its own count, so
// this can be raised later without breaking a password already set.
export const PASSWORD_ITERATIONS = 30_000;
const PASSWORD_SALT_BYTES = 16;
const PASSWORD_HASH_BITS = 256;
const PEPPER_BYTES = 32;
const SECRET_NAMES = Object.freeze({ password: "adminPassword", pepper: "ipPepper" });

async function derivePassword(password, salt, iterations) {
  // NFC: the same Thai word can arrive with its marks in another order from another keyboard.
  const key = await crypto.subtle.importKey("raw", encoder.encode(password.normalize("NFC")), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, PASSWORD_HASH_BITS);
  return new Uint8Array(bits);
}

/** A password /start accepts: long enough, more than spaces, and not absurdly long. */
export function isAcceptablePassword(password) {
  return typeof password === "string" && password.trim().length >= LIMITS.passwordMin && password.length <= LIMITS.passwordMax;
}

/** A salted, slow hash of a new password, the way the secrets table keeps it. */
export async function makePasswordRecord(password) {
  const salt = crypto.getRandomValues(new Uint8Array(PASSWORD_SALT_BYTES));
  const hash = await derivePassword(password, salt, PASSWORD_ITERATIONS);
  return Object.freeze({ hash: toBase64Url(hash), salt: toBase64Url(salt), iterations: PASSWORD_ITERATIONS });
}

/** The owner's password record, or null while /start has not been used. */
export async function loadPasswordRecord(db) {
  const value = await db.prepare("SELECT value FROM secrets WHERE name = ?").bind(SECRET_NAMES.password).first("value");
  return value === null ? null : JSON.parse(value);
}

/**
 * Stores the first password and says whether it did. The check and the write
 * are one statement, so two setups at the same moment cannot both win.
 * RETURNING gives back a row only when the insert happened.
 */
export async function storeFirstPassword(db, record) {
  const { results } = await db
    .prepare("INSERT INTO secrets (name, value) VALUES (?, ?) ON CONFLICT (name) DO NOTHING RETURNING name")
    .bind(SECRET_NAMES.password, JSON.stringify(record))
    .all();
  return results.length === 1;
}

/** Compares two byte arrays in time that does not depend on where they differ. */
function sameBytes(expected, actual) {
  return expected.length === actual.length && expected.reduce((difference, byte, index) => difference | (byte ^ actual[index]), 0) === 0;
}

/** Checks a typed password against the stored record without leaking where they differ. */
export async function passwordMatches(record, given) {
  if (typeof given !== "string" || given.length > LIMITS.passwordMax) return false;
  const actual = await derivePassword(given, fromBase64Url(record.salt), record.iterations);
  return sameBytes(fromBase64Url(record.hash), actual);
}

/**
 * HMAC(key from the stored password hash and a purpose, message). Nobody can
 * make one without the database, and a new password changes every one of them.
 */
async function keyedDigest(purpose, record, message) {
  const material = await sha256(`${purpose}:${record.hash}`);
  const key = await crypto.subtle.importKey("raw", material, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toBase64Url(await crypto.subtle.sign("HMAC", key, encoder.encode(message)));
}

const SESSION_TOKEN_BYTES = 32;
const SESSION_TOKEN = /^[A-Za-z0-9_-]{43}$/; // 32 random bytes in base64url

// A session's row id is keyed by the password hash, so the cookie alone is not
// enough to test password guesses, and a new password signs every device out.
const sessionId = (record, token) => keyedDigest("chip-city-session-v3", record, token);

/* A browser the owner has signed in on carries a signed mark: a random id and
   its HMAC. At sign-in that browser gets its own small allowance instead of the
   shared one, so strangers guessing from many addresses cannot lock the owner
   out of a phone she already uses. The mark never signs anyone in. */
const DEVICE_COOKIE = "cc_device";
const DEVICE_ID_BYTES = 16;
const DEVICE_MARK = /^([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/; // id.HMAC in base64url
const deviceMac = (record, id) => keyedDigest("chip-city-device-v1", record, id);

/** A fresh mark for the browser that just signed in. Sent only to the sign-in route. */
export async function deviceCookie(record, url) {
  const id = toBase64Url(crypto.getRandomValues(new Uint8Array(DEVICE_ID_BYTES)));
  const secure = url.protocol === "https:" ? "; Secure" : "";
  return `${DEVICE_COOKIE}=${id}.${await deviceMac(record, id)}; Path=/api/admin/login; HttpOnly; SameSite=Strict; Max-Age=${LIMITS.deviceSeconds}${secure}`;
}

/** The id in the request's device mark when the mark is genuine for this password, else null. */
export async function knownDeviceOf(request, record) {
  const match = DEVICE_MARK.exec(readCookie(request, DEVICE_COOKIE) ?? "");
  if (!match) return null;
  const [, id, mac] = match;
  return sameBytes(encoder.encode(await deviceMac(record, id)), encoder.encode(mac)) ? id : null;
}

/**
 * Starts a session and returns the token for the cookie. Clears out sessions
 * that have run out at the same time, so the table stays small.
 * @param {object} db @param {{ hash: string }} record @param {number} nowSeconds
 * @returns {Promise<string>}
 */
export async function startSession(db, record, nowSeconds) {
  const token = toBase64Url(crypto.getRandomValues(new Uint8Array(SESSION_TOKEN_BYTES)));
  await db.batch([
    db.prepare("DELETE FROM sessions WHERE expires_at <= ?").bind(nowSeconds),
    db.prepare("INSERT INTO sessions (id, expires_at) VALUES (?, ?)")
      .bind(await sessionId(record, token), nowSeconds + LIMITS.sessionSeconds),
  ]);
  return token;
}

function readCookie(request, name) {
  const header = request.headers.get("Cookie") ?? "";
  const pair = header.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${name}=`));
  return pair ? pair.slice(name.length + 1) : null;
}

function sessionTokenOf(request) {
  const token = readCookie(request, SESSION_COOKIE);
  return token !== null && SESSION_TOKEN.test(token) ? token : null;
}

/** The stored session row id for the request's cookie, or null when there is no usable one. */
async function sessionIdOf(request, db) {
  const token = sessionTokenOf(request);
  if (!token) return null;
  const record = await loadPasswordRecord(db);
  return record ? sessionId(record, token) : null;
}

/** @param {Request} request @param {object} db @param {number} nowSeconds */
export async function isSignedIn(request, db, nowSeconds) {
  const id = await sessionIdOf(request, db);
  if (!id) return false;
  const expiresAt = await db.prepare("SELECT expires_at FROM sessions WHERE id = ?").bind(id).first("expires_at");
  return expiresAt !== null && expiresAt > nowSeconds;
}

/** Ends the session the request's cookie names, if there is one. */
export async function endSession(request, db) {
  const id = await sessionIdOf(request, db);
  if (id) await db.prepare("DELETE FROM sessions WHERE id = ?").bind(id).run();
}

/** @param {string} token @param {number} maxAge @param {URL} url */
export function sessionCookie(token, maxAge, url) {
  const secure = url.protocol === "https:" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure}`;
}

/* ---------- throttling ---------- */

const IPV6_GROUPS = 8;
const IPV6_NETWORK_GROUPS = 4;

/**
 * One home or server usually owns a whole IPv6 /64, so every address inside it
 * counts as the same caller. Other addresses are used as they are.
 * @param {string} ip
 */
export function networkOf(ip) {
  if (!ip.includes(":") || ip.includes(".")) return ip;
  const [head, tail] = ip.toLowerCase().split("::");
  const headGroups = head === "" ? [] : head.split(":");
  const tailGroups = tail ? tail.split(":") : [];
  const missing = tail === undefined ? 0 : Math.max(0, IPV6_GROUPS - headGroups.length - tailGroups.length);
  const groups = [...headGroups, ...Array(missing).fill("0"), ...tailGroups];
  return groups.slice(0, IPV6_NETWORK_GROUPS).map((group) => group.replace(/^0+(?=.)/, "")).join(":");
}

// Read once per database for as long as this copy of the worker runs.
const peppers = new WeakMap();

/** Random text made on first use and kept in the database, mixed into every visitor code. */
async function ipPepper(db) {
  if (peppers.has(db)) return peppers.get(db);
  const fresh = toBase64Url(crypto.getRandomValues(new Uint8Array(PEPPER_BYTES)));
  const [, stored] = await db.batch([
    db.prepare("INSERT INTO secrets (name, value) VALUES (?, ?) ON CONFLICT (name) DO NOTHING").bind(SECRET_NAMES.pepper, fresh),
    db.prepare("SELECT value FROM secrets WHERE name = ?").bind(SECRET_NAMES.pepper),
  ]);
  const pepper = stored.results[0].value;
  peppers.set(db, pepper);
  return pepper;
}

/** A stable label for the caller that cannot be traced back to the IP. Raw IPs are never stored. */
export async function clientKey(request, db) {
  const ip = networkOf(request.headers.get("CF-Connecting-IP") ?? "unknown");
  const digest = await sha256(`${await ipPepper(db)}:${ip}`);
  return toBase64Url(digest).slice(0, 22);
}

const HIT_SQL = `
  INSERT INTO rate_limits (bucket, count, reset_at) VALUES (?1, 1, ?2)
  ON CONFLICT (bucket) DO UPDATE SET
    count    = CASE WHEN rate_limits.reset_at <= ?3 THEN 1   ELSE rate_limits.count + 1 END,
    reset_at = CASE WHEN rate_limits.reset_at <= ?3 THEN ?2 ELSE rate_limits.reset_at END
  RETURNING count, reset_at`;

/**
 * Counts one hit and throws 429 once the bucket is over its limit.
 * @param {object} db
 * @param {{ bucket: string, limit: number, windowSeconds: number, nowSeconds: number, code?: string }} rule
 *   code: the error the visitor's page gets, so it can say how long to wait
 */
export async function enforceRateLimit(db, { bucket, limit, windowSeconds, nowSeconds, code = "too_many_requests" }) {
  const row = await db.prepare(HIT_SQL).bind(bucket, nowSeconds + windowSeconds, nowSeconds).first();
  if (Math.random() < CLEANUP_CHANCE) {
    await db.prepare("DELETE FROM rate_limits WHERE reset_at <= ?").bind(nowSeconds - DAY_SECONDS).run();
  }
  if (row.count > limit) {
    const retryAfter = Math.max(1, row.reset_at - nowSeconds);
    throw new HttpError(429, code, { "Retry-After": String(retryAfter) });
  }
}

/* ---------- settings ---------- */

// A goal of 0 means "no goal yet": the public page then hides the goal bar.
export const DEFAULT_SETTINGS = Object.freeze({
  orphanageTh: "",
  orphanageEn: "",
  fundGoal: 0,
  noteOffset: 0,
});

const NUMERIC_SETTINGS = new Set(["fundGoal", "noteOffset"]);

/** Row in the settings table holding how many notes are stored, so the public
    page never has to count the notes table on every visit. */
const NOTE_COUNT_KEY = "noteStored";

async function readSettingRows(db) {
  const { results } = await db.prepare("SELECT key, value FROM settings").all();
  return Object.fromEntries(results.map((row) => [row.key, row.value]));
}

function settingsFrom(rows) {
  const stored = Object.fromEntries(
    Object.entries(rows)
      .filter(([key]) => key in DEFAULT_SETTINGS)
      .map(([key, value]) => [key, NUMERIC_SETTINGS.has(key) ? Number(value) : value]),
  );
  return { ...DEFAULT_SETTINGS, ...stored };
}

/** @returns {Promise<typeof DEFAULT_SETTINGS>} */
export async function loadSettings(db) {
  return settingsFrom(await readSettingRows(db));
}

/** Settings plus the note total shown to visitors (stored notes + offline offset). */
export async function loadSettingsAndNoteCount(db) {
  const rows = await readSettingRows(db);
  const settings = settingsFrom(rows);
  return { settings, noteCount: Number(rows[NOTE_COUNT_KEY] ?? 0) + settings.noteOffset };
}

/**
 * One batch that stores a note and adds one to the stored total. The notes
 * table is counted only the very first time, when there is no total yet, so
 * a new note never reads every old note (D1 bills each row read).
 * @param {object} db
 * @param {object} insertNote  the prepared INSERT for the note itself
 */
export const noteAddedStatements = (db, insertNote) => [
  db.prepare(
    `INSERT INTO settings (key, value)
     SELECT '${NOTE_COUNT_KEY}', (SELECT COUNT(*) FROM notes)
     WHERE NOT EXISTS (SELECT 1 FROM settings WHERE key = '${NOTE_COUNT_KEY}')`,
  ),
  insertNote,
  db.prepare(`UPDATE settings SET value = CAST(value AS INTEGER) + 1 WHERE key = '${NOTE_COUNT_KEY}'`),
];

/** Run in the same batch as a note delete: recounts, which also heals any drift. */
export const noteCountRefreshStatement = (db) =>
  db.prepare(
    `INSERT INTO settings (key, value) VALUES ('${NOTE_COUNT_KEY}', (SELECT COUNT(*) FROM notes))
     ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
  );

/** D1 hands BLOBs back as plain arrays; local SQLite hands back typed arrays. */
export function toBytes(blob) {
  if (blob instanceof ArrayBuffer) return new Uint8Array(blob);
  if (ArrayBuffer.isView(blob)) return new Uint8Array(blob.buffer, blob.byteOffset, blob.byteLength);
  return Uint8Array.from(blob);
}

/**
 * A stored picture as an HTTP response, locked down so it can only ever be shown as an image.
 * @param {{ mime: string, bytes: unknown }} row @param {string} cacheControl
 */
export const imageResponse = (row, cacheControl) =>
  new Response(toBytes(row.bytes), {
    headers: {
      "Content-Type": row.mime,
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'",
      "Content-Disposition": "inline",
    },
  });

/* ---------- transfers ---------- */

// Declared async so a failure while preparing the query is reported the same
// way as a failure while running it. Slips carry names and account details:
// callers decide what of image_id may leave the worker.
export const listDonations = async (db) =>
  db.prepare("SELECT id, donated_on, amount, image_id FROM donations ORDER BY donated_on DESC, id DESC").all();

// A slip is never served at its picture address, only through the owner's route.
export const NOT_A_SLIP_SQL = "id NOT IN (SELECT image_id FROM donations WHERE image_id IS NOT NULL)";
