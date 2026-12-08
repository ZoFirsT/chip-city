/* The shop's own facts and the page wording, set on the admin page.

   Two JSON documents live in the site_content table:
     "shop"  socials, how to order, the profit rule, the owner, the home, the menu
     "text"  only the page wording the owner changed; public/content.js holds the rest

   Pictures for the menu and the owner go in the images table, like slips do.
   A picture nothing points to any more is deleted the next time the shop
   details are saved, once it is a day old. */

import {
  cleanText,
  enforceRateLimit,
  HttpError,
  imageUrl,
  insertImageStatement,
  nowIso,
  ok,
  parseInteger,
  readForm,
  readImage,
  readJson,
} from "./lib.js";

export const CONTENT_LIMITS = Object.freeze({
  jsonMaxBytes: 300_000,
  socialsMax: 8,
  socialNameMax: 30,
  socialHandleMax: 40,
  urlMax: 300,
  orderStepsMax: 800,
  shareRuleMax: 300,
  ownerNameMax: 60,
  storyMax: 1200,
  menuMax: 30,
  menuNameMax: 60,
  menuDescMax: 200,
  priceMax: 100_000,
  textKeysMax: 300,
  textMax: 1500,
  // An upload not saved into the shop details yet is kept this long, so a
  // long editing session, or a save made from another tab, loses no picture.
  uploadGraceSeconds: 24 * 60 * 60,
  // The menu and the owner need at most 31 pictures; this leaves room to retry.
  uploadsPerHour: 60,
});

export const SOCIAL_ICONS = Object.freeze(["instagram", "tiktok", "facebook", "line", "link"]);
const SOCIAL_ICON_SET = new Set(SOCIAL_ICONS);
const IMAGE_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
// Shaped like the keys in public/content.js: "hero.titleA", "note.errorBusy".
const TEXT_KEY = /^[a-z][A-Za-z0-9]{0,30}(\.[A-Za-z0-9]{1,40}){1,2}$/;
const WEB_PROTOCOLS = new Set(["http:", "https:"]);
const L = CONTENT_LIMITS;

const UPSERT_SQL =
  "INSERT INTO site_content (key, value, updated_at) VALUES (?, ?, ?) " +
  "ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at";

// Pictures that belong to a transfer slip or a gallery photo.
// NULL slips are left out because "x NOT IN (..., NULL)" would match nothing at all.
const NOT_SLIP_OR_GALLERY = `
    id NOT IN (SELECT image_id FROM donations WHERE image_id IS NOT NULL)
    AND id NOT IN (SELECT image_id FROM photos)`;

// A slip or gallery photo is never touched.
const DELETE_UNUSED_IMAGES_SQL = `
  DELETE FROM images
  WHERE created_at < ?1
    AND ${NOT_SLIP_OR_GALLERY}
    AND id NOT IN (SELECT value FROM json_each(?2))`;

// A shop picture must be one uploaded for the shop, so deleting a transfer
// or a gallery photo later can never break the menu.
const COUNT_SHOP_IMAGES_SQL = `
  SELECT COUNT(*) AS n FROM images
  WHERE id IN (SELECT value FROM json_each(?))
    AND ${NOT_SLIP_OR_GALLERY}`;

/* ---------- input checks ---------- */

const isPlainObject = (value) => value !== null && typeof value === "object" && !Array.isArray(value);
const invalid = (field) => new HttpError(400, `invalid_${field}`);

/** A part the owner left out counts as empty; anything else must be an object. */
function section(value, field) {
  if (value === undefined || value === null) return {};
  if (!isPlainObject(value)) throw invalid(field);
  return value;
}

function list(value, field, max) {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value) || value.length > max) throw invalid(field);
  return value;
}

/** The Thai and English wording of one part, read from part.th and part.en. */
const pair = (part, field, max, multiline = false) => ({
  th: cleanText(part.th, { field, max, multiline }),
  en: cleanText(part.en, { field, max, multiline }),
});

/** Only ordinary web addresses, so a link can never run code on the page. */
function cleanUrl(value, field, { required = false } = {}) {
  const text = cleanText(value, { field, max: L.urlMax, min: required ? 1 : 0 });
  if (text === "") return "";
  let url;
  try {
    url = new URL(text);
  } catch {
    throw invalid(field);
  }
  if (!WEB_PROTOCOLS.has(url.protocol)) throw invalid(field);
  // "https://instagram.com@evil.example" really opens evil.example.
  if (url.username !== "" || url.password !== "") throw invalid(field);
  return text;
}

function cleanImageId(value) {
  if (value === undefined || value === null || value === "") return "";
  if (typeof value !== "string" || !IMAGE_ID.test(value)) throw invalid("photo");
  return value;
}

/** Whole baht, or null when the owner leaves the price out. */
function cleanPrice(value) {
  if (value === undefined || value === null) return null;
  if (typeof value === "string" && value.trim() === "") return null;
  return parseInteger(value, { field: "menuPrice", min: 0, max: L.priceMax });
}

function cleanFlag(value, field) {
  if (value === undefined || value === null) return false;
  if (typeof value !== "boolean") throw invalid(field);
  return value;
}

function cleanSocial(value) {
  const social = section(value, "socials");
  const icon = social.icon ?? "link";
  if (!SOCIAL_ICON_SET.has(icon)) throw invalid("socialIcon");
  return {
    name: cleanText(social.name, { field: "socialName", min: 1, max: L.socialNameMax }),
    handle: cleanText(social.handle, { field: "socialHandle", max: L.socialHandleMax }),
    url: cleanUrl(social.url, "socialUrl", { required: true }),
    icon,
  };
}

function cleanMenuItem(value) {
  const item = section(value, "menu");
  const name = pair(item, "menuName", L.menuNameMax);
  if (name.th === "" && name.en === "") throw invalid("menuName");
  return {
    ...name,
    descTh: cleanText(item.descTh, { field: "menuDesc", max: L.menuDescMax }),
    descEn: cleanText(item.descEn, { field: "menuDesc", max: L.menuDescMax }),
    price: cleanPrice(item.price),
    photo: cleanImageId(item.photo),
    soldOut: cleanFlag(item.soldOut, "menuSoldOut"),
  };
}

/** The whole shop document, every part present. Throws invalid_<field> on the first bad value. */
export function cleanShop(body) {
  const owner = section(body.owner, "owner");
  const home = section(body.home, "home");
  return {
    socials: list(body.socials, "socials", L.socialsMax).map(cleanSocial),
    orderSteps: pair(section(body.orderSteps, "orderSteps"), "orderSteps", L.orderStepsMax, true),
    shareRule: pair(section(body.shareRule, "shareRule"), "shareRule", L.shareRuleMax),
    owner: {
      name: cleanText(owner.name, { field: "ownerName", max: L.ownerNameMax }),
      ...pair(owner, "ownerStory", L.storyMax, true),
      photo: cleanImageId(owner.photo),
    },
    home: { url: cleanUrl(home.url, "homeUrl"), ...pair(home, "homeAbout", L.storyMax, true) },
    menu: list(body.menu, "menu", L.menuMax).map(cleanMenuItem),
  };
}

/** Changed wording only: a key whose Thai and English are both empty uses the starting text. */
export function cleanTextOverrides(value) {
  if (!isPlainObject(value)) throw invalid("text");
  const entries = Object.entries(value);
  if (entries.length > L.textKeysMax) throw invalid("text");
  const cleaned = entries.map(([key, wording]) => {
    if (!TEXT_KEY.test(key)) throw invalid("textKey");
    if (!isPlainObject(wording)) throw invalid("text");
    return [key, pair(wording, "text", L.textMax)];
  });
  return Object.fromEntries(cleaned.filter(([, wording]) => wording.th !== "" || wording.en !== ""));
}

/* ---------- storage ---------- */

function parseStored(row) {
  try {
    const value = JSON.parse(row.value);
    return isPlainObject(value) ? value : null;
  } catch (error) {
    // A broken row must not take the public page down; the admin can save it again.
    console.error("Unreadable site_content row", { key: row.key, error });
    return null;
  }
}

/** @returns {Promise<{ shop: object|null, text: Record<string, { th: string, en: string }> }>} */
export async function loadContent(db) {
  const { results } = await db.prepare("SELECT key, value FROM site_content").all();
  const stored = Object.fromEntries(results.map((row) => [row.key, parseStored(row)]));
  return { shop: stored.shop ?? null, text: stored.text ?? {} };
}

/** Visitors get picture addresses instead of picture ids. */
export function publicContent({ shop, text }) {
  if (!shop) return { shop: null, text };
  const { photo: ownerPhoto, ...owner } = shop.owner ?? {};
  return {
    shop: {
      ...shop,
      owner: { ...owner, photoUrl: imageUrl(ownerPhoto) },
      menu: (shop.menu ?? []).map(({ photo, ...item }) => ({ ...item, photoUrl: imageUrl(photo) })),
    },
    text,
  };
}

const shopPhotoIds = (shop) => [...new Set([shop.owner?.photo, ...(shop.menu ?? []).map((item) => item.photo)].filter(Boolean))];

async function assertImagesExist(db, ids) {
  if (ids.length === 0) return;
  const found = await db.prepare(COUNT_SHOP_IMAGES_SQL).bind(JSON.stringify(ids)).first("n");
  if (Number(found) !== ids.length) throw invalid("photo");
}

const deleteUnusedImages = (db, keepIds, nowSeconds) =>
  db.prepare(DELETE_UNUSED_IMAGES_SQL).bind(nowIso(nowSeconds - L.uploadGraceSeconds), JSON.stringify(keepIds));

/* ---------- routes ---------- */

async function getContent({ db }) {
  return ok(await loadContent(db));
}

async function saveShop({ request, db, nowSeconds }) {
  const shop = cleanShop(await readJson(request, { maxBytes: L.jsonMaxBytes }));
  const photoIds = shopPhotoIds(shop);
  await assertImagesExist(db, photoIds);
  await db.batch([
    db.prepare(UPSERT_SQL).bind("shop", JSON.stringify(shop), nowIso(nowSeconds)),
    deleteUnusedImages(db, photoIds, nowSeconds),
  ]);
  return ok(shop);
}

async function saveText({ request, db, nowSeconds }) {
  const body = await readJson(request, { maxBytes: L.jsonMaxBytes });
  const text = cleanTextOverrides(body.text);
  await db.prepare(UPSERT_SQL).bind("text", JSON.stringify(text), nowIso(nowSeconds)).run();
  return ok(text);
}

/** A menu or owner picture, stored now and used once the shop details are saved. */
async function uploadImage({ request, db, nowSeconds }) {
  await enforceRateLimit(db, {
    bucket: "content:upload",
    limit: L.uploadsPerHour,
    windowSeconds: 60 * 60,
    nowSeconds,
    code: "too_many_uploads",
  });
  const image = await readImage(await readForm(request), "image", { required: true });
  await insertImageStatement(db, image, nowIso(nowSeconds)).run();
  return ok({ id: image.id, url: imageUrl(image.id) }, { status: 201 });
}

export const contentRoutes = Object.freeze([
  { method: "GET", pattern: /^\/api\/admin\/content$/, handler: getContent, adminOnly: true },
  { method: "PUT", pattern: /^\/api\/admin\/content\/shop$/, handler: saveShop, adminOnly: true },
  { method: "PUT", pattern: /^\/api\/admin\/content\/text$/, handler: saveText, adminOnly: true },
  { method: "POST", pattern: /^\/api\/admin\/content\/images$/, handler: uploadImage, adminOnly: true },
]);
