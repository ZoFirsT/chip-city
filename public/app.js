/* The public page: loads the numbers, draws the two jars, the transfer list
   and the photos, fills in what the shop has told us about itself, and
   handles the "write a note" sheet. */

(() => {
  "use strict";

  const CC = window.ChipCity;
  const { t, el, svgEl, icon, api, formatNumber, formatMoney, formatDay } = CC;

  const NOTE_MAX = 300;
  // API error codes for a note that was not saved, and the sentence each one shows.
  const NOTE_ERRORS = Object.freeze({ too_many_requests: "note.errorBusy", too_many_today: "note.errorToday" });
  const SAMPLE_NOTES_KEY = "chipcity.sampleNotes";
  // The owner's shop details and wording from the last visit, shown at once next time.
  const CONTENT_CACHE_KEY = "chipcity.content";
  const NOTE_MILESTONES = Object.freeze([25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000]);
  // Only colours that are in the logo: paper white, newsprint, the one red-orange, cookie brown.
  const NOTE_COLORS = Object.freeze(["#FFFDF8", "#FFDCCB", "#FFFDF8", "#F0704C", "#F8E8CC"]);
  const LOVE_NOTE_TINT = 3; // the coral notes carry a little heart instead of a fold line
  const COIN_COLOR = "#DFA968";
  const JAR_SCATTER = Object.freeze({ notes: { x: 12, y: 6, turn: 80 }, coins: { x: 9, y: 5, turn: 30 } });
  // Drawn slightly uneven on purpose, like the hand-inked lines of the logo.
  const JAR_BODY = "M70,62 C42,72 33,100 34,130 L35,250 C35,271 48,282 68,282 L172,282 C193,282 206,270 205,249 L206,128 C206,100 199,75 170,62 Z";
  const JAR_VIEW = "28 26 184 259";
  const JAR_KINDS = Object.freeze({
    notes: { columns: 5, rowHeight: 17, itemWidth: 28, itemHeight: 19, rows: 9 },
    coins: { columns: 6, rowHeight: 13, itemWidth: 23, itemHeight: 22, rows: 12 },
  });
  const JAR_INNER = Object.freeze({ left: 44, right: 196, floor: 274 });

  const $ = (selector) => document.querySelector(selector);

  /* ---------- data ---------- */

  function readCachedContent() {
    try {
      const stored = JSON.parse(window.localStorage.getItem(CONTENT_CACHE_KEY) ?? "null");
      return stored !== null && typeof stored === "object" && !Array.isArray(stored) ? stored : null;
    } catch {
      return null; // unreadable or blocked storage: the page waits for the API instead
    }
  }

  function cacheContent(content) {
    try {
      window.localStorage.setItem(CONTENT_CACHE_KEY, JSON.stringify(content ?? null));
    } catch {
      // Storage blocked: the next visit simply waits for the API.
    }
  }

  /** Page state. Replaced, never edited in place. */
  let state = Object.freeze({ status: "loading", sample: false, data: null, cachedContent: readCachedContent(), lightboxIndex: 0, sending: false });
  const setState = (patch) => {
    state = Object.freeze({ ...state, ...patch });
  };

  /** What the owner set on the admin page: from the API once it answers, from the last visit until then. */
  const currentContent = () => (state.data ? state.data.content ?? null : state.cachedContent);

  function readSampleNotes() {
    try {
      const stored = JSON.parse(window.localStorage.getItem(SAMPLE_NOTES_KEY) ?? "[]");
      return Array.isArray(stored) ? stored : [];
    } catch {
      return []; // unreadable or blocked storage just means no saved preview notes
    }
  }

  function sampleData() {
    const sample = CC.config.sample;
    return {
      ...sample,
      noteCount: sample.noteCount + readSampleNotes().length,
      fundTotal: sample.donations.reduce((sum, donation) => sum + donation.amount, 0),
    };
  }

  async function loadData() {
    setState({ status: "loading" });
    try {
      const data = await api("/api/public");
      setState({ status: "ready", sample: false, data });
      cacheContent(data.content);
    } catch (error) {
      const noApiHere = error.code === "no_api" || error.code === "network";
      if (CC.isLocalPreview() && noApiHere) setState({ status: "ready", sample: true, data: sampleData() });
      else setState({ status: "error", data: null });
    }
    refreshSharedText();
    render();
  }

  /** The wording for the current language, falling back to the other one. */
  function pickLang(th, en) {
    const [first, second] = CC.getLang() === "th" ? [th, en] : [en, th];
    return String(first || second || "").trim();
  }

  /** The children's home name set on the admin page, or "" when none is set yet. */
  function homeName() {
    const settings = state.data?.settings ?? {};
    return pickLang(settings.orphanageTh, settings.orphanageEn);
  }

  function refreshSharedText() {
    CC.setTextOverrides(currentContent()?.text);
    CC.setSharedVars({ orphanage: homeName() || t("orphanage.fallback") });
    document.title = t("meta.title");
  }

  /* ---------- jars ---------- */

  function seededRandom(seed) {
    let value = seed;
    return () => {
      value = (value + 0x6d2b79f5) | 0;
      let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
      mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
      return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
  }

  /** Positions for the things in a jar, filled from the bottom up and tossed about so they do not line up. */
  function jarSlots(kind) {
    const { columns, rowHeight, itemWidth, itemHeight, rows } = JAR_KINDS[kind];
    const scatter = JAR_SCATTER[kind];
    const random = seededRandom(kind === "notes" ? 11 : 29);
    const step = (JAR_INNER.right - JAR_INNER.left - itemWidth) / (columns - 1);

    return Array.from({ length: rows }, (_, row) => {
      const rowShift = (random() - 0.5) * step * 0.6;
      return Array.from({ length: columns }, (_, column) => ({
        x: JAR_INNER.left + itemWidth / 2 + column * step + rowShift + (random() - 0.5) * scatter.x,
        y: JAR_INNER.floor - itemHeight / 2 - row * rowHeight + (random() - 0.5) * scatter.y,
        rotation: (random() - 0.5) * scatter.turn,
        tint: Math.floor(random() * NOTE_COLORS.length),
      }));
    }).flat();
  }

  /** A note folded in half; the coral ones have a heart on them. */
  function noteShape(slot) {
    const mark = slot.tint === LOVE_NOTE_TINT
      ? svgEl("path", { class: "jar-heart", d: "M0,5 C-9,-1 -5,-7 0,-3 C5,-7 9,-1 0,5 Z" })
      : svgEl("path", { class: "jar-fold", d: "M-14,-1 H14" });
    return [
      svgEl("rect", { class: "jar-item", x: -14, y: -9.5, width: 28, height: 19, rx: 3, fill: NOTE_COLORS[slot.tint] }),
      mark,
    ];
  }

  function coinShape() {
    return [
      svgEl("ellipse", { class: "jar-item", cx: 0, cy: 0, rx: 11.5, ry: 10.5, fill: COIN_COLOR }),
      svgEl("text", { class: "jar-coin-mark", y: 4.3 }, [CC.config.currency]),
    ];
  }

  /** One of the mascot's pie-cut eyes. */
  function jarEye(x) {
    return svgEl("g", { transform: `translate(${x} 128)` }, [
      svgEl("ellipse", { class: "jar-eye", rx: 6.5, ry: 9.5 }),
      svgEl("path", { class: "jar-eye-cut", d: "M0.5,-1 L7,-7.5 L7,1.5 Z" }),
    ]);
  }

  /** The face on the glass: the mascot's eyes, a smile and two blushes. */
  function jarFace() {
    return svgEl("g", {}, [
      svgEl("circle", { class: "jar-cheek", cx: 88, cy: 147, r: 7 }),
      svgEl("circle", { class: "jar-cheek", cx: 152, cy: 147, r: 7 }),
      jarEye(104),
      jarEye(136),
      svgEl("path", { class: "jar-smile", d: "M109,148 Q120,159 131,148" }),
    ]);
  }

  /**
   * @param {HTMLElement} container
   * @param {{ kind: "notes"|"coins", ratio: number, dropLast?: boolean }} options
   */
  function drawJar(container, { kind, ratio, dropLast = false }) {
    const slots = jarSlots(kind);
    const visible = ratio <= 0 ? 0 : Math.max(1, Math.round(Math.min(1, ratio) * slots.length));
    const clipId = `jar-clip-${kind}`;

    const items = slots.slice(0, visible).map((slot, index) => {
      const shape = svgEl("g", dropLast && index === visible - 1 ? { class: "jar-drop" } : {}, kind === "notes" ? noteShape(slot) : coinShape());
      return svgEl("g", { transform: `translate(${slot.x.toFixed(1)} ${slot.y.toFixed(1)}) rotate(${slot.rotation.toFixed(1)})` }, [shape]);
    });

    const jar = svgEl("svg", { viewBox: JAR_VIEW, focusable: "false", "aria-hidden": "true" }, [
      svgEl("defs", {}, [svgEl("clipPath", { id: clipId }, [svgEl("path", { d: JAR_BODY })])]),
      svgEl("path", { class: "jar-glass", d: JAR_BODY }),
      svgEl("g", { "clip-path": `url(#${clipId})` }, items),
      jarFace(),
      svgEl("path", { class: "jar-outline", d: JAR_BODY }),
      svgEl("rect", { class: "jar-lid", x: 59, y: 30, width: 122, height: 34, rx: 11 }),
    ]);
    container.replaceChildren(jar);
  }

  function noteJarRatio(count) {
    const milestone = NOTE_MILESTONES.find((value) => value > count) ?? count;
    return count / milestone;
  }

  /* ---------- rendering ---------- */

  function renderStats() {
    const ready = state.status === "ready";
    const values = {
      notes: ready ? formatNumber(state.data.noteCount) : state.status === "loading" ? "…" : "–",
      fund: ready ? formatMoney(state.data.fundTotal) : state.status === "loading" ? "…" : "–",
    };
    document.querySelectorAll('[data-stat="notes"]').forEach((node) => {
      node.textContent = values.notes;
    });
    document.querySelectorAll('[data-stat="fund"]').forEach((node) => {
      node.replaceChildren(...(ready ? moneyParts(state.data.fundTotal) : [values.fund]));
    });
    document.querySelectorAll("[data-sample]").forEach((node) => {
      node.hidden = !state.sample;
    });
    $("#loadError").hidden = state.status !== "error";
    renderTally();
  }

  /** The baht sign and the figure as separate pieces, so the sign can use the plain text face. */
  const moneyParts = (amount) => [el("span", { class: "currency", text: CC.config.currency }), formatMoney(amount).slice(CC.config.currency.length)];

  /** The line under the mascot: the sentence from content.js with the live count set in bold. */
  function renderTally() {
    const count = state.status === "ready" ? state.data.noteCount : null;
    if (count === null) {
      $("#tally").replaceChildren();
      return;
    }
    if (count === 0) {
      $("#tally").replaceChildren(t("hero.tallyZero"));
      return;
    }
    const [before, after = ""] = t("hero.tally").split("{count}");
    $("#tally").replaceChildren(before, el("strong", { text: formatNumber(count) }), after);
  }

  function renderJars({ dropLast = false } = {}) {
    const data = state.data;
    drawJar($("#noteJar"), { kind: "notes", ratio: data ? noteJarRatio(data.noteCount) : 0, dropLast });

    const goal = data?.settings.fundGoal ?? 0;
    const ratio = data && goal > 0 ? Math.min(1, data.fundTotal / goal) : 0;
    const percent = Math.round(ratio * 100);
    drawJar($("#fundJar"), { kind: "coins", ratio });
    $("#goal").hidden = !(data && goal > 0);
    $("#goalFill").style.transform = `scaleX(${ratio})`;
    $("#goalBar").setAttribute("aria-valuenow", String(percent));
    $("#goalText").textContent = data ? t("fundJar.goal", { percent, goal: formatMoney(goal) }) : "";
  }

  // Slips show names and account details, so the page only says whether there is one.
  function ledgerRow(donation) {
    const slip = donation.hasSlip ? [icon("receipt"), t("ledger.hasSlip")] : [t("ledger.noSlip")];
    return el("li", {}, [
      el("span", { text: formatDay(donation.date) }),
      el("span", { class: "ledger-amount", text: formatMoney(donation.amount) }),
      el("span", { class: "fine ledger-slip" }, slip),
    ]);
  }

  function renderLedger() {
    const donations = state.data?.donations ?? [];
    $("#ledgerList").replaceChildren(...donations.map(ledgerRow));
    $("#receipt").hidden = donations.length === 0;
    $("#ledgerNone").hidden = !(state.data && donations.length === 0);
  }

  const photoCaption = (photo) => pickLang(photo.captionTh, photo.captionEn) || t("photo.untitled");

  function photoPlaceholder() {
    return el("span", { class: "frame-empty" }, [icon("camera"), t("photo.placeholder")]);
  }

  function photoImage(photo, caption) {
    const image = el("img", { src: photo.imageUrl, alt: caption, loading: "lazy", decoding: "async", width: 800, height: 600 });
    image.addEventListener("error", () => image.replaceWith(photoPlaceholder()), { once: true });
    return image;
  }

  function photoFrame(photo, viewableIndex) {
    const caption = photoCaption(photo);
    const body = [
      el("span", { class: "frame-photo" }, [photo.imageUrl ? photoImage(photo, "") : photoPlaceholder()]),
      el("span", { class: "frame-caption", text: caption }),
      el("span", { class: "frame-date", text: formatDay(photo.date) }),
    ];
    if (!photo.imageUrl) return el("div", { class: "frame" }, body);
    return el("button", { class: "frame", type: "button", "aria-label": t("photo.open", { caption }), onclick: () => openLightbox(viewableIndex) }, body);
  }

  const viewablePhotos = () => (state.data?.photos ?? []).filter((photo) => photo.imageUrl);

  /** With no photos yet the whole section stays off the live site; local preview shows where it will be. */
  function renderGallery() {
    const photos = state.data?.photos ?? [];
    const showSection = photos.length > 0 || CC.isLocalPreview();
    $("#photos").hidden = !showSection;
    $('.nav a[href="#photos"]').hidden = !showSection;
    if (photos.length === 0) {
      const empty = el("div", { class: "gallery-empty" }, [
        el("strong", { text: t("photos.emptyTitle") }),
        el("span", { text: t("photos.emptyBody") }),
      ]);
      $("#gallery").replaceChildren(empty);
      return;
    }
    const viewable = viewablePhotos();
    $("#gallery").replaceChildren(...photos.map((photo) => photoFrame(photo, viewable.indexOf(photo))));
  }

  const HTTP_URL = /^https?:\/\//i;
  // A picture the owner uploaded, or one shipped in images/ as a starting value.
  const SHOP_PICTURE_URL = /^(\/api\/images\/[0-9a-f-]{36}|images\/[\w-]+\.(webp|png|jpe?g))$/;
  // A picture that fails to load is taken away rather than shown broken.
  const dropBrokenImage = (event) => event.target.remove();

  function socialLink(social) {
    return el("li", {}, [
      el("a", { href: social.url, target: "_blank", rel: "noopener noreferrer" }, [
        icon(social.icon || "link"),
        el("span", { text: social.name }),
        social.handle ? el("small", { text: social.handle }) : null,
      ]),
    ]);
  }

  /** The shop's channels appear twice: as the way to order, and again in the footer. */
  function renderSocials({ socials }) {
    ["#orderLinks", "#socials"].forEach((list) => $(list).replaceChildren(...socials.map(socialLink)));
    $("#socials").parentElement.hidden = socials.length === 0;
  }

  /* ---------- what the shop has told us about itself ---------- */

  /**
   * The shop details saved on the admin page, or the starting ones in content.js
   * until the first save, with every part present and checked.
   */
  function shopConfig() {
    const shop = currentContent()?.shop ?? CC.config.shop ?? {};
    const text = (value) => String(value ?? "");
    const pair = (value) => ({ th: text(value?.th), en: text(value?.en) });
    const webUrl = (value) => (HTTP_URL.test(text(value)) ? text(value) : "");
    const pictureUrl = (value) => (SHOP_PICTURE_URL.test(text(value)) ? text(value) : "");
    const listOf = (value) => (Array.isArray(value) ? value.filter((item) => item !== null && typeof item === "object") : []);
    return {
      socials: listOf(shop.socials).filter((social) => webUrl(social.url)),
      menu: listOf(shop.menu).map((item) => ({ ...item, photoUrl: pictureUrl(item.photoUrl) })),
      orderSteps: pair(shop.orderSteps),
      shareRule: pair(shop.shareRule),
      owner: { ...pair(shop.owner), name: text(shop.owner?.name), photoUrl: pictureUrl(shop.owner?.photoUrl) },
      home: { ...pair(shop.home), url: webUrl(shop.home?.url) },
    };
  }

  function menuItem(item) {
    const price = Number.isFinite(item.price) ? item.price : null;
    const description = pickLang(item.descTh, item.descEn);
    const soldOut = item.soldOut === true ? el("p", { class: "menu-sold-out", text: t("menu.soldOut") }) : null;
    // The sold-out tag sits on the photo's corner; with no photo it goes under the name.
    const photo = item.photoUrl
      ? el("div", { class: "menu-photo" }, [
          el("img", { src: item.photoUrl, alt: "", loading: "lazy", decoding: "async", width: 400, height: 400, onerror: dropBrokenImage }),
          soldOut,
        ])
      : null;
    return el("li", { class: "menu-item", "data-sold-out": soldOut ? "true" : null }, [
      photo,
      el("div", { class: "menu-body" }, [
        el("p", { class: "menu-name" }, [
          el("span", { text: pickLang(item.th, item.en) }),
          price === null ? null : el("span", { class: "menu-price", text: formatMoney(price) }),
        ]),
        description ? el("p", { class: "menu-desc", text: description }) : null,
        photo ? null : soldOut,
      ]),
    ]);
  }

  function ownerBlock({ owner }) {
    const story = pickLang(owner.th, owner.en);
    if (!owner.name && !story) return null;
    return el("div", { class: "who-block" }, [
      el("h3", { text: t("who.title") }),
      owner.photoUrl ? el("img", { class: "who-photo", src: owner.photoUrl, alt: owner.name, loading: "lazy", width: 240, height: 240, onerror: dropBrokenImage }) : null,
      owner.name ? el("p", { class: "who-name", text: owner.name }) : null,
      story ? el("p", { text: story }) : null,
    ]);
  }

  /** Shown once the shop has described the home; its name alone is already in the first step. */
  function homeBlock({ home }) {
    const about = pickLang(home.th, home.en);
    if (!about) return null;
    const name = homeName();
    return el("div", { class: "who-block" }, [
      el("h3", { text: t("home.title") }),
      name ? el("p", { class: "who-name", text: name }) : null,
      about ? el("p", { text: about }) : null,
      home.url ? el("p", {}, [el("a", { class: "btn-text", href: home.url, target: "_blank", rel: "noopener noreferrer", text: t("home.link") })]) : null,
    ]);
  }

  /** One builder per part of config.shop. Each returns what to show, or null when there is nothing yet. */
  const SHOP_PARTS = Object.freeze({
    orderSteps: ({ orderSteps }) => {
      const steps = pickLang(orderSteps.th, orderSteps.en);
      return steps ? el("p", { class: "order-steps", text: steps }) : null;
    },
    menu: ({ menu }) =>
      menu.length > 0 ? el("div", {}, [el("h3", { class: "menu-title", text: t("menu.title") }), el("ul", { class: "menu-grid" }, menu.map(menuItem))]) : null,
    shareRule: ({ shareRule }) => {
      const rule = pickLang(shareRule.th, shareRule.en);
      return rule ? el("p", { class: "share-rule", text: rule }) : null;
    },
    owner: ownerBlock,
    home: homeBlock,
  });

  /** The dashed "waiting on the shop" box. Only ever drawn in local preview. */
  function slotBox(part) {
    return el("div", { class: "slot" }, [
      el("span", { class: "slot-label", text: t("slot.label") }),
      el("strong", { text: t(`slot.${part}`) }),
      el("em", { text: t("slot.note") }),
    ]);
  }

  function renderShop() {
    const shop = shopConfig();
    const showGaps = CC.isLocalPreview();
    renderSocials(shop);
    Object.entries(SHOP_PARTS).forEach(([part, build]) => {
      const content = build(shop);
      const children = [content ?? (showGaps ? slotBox(part) : null)].filter(Boolean);
      const holder = $(`#${part}`);
      holder.replaceChildren(...children);
      holder.hidden = children.length === 0;
    });
    const nobodyYet = $("#owner").hidden && $("#home").hidden;
    $("#who").hidden = nobodyYet;
    $("#letter").classList.toggle("has-who", !nobodyYet);
  }

  function render(options) {
    renderStats();
    renderJars(options);
    renderLedger();
    renderGallery();
    renderShop();
  }

  /* ---------- lightbox ---------- */

  function showLightboxPhoto() {
    const photos = viewablePhotos();
    const photo = photos[state.lightboxIndex];
    if (!photo) return;
    const caption = photoCaption(photo);
    $("#lightboxFrame").replaceChildren(el("img", { src: photo.imageUrl, alt: caption }));
    $("#lightboxCaption").textContent = `${caption} · ${formatDay(photo.date)}`;
    const single = photos.length < 2;
    $("#lightboxPrev").hidden = single;
    $("#lightboxNext").hidden = single;
  }

  function openLightbox(index) {
    setState({ lightboxIndex: index });
    showLightboxPhoto();
    $("#lightbox").showModal();
  }

  function stepLightbox(direction) {
    const total = viewablePhotos().length;
    if (total === 0) return;
    setState({ lightboxIndex: (state.lightboxIndex + direction + total) % total });
    showLightboxPhoto();
  }

  /* ---------- the note letter ---------- */

  const noteFields = () => ({
    message: $("#noteMessage"),
    name: $("#noteName"),
    website: $("#noteWebsite"),
    error: $("#noteError"),
    submit: $("#noteSubmit"),
    label: $("#noteSubmitLabel"),
  });

  function updateCounter() {
    $("#noteCounter").textContent = `${[...$("#noteMessage").value].length} / ${NOTE_MAX}`;
  }

  function showNoteError(key) {
    const { error, message } = noteFields();
    error.textContent = key ? t(key) : "";
    error.hidden = !key;
    message.setAttribute("aria-invalid", String(Boolean(key)));
  }

  function showNoteForm() {
    $("#noteForm").hidden = false;
    $("#noteSuccess").hidden = true;
    $("#noteSample").hidden = !state.sample;
    showNoteError(null);
    updateCounter();
  }

  function openNote() {
    showNoteForm();
    $("#noteDialog").showModal();
    $("#noteMessage").focus();
  }

  function renderSending() {
    const { submit, label } = noteFields();
    submit.disabled = state.sending;
    label.textContent = t(state.sending ? "note.sending" : "note.submit");
  }

  function setSending(sending) {
    setState({ sending });
    renderSending();
  }

  async function saveNote(note) {
    if (!state.sample) return (await api("/api/notes", { method: "POST", json: note })).noteCount;
    const saved = [...readSampleNotes(), { message: note.message, name: note.name, at: new Date().toISOString() }];
    try {
      window.localStorage.setItem(SAMPLE_NOTES_KEY, JSON.stringify(saved));
    } catch {
      // Preview only: if storage is blocked the note still counts for this visit.
    }
    return state.data.noteCount + 1;
  }

  function showNoteSaved(noteCount) {
    // The dialog can be used before the page data arrives; then there is no total to update yet.
    if (state.data) setState({ data: { ...state.data, noteCount } });
    $("#noteForm").reset();
    $("#noteForm").hidden = true;
    $("#noteSuccessCount").textContent = t("note.successCount", { count: formatNumber(noteCount) });
    $("#noteSuccess").hidden = false;
    $("#noteSuccess").focus();
    renderStats();
    renderJars({ dropLast: true });
  }

  async function submitNote(event) {
    event.preventDefault();
    if (state.sending) return;
    const { message, name, website } = noteFields();
    const text = message.value.trim();
    if (text === "") {
      showNoteError("note.errorEmpty");
      message.focus();
      return;
    }

    showNoteError(null);
    setSending(true);
    try {
      showNoteSaved(await saveNote({ message: text, name: name.value.trim(), lang: CC.getLang(), website: website.value }));
    } catch (error) {
      showNoteError(NOTE_ERRORS[error.code] ?? "note.errorGeneric");
    } finally {
      setSending(false);
    }
  }

  /* ---------- page furniture ---------- */

  function bindEvents() {
    CC.bindLanguageButtons();
    document.querySelectorAll("dialog").forEach(CC.wireDialog);
    document.querySelectorAll("[data-open-note]").forEach((button) => button.addEventListener("click", openNote));

    $("#noteForm").addEventListener("submit", submitNote);
    $("#noteMessage").addEventListener("input", () => {
      updateCounter();
      showNoteError(null);
    });
    $("#noteAgain").addEventListener("click", () => {
      showNoteForm();
      $("#noteMessage").focus();
    });
    $("#retryLoad").addEventListener("click", loadData);

    $("#lightboxPrev").addEventListener("click", () => stepLightbox(-1));
    $("#lightboxNext").addEventListener("click", () => stepLightbox(1));
    $("#lightbox").addEventListener("keydown", (event) => {
      if (event.key === "ArrowLeft") stepLightbox(-1);
      if (event.key === "ArrowRight") stepLightbox(1);
    });

    document.addEventListener("cc:lang", () => {
      refreshSharedText();
      render();
      renderSending();
    });
  }

  function start() {
    CC.applyIcons();
    refreshSharedText(); // fills the page text, with the home's fallback name until the data arrives
    bindEvents();
    render();
    loadData();
  }

  start();
})();
