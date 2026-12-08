/* Shared by the public page and the admin page: language switching,
   API calls, formatting, icons and small DOM helpers. */

(() => {
  "use strict";

  const CC = window.ChipCity;
  const LANGS = Object.freeze(["th", "en"]);
  const LANG_STORAGE_KEY = "chipcity.lang";
  const LOCALES = Object.freeze({ th: "th-TH", en: "en-GB" });
  const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]", ""]);
  const SVG_NS = "http://www.w3.org/2000/svg";

  // 24x24 outline icons. One path string each, drawn with the current text colour.
  const ICONS = Object.freeze({
    heart: "M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.6A4 4 0 0 1 19 10c0 5.6-7 10-7 10z",
    envelope: "M3 6h18v12H3z M3 7l9 6 9-6",
    close: "M6 6l12 12 M18 6L6 18",
    arrow: "M5 12h14 M13 6l6 6-6 6",
    receipt: "M6 3h12v18l-3-2-3 2-3-2-3 2z M9 8h6 M9 12h6",
    camera: "M4 8h3l2-3h6l2 3h3v11H4z M12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z",
    instagram: "M7 3h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8z M17.5 6.5h.01",
    tiktok: "M14 4v11a3.5 3.5 0 1 1-3.5-3.5 M14 4c.4 2.6 2.2 4.4 5 4.6",
    prev: "M15 5l-7 7 7 7",
    next: "M9 5l7 7-7 7",
    menu: "M4 7h16 M4 12h16 M4 17h16",
    check: "M5 12.5l4.5 4.5L19 7.5",
    printer: "M7 9V4h10v5 M7 17H4V9h16v8h-3 M7 14h10v6H7z",
    trash: "M5 7h14 M9 7V4h6v3 M7 7l1 13h8l1-13",
    plus: "M12 5v14 M5 12h14",
    undo: "M9 7L4 12l5 5 M4 12h10a5 5 0 0 1 0 10h-2",
    up: "M12 19V5 M6 11l6-6 6 6",
    down: "M12 5v14 M6 13l6 6 6-6",
    facebook: "M15 3h-2.5A3.5 3.5 0 0 0 9 6.5V10H6.5v3.5H9V21h3.5v-7.5H15l.5-3.5h-3V7a1 1 0 0 1 1-1H15z",
    line: "M12 4c4.97 0 9 3.13 9 7s-4.03 7-9 7c-.8 0-1.6-.08-2.35-.24L5 20l1.1-3.6C4.2 15.1 3 13.2 3 11c0-3.87 4.03-7 9-7z",
    link: "M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1 M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1",
    chevron: "M6 9l6 6 6-6",
    cookie: "M12 3a9 9 0 1 0 9 9 3 3 0 0 1-3.5-3A3 3 0 0 1 14 5.5 3 3 0 0 1 12 3z M8.5 10h.01 M11.5 15h.01 M15.5 14.5h.01 M8 15.5h.01",
    shop: "M4 10v10h16V10 M3 10l2-6h14l2 6 M3 10a3 3 0 0 0 6 0 3 3 0 0 0 6 0 3 3 0 0 0 6 0 M10 20v-5h4v5",
  });

  /* ---------- language ---------- */

  function readStoredLang() {
    try {
      return window.localStorage.getItem(LANG_STORAGE_KEY);
    } catch {
      return null; // private browsing can block storage; the default language is fine
    }
  }

  function initialLang() {
    const fromUrl = new URLSearchParams(window.location.search).get("lang");
    const candidates = [fromUrl, readStoredLang(), CC.config.defaultLang];
    return candidates.find((lang) => LANGS.includes(lang)) ?? "th";
  }

  let currentLang = initialLang();
  let sharedVars = {};
  // Wording the owner changed on the admin page, by key: { th, en }. "" means unchanged.
  let textOverrides = {};

  function ownWording(key, lang) {
    if (!Object.hasOwn(textOverrides, key)) return "";
    const value = textOverrides[key]?.[lang];
    return typeof value === "string" ? value : "";
  }

  /**
   * @param {string} key  a key from content.js
   * @param {Record<string, string|number>} [vars]  values for {placeholders}
   * @returns {string}
   */
  function t(key, vars = {}) {
    const entry = CC.text[key];
    const template = ownWording(key, currentLang) || entry?.[currentLang] || ownWording(key, "th") || entry?.th;
    if (!template) return key;
    const values = { ...sharedVars, ...vars };
    return template.replace(/\{(\w+)\}/g, (match, name) => (Object.hasOwn(values, name) ? String(values[name]) : match));
  }

  /** Fills every element marked with data-i18n / data-i18n-attr inside root. */
  function applyText(root = document) {
    root.querySelectorAll("[data-i18n]").forEach((node) => {
      node.textContent = t(node.dataset.i18n);
    });
    root.querySelectorAll("[data-i18n-attr]").forEach((node) => {
      node.dataset.i18nAttr.split(",").forEach((pair) => {
        const [attribute, key] = pair.split(":").map((part) => part.trim());
        node.setAttribute(attribute, t(key));
      });
    });
    document.documentElement.lang = currentLang;
    root.querySelectorAll("[data-lang-option]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.langOption === currentLang));
    });
  }

  function setLang(lang) {
    if (!LANGS.includes(lang) || lang === currentLang) return;
    currentLang = lang;
    try {
      window.localStorage.setItem(LANG_STORAGE_KEY, lang);
    } catch {
      // Storage blocked: the choice simply lasts for this visit only.
    }
    applyText();
    document.dispatchEvent(new CustomEvent("cc:lang", { detail: { lang } }));
  }

  /** Values such as the children's home name that many sentences share. */
  function setSharedVars(vars) {
    sharedVars = { ...sharedVars, ...vars };
    applyText();
  }

  /** Takes the owner's wording changes; they show from the next applyText or setSharedVars. */
  function setTextOverrides(overrides) {
    const usable = overrides !== null && typeof overrides === "object" && !Array.isArray(overrides);
    textOverrides = usable ? overrides : {};
  }

  /* ---------- formatting ---------- */

  const formatNumber = (value) => new Intl.NumberFormat(LOCALES[currentLang]).format(value);
  const formatMoney = (value) => `${CC.config.currency}${new Intl.NumberFormat("en-US").format(value)}`;

  /**
   * @param {string} day  YYYY-MM-DD or a full ISO timestamp
   * @param {string} [lang]  defaults to the visitor's current language
   */
  function formatDay(day, lang = currentLang) {
    const date = new Date(day.length === 10 ? `${day}T00:00:00` : day);
    if (Number.isNaN(date.getTime())) return day;
    return new Intl.DateTimeFormat(LOCALES[lang] ?? LOCALES[currentLang], { day: "numeric", month: "short", year: "numeric" }).format(date);
  }

  /* ---------- DOM helpers ---------- */

  /**
   * Builds an element without innerHTML, so user-written text can never run as code.
   * @param {string} tag
   * @param {Record<string, string|number|boolean|Function|null|undefined>} [props]
   * @param {Array<Node|string|null|undefined|false>} [children]
   */
  function el(tag, props = {}, children = []) {
    const node = document.createElement(tag);
    Object.entries(props).forEach(([name, value]) => {
      if (value === null || value === undefined || value === false) return;
      if (name === "class") node.className = String(value);
      else if (name === "text") node.textContent = String(value);
      else if (name.startsWith("on") && typeof value === "function") node.addEventListener(name.slice(2), value);
      else node.setAttribute(name, value === true ? "" : String(value));
    });
    children.filter(Boolean).forEach((child) => node.append(child));
    return node;
  }

  function svgEl(tag, attrs = {}, children = []) {
    const node = document.createElementNS(SVG_NS, tag);
    Object.entries(attrs).forEach(([name, value]) => node.setAttribute(name, String(value)));
    children.forEach((child) => node.append(child));
    return node;
  }

  function icon(name, className = "icon") {
    return svgEl("svg", { class: className, viewBox: "0 0 24 24", "aria-hidden": "true", focusable: "false" }, [
      svgEl("path", { d: ICONS[name] ?? "" }),
    ]);
  }

  /** Replaces every <span data-icon="name"> placeholder with its drawing. */
  function applyIcons(root = document) {
    root.querySelectorAll("[data-icon]").forEach((slot) => {
      slot.replaceChildren(icon(slot.dataset.icon));
      slot.setAttribute("aria-hidden", "true");
    });
  }

  /* ---------- API ---------- */

  class ApiError extends Error {
    /** @param {string} code @param {number} status  0 means the request never reached the API */
    constructor(code, status) {
      super(code);
      this.code = code;
      this.status = status;
    }
  }

  /**
   * @param {string} path
   * @param {{ method?: string, json?: unknown, form?: FormData }} [options]
   * @returns {Promise<any>} the data part of the API answer
   */
  async function api(path, { method = "GET", json, form } = {}) {
    let response;
    try {
      response = await fetch(path, {
        method,
        credentials: "same-origin",
        headers: json === undefined ? undefined : { "Content-Type": "application/json" },
        body: json === undefined ? form : JSON.stringify(json),
      });
    } catch {
      throw new ApiError("network", 0);
    }

    const isJson = (response.headers.get("Content-Type") ?? "").includes("application/json");
    if (!isJson) throw new ApiError("no_api", response.status);

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new ApiError("no_api", response.status);
    }
    if (!response.ok || !payload.success) throw new ApiError(payload.error ?? "server_error", response.status);
    return payload.data;
  }

  /** True when the page runs from this computer rather than the real website. */
  function isLocalPreview() {
    return window.location.protocol === "file:" || LOCAL_HOSTS.has(window.location.hostname);
  }

  function bindLanguageButtons() {
    document.querySelectorAll("[data-lang-option]").forEach((button) => {
      button.addEventListener("click", () => {
        setLang(button.dataset.langOption);
        // On phones the button for the language in use is hidden; keep the keyboard focus on the one still shown.
        if (button.offsetParent === null) button.parentElement?.querySelector("[data-lang-option]:not([aria-pressed='true'])")?.focus();
      });
    });
  }

  /** Closes a <dialog> when its backdrop or any [data-close] control is clicked. */
  /**
   * Closes a dialog from its close buttons or from a press on the dimmed area
   * around it. A press that starts inside (for example while selecting text)
   * or lands on the dialog's own padding does not close it.
   */
  function wireDialog(dialog) {
    let pressedOutside = false;
    const isOutside = (event) => {
      const box = dialog.getBoundingClientRect();
      return event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom;
    };
    dialog.addEventListener("pointerdown", (event) => {
      pressedOutside = event.target === dialog && isOutside(event);
    });
    dialog.addEventListener("click", (event) => {
      const releasedOutside = event.target === dialog && isOutside(event);
      if (event.target.closest("[data-close]") || (pressedOutside && releasedOutside)) dialog.close();
      pressedOutside = false;
    });
  }

  Object.assign(CC, {
    t,
    applyText,
    applyIcons,
    setLang,
    setSharedVars,
    setTextOverrides,
    getLang: () => currentLang,
    formatNumber,
    formatMoney,
    formatDay,
    el,
    svgEl,
    icon,
    api,
    ApiError,
    isLocalPreview,
    bindLanguageButtons,
    wireDialog,
  });
})();
