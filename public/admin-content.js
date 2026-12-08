/* The content editors on the admin page, saved to the Cloudflare database:
     "เมนู"             the cookie menu: pictures, names, prices, sold out
     "ร้าน"             channels, how to order, the profit rule, the owner, the home
     "แก้คำบนหน้าเว็บ"  every sentence on the public page, in Thai and English
   The menu and the shop details are one document on the server. Each tab
   saves its own part on top of the last stored copy, so saving one tab never
   publishes half-finished edits from the other.
   admin.js calls mount() once with its helpers, and load() after signing in.
   Rows are plain form fields that are read back on save, so typing never
   redraws the field under the cursor. */

(() => {
  "use strict";

  const CC = window.ChipCity;
  const { el, icon, api } = CC;

  // Must match CONTENT_LIMITS in worker/content.js.
  const MAX = Object.freeze({ socials: 8, menu: 30, socialName: 30, socialHandle: 40, url: 300, menuName: 60, menuDesc: 200, price: 100_000, text: 1500 });
  const SOCIAL_ICONS = Object.freeze([
    { value: "instagram", label: "Instagram" },
    { value: "tiktok", label: "TikTok" },
    { value: "facebook", label: "Facebook" },
    { value: "line", label: "LINE" },
    { value: "link", label: "ลิงก์อื่นๆ" },
  ]);
  // Page wording grouped by the part of the page it belongs to. The last group takes any key not listed.
  const TEXT_GROUPS = Object.freeze([
    { title: "ส่วนบนสุดของหน้า", prefixes: ["hero", "bubble"] },
    { title: "อยากกินคุกกี้ไหม และเมนู", prefixes: ["order", "menu"] },
    { title: "เงินกับโน้ตไปไหนบ้าง", prefixes: ["letter", "who", "home"] },
    { title: "โหลโน้ต โหลเงิน และรายการโอน", prefixes: ["jars", "noteJar", "fundJar", "ledger"] },
    { title: "รูปจากวันไปส่งคุกกี้", prefixes: ["photos", "photo", "lightbox"] },
    { title: "หน้าต่างเขียนโน้ต", prefixes: ["note"] },
    { title: "เมนูด้านบน ท้ายเว็บ และข้อความทั่วไป", prefixes: [] },
  ]);
  const PREVIEW_ONLY_TEXT = "slot."; // the "waiting on the shop" boxes, never seen on the live site
  const TEXTAREA_CHARS_PER_ROW = 45;
  const TEXTAREA_MAX_ROWS = 6;
  const HTTP_URL = /^https?:\/\/\S+$/i;
  const PRICE = /^\d{1,6}$/;
  const PLACEHOLDER = /\{\w+\}/g;
  // What each {placeholder} becomes on the page, so the owner knows why it must stay.
  const PLACEHOLDER_MEANING = Object.freeze({
    "{orphanage}": "ชื่อบ้านเด็ก",
    "{count}": "จำนวนโน้ต",
    "{goal}": "เป้ายอดโอน",
    "{percent}": "เปอร์เซ็นต์",
    "{date}": "วันที่",
    "{caption}": "คำบรรยายรูป",
  });
  // Wording that screen readers read out but the page never shows.
  const UNSEEN_KEYS = new Set([
    "hero.mascotAlt", "noteJar.alt", "fundJar.alt", "fundJar.goalLabel", "photo.open",
    "lang.label", "nav.home", "nav.main", "common.close", "lightbox.prev", "lightbox.next", "lightbox.title",
  ]);
  const EDITORS = Object.freeze(["menu", "shop", "text"]);
  const STATUS = Object.freeze({
    neverSaved: "ยังไม่เคยบันทึก หน้าเว็บแสดงตามที่เห็นในหน้านี้",
    dirty: "แก้แล้ว ยังไม่ได้บันทึก",
    saved: "บันทึกแล้ว หน้าเว็บแสดงตามนี้",
    uploading: "กำลังอัปโหลดรูป…",
    waitForUpload: "รอให้รูปอัปโหลดเสร็จก่อน แล้วค่อยกดบันทึก",
  });
  const changedStatus = (count) => `แก้ไป ${count} จุด ยังไม่ได้บันทึก`;
  const FOLD = Object.freeze({ filled: "ใส่แล้ว", empty: "ยังว่าง" });
  const ENGLISH_FOLD = "ภาษาอังกฤษ (ไม่ใส่ก็ได้)";
  // The tab each editor sits under: the wording editor opens from the shop tab.
  const TAB_OF = Object.freeze({ menu: "menu", shop: "shop", text: "shop" });
  // The home's name is a site setting, not part of the shop document, but it is typed in the shop tab.
  const HOME_NAMES = Object.freeze({ orphanageTh: "#settingOrphanageTh", orphanageEn: "#settingOrphanageEn" });

  const $ = (selector) => document.querySelector(selector);
  const rowsOf = (selector) => [...$(selector).children];
  const control = (row, name) => row.querySelector(`[data-field="${name}"]`);
  const formOf = (editor) => $(`#${editor}Form`);
  const perEditor = (value) => Object.freeze(Object.fromEntries(EDITORS.map((editor) => [editor, value])));
  const withEditor = (byEditor, editor, value) => Object.freeze({ ...byEditor, [editor]: value });

  /** Editor state. Replaced, never edited in place. */
  let state = Object.freeze({
    dirty: perEditor(false),
    edits: perEditor(0), // every change, so a save can tell whether something changed while it ran
    changed: perEditor(0), // separate fields changed since the last save, for the save bar
    uploads: perEditor(0),
    shopSaved: false,
    savedShop: null, // the shop document as last stored; null until the first save
  });
  const setState = (patch) => {
    state = Object.freeze({ ...state, ...patch });
  };

  /** attempt, submitOnce, shrinkImage, showFieldError, confirmButton, oneAtATime, saveSettings and settings from admin.js. */
  let helpers = null;

  /* ---------- save status ---------- */

  function statusText(editor) {
    if (state.uploads[editor] > 0) return STATUS.uploading;
    if (state.dirty[editor]) return state.changed[editor] > 0 ? changedStatus(state.changed[editor]) : STATUS.dirty;
    if (editor !== "text" && !state.shopSaved) return STATUS.neverSaved;
    return STATUS.saved;
  }

  /** A clean bar stays at the end of the form; only unsaved edits make it follow the screen. */
  function renderStatus(editor) {
    $(`#${editor}Status`).textContent = statusText(editor);
    $(`#${editor}Status`).closest(".save-bar").dataset.dirty = String(state.dirty[editor]);
    renderTabMarks();
  }

  /** A dot on a tab that holds unsaved edits, so leaving them behind is noticed. Read out too. */
  function renderTabMarks() {
    [...new Set(Object.values(TAB_OF))].forEach((tab) => {
      const unsaved = EDITORS.some((editor) => TAB_OF[editor] === tab && state.dirty[editor]);
      const button = $(`#tab-${tab}`);
      button.dataset.unsaved = String(unsaved);
      if (unsaved) button.setAttribute("aria-label", `${button.textContent.trim()} มีที่แก้ยังไม่ได้บันทึก`);
      else button.removeAttribute("aria-label");
    });
  }

  /** Counts edits, so a save can tell whether something changed while it ran. */
  function countEdit(editor) {
    setState({ edits: withEditor(state.edits, editor, state.edits[editor] + 1) });
  }

  /** Marks an editor unsaved. A field counts once towards "แก้ไป N จุด", however much is typed in it. */
  function markEdited(editor, node = null) {
    countEdit(editor);
    const firstTime = node === null || node.dataset.touched !== "true";
    if (node) node.dataset.touched = "true";
    setState({
      dirty: withEditor(state.dirty, editor, true),
      changed: firstTime ? withEditor(state.changed, editor, state.changed[editor] + 1) : state.changed,
    });
    renderStatus(editor);
  }

  /** Shows what was stored, unless something was edited while the save ran: that stays marked unsaved. */
  function afterSave(editor, editsBefore, refill) {
    if (state.edits[editor] === editsBefore) {
      refill();
      formOf(editor).querySelectorAll("[data-touched]").forEach((node) => node.removeAttribute("data-touched"));
      setState({ dirty: withEditor(state.dirty, editor, false), changed: withEditor(state.changed, editor, 0) });
    }
    renderStatus(editor);
  }

  /** Opens every fold around a field, the outer section as well as its English part. */
  function openFolds(node) {
    for (let fold = node.closest("details"); fold; fold = fold.parentElement.closest("details")) fold.open = true;
  }

  /** Points at the field that needs fixing and says why. */
  function showProblem(problem, errorSelector) {
    problem.input.setAttribute("aria-invalid", "true");
    openFolds(problem.input);
    problem.input.focus();
    problem.input.scrollIntoView({ block: "center" });
    helpers.showFieldError(errorSelector, problem.message);
  }

  /* ---------- folds: say what is filled in without opening them ---------- */

  const TYPED = 'input:not([type="checkbox"]):not([type="file"]):not([type="hidden"]), textarea';

  function refreshFold(fold) {
    const label = fold.querySelector(":scope > summary .fold-state");
    if (!label) return;
    const list = fold.dataset.countList ? $(fold.dataset.countList) : null;
    const typed = [...fold.querySelectorAll(TYPED)].some((input) => input.value.trim() !== "");
    const pictured = [...fold.querySelectorAll(".photo-field")].some((holder) => Boolean(holder.dataset.photo));
    const filled = list ? list.children.length > 0 : typed || pictured;
    const english = fold.classList.contains("fold-en"); // its summary already says it may stay empty
    label.textContent = list && filled ? `${list.children.length} ${fold.dataset.countUnit}` : filled ? FOLD.filled : english ? "" : FOLD.empty;
    label.dataset.filled = String(filled);
  }

  const refreshFolds = (root) => root.querySelectorAll("details.fold, details.fold-en").forEach(refreshFold);

  /* ---------- small builders ---------- */

  let fieldCount = 0;

  /** A labelled control; each gets its own id so its label points at it. */
  function field(label, input) {
    fieldCount += 1;
    input.id = `content-field-${fieldCount}`;
    return el("div", { class: "field" }, [el("label", { class: "field-label", for: input.id, text: label }), input]);
  }

  const textInput = (name, value, attrs = {}) =>
    el("input", { class: "input", type: "text", "data-field": name, value: String(value ?? ""), ...attrs });

  function toolButton(iconName, label, onclick, extraClass = "") {
    return el("button", { class: `tool ${extraClass}`.trim(), type: "button", onclick }, [icon(iconName), label]);
  }

  /** English is optional everywhere, so it folds away under a line that says so. */
  function englishFold(children) {
    return el("details", { class: "fold-en" }, [
      el("summary", {}, [icon("chevron"), el("span", { text: ENGLISH_FOLD }), el("span", { class: "fold-state" })]),
      ...children,
    ]);
  }

  /* ---------- repeating rows: channels and menu items ---------- */

  const LISTS = Object.freeze({
    social: { list: "#socialList", add: "#addSocial", max: MAX.socials, build: socialRow, editor: "shop", empty: null },
    menu: { list: "#menuList", add: "#addMenuItem", max: MAX.menu, build: menuRow, editor: "menu", empty: "#menuEmpty" },
  });

  /** The first row cannot go up and the last cannot go down; a full list cannot grow. */
  function refreshListTools(kind) {
    const { list, add, max, empty } = LISTS[kind];
    const rows = rowsOf(list);
    $(add).disabled = rows.length >= max;
    if (empty) $(empty).hidden = rows.length > 0;
    rows.forEach((row, index) => {
      row.querySelector(".row-up").disabled = index === 0;
      row.querySelector(".row-down").disabled = index === rows.length - 1;
    });
  }

  function listChanged(kind, row = null) {
    const { editor } = LISTS[kind];
    refreshListTools(kind);
    refreshFolds(formOf(editor));
    markEdited(editor, row);
  }

  function addRow(kind) {
    const { list, build } = LISTS[kind];
    const row = build({});
    $(list).append(row);
    listChanged(kind, row);
    row.querySelector(".input[data-field]")?.focus();
  }

  /** Up, down and remove for one row. Moving keeps the keyboard on the row's tools. */
  function rowTools(row, kind) {
    const move = (direction) => (event) => {
      const sibling = direction < 0 ? row.previousElementSibling : row.nextElementSibling;
      if (!sibling) return;
      const pressed = event.currentTarget;
      if (direction < 0) sibling.before(row);
      else sibling.after(row);
      listChanged(kind, row);
      // A row moved to the top or bottom disables the button just pressed; keep focus on a working one.
      (pressed.disabled ? pressed.parentElement.querySelector(".tool:not(:disabled)") : pressed).focus();
    };
    const remove = () => {
      const next = row.nextElementSibling ?? row.previousElementSibling;
      row.remove();
      (next?.querySelector("[data-field]") ?? $(LISTS[kind].add)).focus();
      listChanged(kind);
    };
    return el("div", { class: "row-tools" }, [
      toolButton("up", "เลื่อนขึ้น", move(-1), "row-up"),
      toolButton("down", "เลื่อนลง", move(1), "row-down"),
      helpers.confirmButton("เอาออก", "กดอีกครั้งเพื่อเอาออก", remove),
    ]);
  }

  function socialRow(social) {
    const row = el("li", { class: "repeat-row" });
    const current = social.icon ?? "link";
    const iconSelect = el("select", { class: "input", "data-field": "icon" },
      SOCIAL_ICONS.map((option) => el("option", { value: option.value, text: option.label, selected: option.value === current })));
    row.append(
      el("p", { class: "row-title", text: "ช่องทางที่" }),
      el("div", { class: "field-grid" }, [
        field("ไอคอน", iconSelect),
        field("ชื่อที่แสดง", textInput("name", social.name, { maxlength: MAX.socialName, placeholder: "เช่น Instagram" })),
        field("ชื่อบัญชี (ไม่ใส่ก็ได้)", textInput("handle", social.handle, { maxlength: MAX.socialHandle, placeholder: "เช่น @the.chipcity" })),
        field("ลิงก์", textInput("url", social.url, { type: "url", inputmode: "url", maxlength: MAX.url, placeholder: "https://", spellcheck: "false" })),
      ]),
      rowTools(row, "social"),
    );
    return row;
  }

  /** A folded menu item still shows its name, price and sold-out box, the parts changed most. */
  function menuRow(item) {
    const row = el("li", { class: "repeat-row menu-row" });
    const named = Boolean(item.th || item.en);
    row.append(
      el("div", { class: "row-head" }, [
        el("p", { class: "row-title", text: "เมนูที่" }),
        el("p", { class: "row-summary" }),
        el("label", { class: "check" }, [
          el("input", { type: "checkbox", "data-field": "soldOut", checked: item.soldOut === true }),
          "หมดชั่วคราว",
        ]),
      ]),
      el("details", { class: "row-body", open: !named }, [
        el("summary", {}, [icon("chevron"), "แก้รูป ชื่อ ราคา หรือเอาออก"]),
        photoField("รูปคุกกี้ (ไม่ใส่ก็ได้)", item.photo, "menu"),
        el("div", { class: "field-grid" }, [
          field("ชื่อเมนู", textInput("th", item.th, { maxlength: MAX.menuName, placeholder: "เช่น ช็อกโกแลตชิป" })),
          field("ราคา (บาท)", textInput("price", item.price ?? "", { inputmode: "numeric", maxlength: 6, placeholder: "ไม่ใส่ก็ได้" })),
        ]),
        field("รายละเอียดสั้นๆ (ไม่ใส่ก็ได้)", textInput("descTh", item.descTh, { maxlength: MAX.menuDesc })),
        englishFold([
          field("ชื่อเมนู (English)", textInput("en", item.en, { maxlength: MAX.menuName, lang: "en" })),
          field("รายละเอียดสั้นๆ (English)", textInput("descEn", item.descEn, { maxlength: MAX.menuDesc, lang: "en" })),
        ]),
        rowTools(row, "menu"),
      ]),
    );
    refreshMenuSummary(row);
    return row;
  }

  function refreshMenuSummary(row) {
    const name = control(row, "th").value.trim() || control(row, "en").value.trim();
    const price = control(row, "price").value.trim();
    row.querySelector(".row-summary").textContent = [name || "ยังไม่มีชื่อ", price ? `${price} บาท` : ""].filter(Boolean).join(" · ");
  }

  /* ---------- pictures ---------- */

  /** Picks, uploads and shows one picture for an editor. The stored picture's id sits in data-photo. */
  function photoField(label, photoId, editor) {
    fieldCount += 1;
    const pickerId = `content-field-${fieldCount}`;
    const picker = el("input", { class: "sr-only", id: pickerId, type: "file", accept: "image/jpeg,image/png,image/webp", "aria-label": label });
    const pickText = el("span");
    const preview = el("label", { class: "photo-field-preview", for: pickerId });
    const remove = toolButton("trash", "เอารูปออก", null, "tool-danger");
    const holder = el("div", { class: "photo-field" }, [
      preview,
      el("div", { class: "photo-field-controls" }, [
        el("p", { class: "field-label", text: label }),
        el("div", { class: "photo-field-buttons" }, [el("label", { class: "btn btn-ghost btn-small photo-pick" }, [picker, icon("camera"), pickText]), remove]),
        el("p", { class: "fine", text: "รูปสี่เหลี่ยมจัตุรัสสวยที่สุด เว็บย่อรูปให้เอง" }),
      ]),
    ]);
    const show = (id) => {
      holder.dataset.photo = id;
      preview.replaceChildren(id ? el("img", { src: `/api/images/${id}`, alt: "" }) : el("span", { text: "กดเพื่อเลือกรูป" }));
      pickText.textContent = id ? "เปลี่ยนรูป" : "เลือกรูป";
      remove.hidden = !id;
    };
    const changed = () => {
      refreshFolds(formOf(editor));
      markEdited(editor, holder);
    };
    picker.addEventListener("change", () => uploadPhoto(picker, editor, (id) => {
      show(id);
      changed();
    }));
    remove.addEventListener("click", () => {
      show("");
      changed();
    });
    show(photoId || "");
    return holder;
  }

  async function uploadPhoto(picker, editor, done) {
    const file = picker.files[0];
    if (!file) return;
    countEdit(editor); // a save that finishes before this upload must not redraw the field it lands in
    setState({ uploads: withEditor(state.uploads, editor, state.uploads[editor] + 1) });
    renderStatus(editor);
    try {
      await helpers.attempt(async () => {
        const form = new FormData();
        form.set("image", await helpers.shrinkImage(file));
        const { id } = await api("/api/admin/content/images", { method: "POST", form });
        done(id);
      }, `#${editor}Error`);
    } finally {
      picker.value = "";
      setState({ uploads: withEditor(state.uploads, editor, state.uploads[editor] - 1) });
      renderStatus(editor);
    }
  }

  /* ---------- the shop document: menu tab and shop tab ---------- */

  // Shop tab fields: element id -> where its value lives in the shop document.
  const SHOP_FIELDS = Object.freeze({
    orderStepsTh: ["orderSteps", "th"],
    orderStepsEn: ["orderSteps", "en"],
    shareRuleTh: ["shareRule", "th"],
    shareRuleEn: ["shareRule", "en"],
    ownerName: ["owner", "name"],
    ownerStoryTh: ["owner", "th"],
    ownerStoryEn: ["owner", "en"],
    homeAboutTh: ["home", "th"],
    homeAboutEn: ["home", "en"],
    homeUrl: ["home", "url"],
  });

  /** The starting details from content.js, for a shop that has never saved. Its pictures are site files, not uploads. */
  function startingShop() {
    const shop = CC.config.shop ?? {};
    return { ...shop, owner: { ...shop.owner, photo: "" }, menu: (shop.menu ?? []).map((item) => ({ ...item, photo: "" })) };
  }

  function fillMenu(shop) {
    $("#menuList").replaceChildren(...(shop.menu ?? []).map(menuRow));
    refreshListTools("menu");
    refreshFolds(formOf("menu"));
  }

  function fillShopDetails(shop) {
    Object.entries(SHOP_FIELDS).forEach(([id, [part, key]]) => {
      $(`#${id}`).value = String(shop[part]?.[key] ?? "");
    });
    $("#socialList").replaceChildren(...(shop.socials ?? []).map(socialRow));
    $("#ownerPhotoSlot").replaceChildren(photoField("รูปคนทำร้าน (ไม่ใส่ก็ได้)", shop.owner?.photo, "shop"));
    refreshListTools("social");
    refreshFolds(formOf("shop"));
  }

  function fillHomeNames(settings) {
    Object.entries(HOME_NAMES).forEach(([key, selector]) => {
      $(selector).value = String(settings[key] ?? "");
    });
    refreshFolds(formOf("shop"));
  }

  const readHomeNames = () => Object.fromEntries(Object.entries(HOME_NAMES).map(([key, selector]) => [key, $(selector).value.trim()]));

  function collectMenu() {
    return rowsOf("#menuList").map((row) => ({
      th: control(row, "th").value,
      en: control(row, "en").value,
      descTh: control(row, "descTh").value,
      descEn: control(row, "descEn").value,
      price: control(row, "price").value.trim(),
      photo: row.querySelector(".photo-field").dataset.photo,
      soldOut: control(row, "soldOut").checked,
    }));
  }

  function collectShopDetails() {
    const parts = Object.entries(SHOP_FIELDS).reduce((shop, [id, [part, key]]) => ({ ...shop, [part]: { ...shop[part], [key]: $(`#${id}`).value } }), {});
    return {
      ...parts,
      owner: { ...parts.owner, photo: $("#ownerPhotoSlot .photo-field").dataset.photo },
      socials: rowsOf("#socialList").map((row) => ({
        icon: control(row, "icon").value,
        name: control(row, "name").value,
        handle: control(row, "handle").value,
        url: control(row, "url").value.trim(),
      })),
    };
  }

  /** One tab's part, laid over the last stored document; the other tab's unsaved edits stay on screen only. */
  async function storeShopPart(part) {
    const base = state.savedShop ?? startingShop();
    const shop = part === "menu" ? { ...base, menu: collectMenu() } : { ...base, ...collectShopDetails(), menu: base.menu ?? [] };
    const saved = await api("/api/admin/content/shop", { method: "PUT", json: shop });
    setState({ shopSaved: true, savedShop: saved });
    return saved;
  }

  /** Set in mount(): saves take turns, so a menu save and a shop save never overwrite each other. */
  let saveShopPart = null;

  /** Saved through the settings route, and only when it changed. */
  async function saveHomeNames() {
    const typed = readHomeNames();
    const stored = helpers.settings();
    const unchanged = stored !== null && Object.keys(HOME_NAMES).every((key) => typed[key] === String(stored[key] ?? ""));
    return unchanged ? stored : helpers.saveSettings(typed);
  }

  const blank = (input) => input.value.trim() === "";
  const notWeb = (input) => !HTTP_URL.test(input.value.trim());
  const badPrice = (input) => !blank(input) && !(PRICE.test(input.value.trim()) && Number(input.value) <= MAX.price);
  const firstProblem = (checks) => checks.find((check) => check.bad(check.input)) ?? null;

  /** The first field the server would refuse, found here so the right row can be pointed at. */
  function menuProblem() {
    return firstProblem(rowsOf("#menuList").flatMap((row, index) => [
      { input: control(row, "th"), bad: (input) => blank(input) && blank(control(row, "en")), message: `เมนูที่ ${index + 1}: ใส่ชื่อเมนูอย่างน้อยหนึ่งภาษา` },
      { input: control(row, "price"), bad: badPrice, message: `เมนูที่ ${index + 1}: ราคาใส่เป็นตัวเลขเต็มบาท ไม่เกิน 100,000 หรือเว้นว่างไว้` },
    ]));
  }

  function shopProblem() {
    return firstProblem([
      ...rowsOf("#socialList").flatMap((row, index) => [
        { input: control(row, "name"), bad: blank, message: `ช่องทางที่ ${index + 1}: ใส่ชื่อที่จะแสดงด้วย เช่น Instagram` },
        { input: control(row, "url"), bad: notWeb, message: `ช่องทางที่ ${index + 1}: ลิงก์ต้องขึ้นต้นด้วย https://` },
      ]),
      { input: $("#homeUrl"), bad: (input) => !blank(input) && notWeb(input), message: "ลิงก์บ้านเด็กต้องขึ้นต้นด้วย https://" },
    ]);
  }

  /** Checks shared by both tabs before anything is sent. Returns false when the save must wait. */
  function readyToSave(editor, findProblem) {
    if (state.uploads[editor] > 0) {
      helpers.showFieldError(`#${editor}Error`, STATUS.waitForUpload);
      return false;
    }
    const problem = findProblem();
    if (problem) showProblem(problem, `#${editor}Error`);
    return problem === null;
  }

  async function submitMenu(event) {
    await helpers.submitOnce(event, async () => {
      if (!readyToSave("menu", menuProblem)) return;
      const editsBefore = state.edits.menu;
      const saved = await saveShopPart("menu");
      afterSave("menu", editsBefore, () => fillMenu(saved));
      renderStatus("shop"); // a first save ends "never saved" there too
    }, "#menuError");
  }

  async function submitShop(event) {
    await helpers.submitOnce(event, async () => {
      if (!readyToSave("shop", shopProblem)) return;
      const editsBefore = state.edits.shop;
      // The names go first: if they are refused, nothing on this tab has gone live yet.
      const settings = await saveHomeNames();
      const saved = await saveShopPart("shop");
      afterSave("shop", editsBefore, () => {
        fillShopDetails(saved);
        fillHomeNames(settings);
      });
      renderStatus("menu");
    }, "#shopError");
  }

  /* ---------- page wording ---------- */

  const editableKeys = () => Object.keys(CC.text).filter((key) => !key.startsWith(PREVIEW_ONLY_TEXT));
  const placeholdersIn = (text) => [...new Set(String(text ?? "").match(PLACEHOLDER) ?? [])];
  const wordingInput = (item, lang) => item.querySelector(`[data-lang="${lang}"]`);

  function groupIndexOf(key) {
    const prefix = key.split(".")[0];
    const index = TEXT_GROUPS.findIndex((group) => group.prefixes.includes(prefix));
    return index === -1 ? TEXT_GROUPS.length - 1 : index;
  }

  /** The value the owner typed when it differs from the starting text, else "". */
  function changedWording(item, lang) {
    const value = wordingInput(item, lang).value.trim();
    const original = String(CC.text[item.dataset.key]?.[lang] ?? "").trim();
    return value !== "" && value !== original ? value : "";
  }

  const describePlaceholder = (name) => (PLACEHOLDER_MEANING[name] ? `${name} (${PLACEHOLDER_MEANING[name]})` : name);

  /** A box as tall as the longer language of the key needs, so no sentence is cut off. */
  function wordingControl(key, lang, value) {
    const longest = Math.max(...["th", "en"].map((code) => String(CC.text[key][code] ?? "").length));
    const rows = Math.min(TEXTAREA_MAX_ROWS, Math.max(1, Math.ceil(longest / TEXTAREA_CHARS_PER_ROW)));
    return el("textarea", { class: "input", "data-lang": lang, lang, maxlength: MAX.text, rows, text: value });
  }

  function textItem(key, override) {
    const original = CC.text[key];
    const needs = placeholdersIn(`${original.th} ${original.en}`);
    const item = el("div", { class: "text-item", "data-key": key });
    item.append(
      field("ไทย", wordingControl(key, "th", override?.th || original.th)),
      field("English", wordingControl(key, "en", override?.en || original.en)),
      el("div", { class: "text-meta" }, [
        UNSEEN_KEYS.has(key) ? el("p", { class: "fine", text: "ไม่เห็นบนหน้าเว็บ โปรแกรมอ่านหน้าจออ่านให้คนที่มองไม่เห็นฟัง" }) : null,
        needs.length > 0 ? el("p", { class: "fine", text: `ต้องมี ${needs.map(describePlaceholder).join(" ")} อยู่ในข้อความ` }) : null,
        el("p", { class: "fine text-original", hidden: true }),
        toolButton("undo", "ใช้ข้อความเดิม", () => resetWording(item)),
      ]),
    );
    refreshTextItem(item);
    return item;
  }

  function refreshTextItem(item) {
    const original = CC.text[item.dataset.key];
    const changed = changedWording(item, "th") !== "" || changedWording(item, "en") !== "";
    item.dataset.changed = String(changed);
    const note = item.querySelector(".text-original");
    note.textContent = `เดิม: ${original.th} / ${original.en}`;
    note.hidden = !changed;
    item.querySelector(".text-meta .tool").hidden = !changed;
  }

  function resetWording(item) {
    ["th", "en"].forEach((lang) => {
      wordingInput(item, lang).value = CC.text[item.dataset.key][lang];
    });
    refreshTextItem(item);
    wordingInput(item, "th").focus();
    markEdited("text");
  }

  function fillText(overrides) {
    const own = (key) => (Object.hasOwn(overrides, key) ? overrides[key] : null);
    const keys = editableKeys();
    const groups = TEXT_GROUPS.map((group, index) => ({ ...group, keys: keys.filter((key) => groupIndexOf(key) === index) }));
    $("#textGroups").replaceChildren(
      ...groups
        .filter((group) => group.keys.length > 0)
        .map((group) => el("section", { class: "text-group" }, [el("h3", { text: group.title }), ...group.keys.map((key) => textItem(key, own(key)))])),
    );
    filterText();
  }

  function collectText() {
    const entries = [...document.querySelectorAll("#textGroups .text-item")].map((item) => [
      item.dataset.key,
      { th: changedWording(item, "th"), en: changedWording(item, "en") },
    ]);
    return Object.fromEntries(entries.filter(([, wording]) => wording.th !== "" || wording.en !== ""));
  }

  /** A changed sentence that lost a {placeholder} would show without its number or name. */
  function textProblem() {
    const items = [...document.querySelectorAll('#textGroups .text-item[data-changed="true"]')];
    const checks = items.flatMap((item) =>
      ["th", "en"].map((lang) => {
        const value = changedWording(item, lang);
        const missing = placeholdersIn(CC.text[item.dataset.key][lang]).filter((name) => value !== "" && !value.includes(name));
        return { input: wordingInput(item, lang), missing };
      }),
    );
    const found = checks.find((check) => check.missing.length > 0);
    return found ? { input: found.input, message: `ข้อความนี้ต้องมี ${found.missing.map(describePlaceholder).join(" ")} อยู่ด้วย อย่าลบออก เว็บจะใส่ค่าให้ตรงนี้เอง` } : null;
  }

  function matchesFilter(item, query, changedOnly) {
    if (changedOnly && item.dataset.changed !== "true") return false;
    if (query === "") return true;
    const original = CC.text[item.dataset.key];
    const words = [original.th, original.en, wordingInput(item, "th").value, wordingInput(item, "en").value];
    return words.join(" ").replace(/⁠/g, "").toLowerCase().includes(query);
  }

  function filterText() {
    const query = $("#textSearch").value.replace(/⁠/g, "").trim().toLowerCase();
    const changedOnly = $("#textChangedOnly").checked;
    document.querySelectorAll("#textGroups .text-group").forEach((group) => {
      const items = [...group.querySelectorAll(".text-item")];
      items.forEach((item) => {
        item.hidden = !matchesFilter(item, query, changedOnly);
      });
      group.hidden = items.every((item) => item.hidden);
    });
    $("#textNoMatch").hidden = document.querySelector("#textGroups .text-item:not([hidden])") !== null;
  }

  async function submitText(event) {
    await helpers.submitOnce(event, async () => {
      const problem = textProblem();
      if (problem) {
        showProblem(problem, "#textError");
        return;
      }
      const editsBefore = state.edits.text;
      const saved = await api("/api/admin/content/text", { method: "PUT", json: { text: collectText() } });
      afterSave("text", editsBefore, () => fillText(saved)); // the save bar says it is saved
    }, "#textError");
  }

  /* ---------- start ---------- */

  function onEdit(editor) {
    return (event) => {
      if (event.target.type === "file") return; // a picked picture counts once it has uploaded
      if (event.target.getAttribute("aria-invalid") === "true") {
        event.target.removeAttribute("aria-invalid");
        helpers.showFieldError(`#${editor}Error`, null); // the field pointed at is being fixed
      }
      const item = event.target.closest(".text-item");
      if (item) refreshTextItem(item);
      const menu = event.target.closest(".menu-row");
      if (menu) refreshMenuSummary(menu);
      if (editor !== "text") refreshFolds(event.currentTarget);
      markEdited(editor, event.target);
    };
  }

  function mount(given) {
    helpers = given;
    saveShopPart = helpers.oneAtATime(storeShopPart);
    $("#menuForm").addEventListener("submit", submitMenu);
    $("#menuForm").addEventListener("input", onEdit("menu"));
    $("#shopForm").addEventListener("submit", submitShop);
    $("#shopForm").addEventListener("input", onEdit("shop"));
    $("#addSocial").addEventListener("click", () => addRow("social"));
    $("#addMenuItem").addEventListener("click", () => addRow("menu"));
    $("#textForm").addEventListener("submit", submitText);
    $("#textForm").addEventListener("input", onEdit("text"));
    $("#textSearch").addEventListener("input", filterText);
    $("#textChangedOnly").addEventListener("change", filterText);
    window.addEventListener("beforeunload", (event) => {
      if (EDITORS.some((editor) => state.dirty[editor] || state.uploads[editor] > 0)) event.preventDefault();
    });
  }

  /** Fills the editors from the database. Unsaved edits on screen are left alone. */
  async function load() {
    const content = await api("/api/admin/content");
    setState({ shopSaved: content.shop !== null, savedShop: content.shop });
    const shop = content.shop ?? startingShop();
    if (!state.dirty.menu) fillMenu(shop);
    if (!state.dirty.shop) fillShopDetails(shop);
    if (!state.dirty.text) fillText(content.text ?? {});
    EDITORS.forEach(renderStatus);
  }

  /** The home's name, from the settings admin.js loaded, unless it is being edited. */
  function showSettings(settings) {
    if (!state.dirty.shop) fillHomeNames(settings);
  }

  CC.adminContent = Object.freeze({ mount, load, showSettings });
})();
