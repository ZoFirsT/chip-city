-- Chip City database (Cloudflare D1 / SQLite).
-- Safe to run more than once: every statement uses IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS notes (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  message    TEXT    NOT NULL,
  name       TEXT    NOT NULL DEFAULT '',
  lang       TEXT    NOT NULL DEFAULT 'th',
  status     TEXT    NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'printed')),
  created_at TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_notes_status ON notes (status, id);

-- Receipt pictures and gallery photos. Resized in the browser before upload,
-- so each one stays far below D1's 2 MB row limit.
CREATE TABLE IF NOT EXISTS images (
  id         TEXT PRIMARY KEY,
  mime       TEXT NOT NULL,
  bytes      BLOB NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS donations (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  donated_on TEXT    NOT NULL,
  amount     INTEGER NOT NULL CHECK (amount > 0),
  image_id   TEXT    REFERENCES images (id),
  created_at TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS photos (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  taken_on   TEXT    NOT NULL,
  caption_th TEXT    NOT NULL DEFAULT '',
  caption_en TEXT    NOT NULL DEFAULT '',
  image_id   TEXT    NOT NULL REFERENCES images (id),
  created_at TEXT    NOT NULL
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- What the owner sets on the admin page, one JSON document per row:
--   'shop'  socials, how to order, the profit rule, the owner, the home, the menu
--   'text'  only the page wording the owner changed (public/content.js holds the rest)
CREATE TABLE IF NOT EXISTS site_content (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

-- Values the site makes for itself and never shows anyone:
--   'adminPassword'  the owner's password as {hash, salt, iterations} (PBKDF2-SHA256),
--                    written once at /start. A second setup finds the row and stops.
--   'ipPepper'       random text mixed into visitor codes, so a code cannot be traced back to an IP
CREATE TABLE IF NOT EXISTS secrets (
  name  TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

-- Owner sign-ins. The cookie holds a random token; this table holds only
-- HMAC(key from the stored password hash, token), so the cookie alone is not
-- enough to test password guesses. A new password matches no row, which signs
-- every device out. Logout deletes the row.
CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT    PRIMARY KEY,
  expires_at INTEGER NOT NULL
);

-- Counters for spam and login throttling. bucket never holds a raw IP address.
CREATE TABLE IF NOT EXISTS rate_limits (
  bucket   TEXT    PRIMARY KEY,
  count    INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);
