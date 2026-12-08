/* The owner's back office: sign in, tabs, read and print notes, record
   transfers, manage gallery photos and the site settings. The menu, shop
   details and page wording editors live in admin-content.js. */

(() => {
  "use strict";

  const CC = window.ChipCity;
  const { el, icon, api, formatMoney } = CC;

  /** This page is Thai only, whatever language the public page was left in. */
  const ADMIN_LANG = "th";
  const formatDay = (day) => CC.formatDay(day, ADMIN_LANG);
  const formatCount = (value) => new Intl.NumberFormat("th-TH").format(value);

  // One tab per job. The wording editor opens from inside the shop tab, and
  // links saved before the tabs were regrouped still land in the right place.
  const TABS = Object.freeze(["notes", "menu", "fund", "photos", "shop"]);
  const SUBPAGES = Object.freeze({ text: "shop" });
  const OLD_LINKS = Object.freeze({ settings: "shop" });
  const PAGES = Object.freeze([...TABS, ...Object.keys(SUBPAGES)]);

  // Kept small on purpose: the free database holds 500 MB in all, and smaller
  // pictures are quicker for Cloudflare to hand out.
  const IMAGE_MAX_SIDE = 1400;
  const IMAGE_MAX_BYTES = 700_000;
  const IMAGE_QUALITIES = Object.freeze([0.8, 0.7, 0.55, 0.45]);
  const TOAST_MS = 3500;
  const UNDO_MS = 5000;
  const CONFIRM_MS = 4000;
  const LEAVE_NOTICE_MS = 6000;
  const PERCENT = 100;
  // What a page with unsaved edits is called when the owner leaves it.
  const UNSAVED_NAMES = Object.freeze({ menu: "เมนู", shop: "ข้อมูลร้าน", text: "คำบนหน้าเว็บ" });

  const MESSAGES = Object.freeze({
    wrong_password: "รหัสผ่านไม่ถูกต้อง",
    too_many_requests: "ลองหลายครั้งเกินไป รอประมาณ 15 นาทีแล้วลองใหม่",
    too_many_uploads: "อัปโหลดรูปเยอะเกินไปในชั่วโมงนี้ รอสักพักแล้วลองใหม่",
    // Setup problems only the person who runs the site can fix.
    admin_not_configured: "ยังไม่ได้ตั้งรหัสผ่าน เปิดหน้า /start เพื่อตั้งรหัสผ่านก่อน",
    db_not_configured: "ยังไม่ได้เชื่อมฐานข้อมูล บอกคนที่ทำเว็บให้ช่วยดู",
    db_not_set_up: "ฐานข้อมูลยังไม่มีตาราง บอกคนที่ทำเว็บให้ช่วยดู",
    settings_not_loaded: "ยังโหลดการตั้งค่าไม่เสร็จ ลองโหลดหน้านี้ใหม่",
    invalid_ids: "ลบโน้ตไม่สำเร็จ ลองโหลดหน้าใหม่แล้วลองอีกครั้ง",
    not_found: "รายการนี้ถูกลบไปแล้ว",
    unauthorized: "หมดเวลาเข้าสู่ระบบ ใส่รหัสผ่านอีกครั้ง",
    no_api: "เว็บตอบกลับไม่ได้ตอนนี้ ลองโหลดหน้าใหม่ ถ้ายังไม่ได้ บอกคนที่ทำเว็บให้ช่วยดู",
    // Only seen on the developer's own computer.
    no_api_local: "หน้าหลังบ้านต้องเปิดผ่าน npm run dev (Live Server ไม่มีระบบหลังบ้าน)",
    network: "เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง",
    image_too_large: "รูปใหญ่เกินไป ลองใช้รูปที่เล็กลง",
    invalid_image: "ไฟล์นี้ไม่ใช่รูป JPG, PNG หรือ WebP",
    image_required: "เลือกรูปก่อน",
    image_unreadable: "เปิดรูปนี้ไม่ได้ ลองบันทึกเป็น JPG หรือ PNG แล้วเลือกใหม่",
    invalid_date: "เลือกวันที่ให้ถูกต้อง",
    invalid_amount: "ใส่จำนวนเงินเป็นตัวเลขเต็มบาท มากกว่า 0",
    invalid_fundGoal: "ใส่เป้ายอดโอนเป็นตัวเลข 0 ขึ้นไป (0 = ยังไม่มีเป้า)",
    invalid_noteOffset: "ใส่จำนวนโน้ตเป็นตัวเลข 0 ขึ้นไป",
    invalid_orphanageTh: "ชื่อบ้านเด็กยาวเกิน 80 ตัวอักษร",
    invalid_orphanageEn: "ชื่อบ้านเด็ก (English) ยาวเกิน 80 ตัวอักษร",
    // shop details and page wording (worker/content.js)
    invalid_socials: "ใส่ช่องทางติดต่อได้ไม่เกิน 8 ช่องทาง",
    invalid_socialName: "ใส่ชื่อช่องทางที่จะแสดงด้วย (ไม่เกิน 30 ตัวอักษร)",
    invalid_socialHandle: "ชื่อบัญชียาวเกิน 40 ตัวอักษร",
    invalid_socialUrl: "ลิงก์ช่องทางติดต่อต้องขึ้นต้นด้วย https://",
    invalid_socialIcon: "เลือกไอคอนจากรายการ",
    invalid_orderSteps: "วิธีสั่งยาวเกิน 800 ตัวอักษร",
    invalid_shareRule: "กติกาแบ่งกำไรยาวเกิน 300 ตัวอักษร",
    invalid_ownerName: "ชื่อคนทำร้านยาวเกิน 60 ตัวอักษร",
    invalid_ownerStory: "เรื่องเล่าคนทำร้านยาวเกิน 1,200 ตัวอักษร",
    invalid_homeAbout: "ข้อมูลบ้านเด็กยาวเกิน 1,200 ตัวอักษร",
    invalid_homeUrl: "ลิงก์บ้านเด็กต้องขึ้นต้นด้วย https://",
    invalid_menu: "ใส่เมนูได้ไม่เกิน 30 รายการ",
    invalid_menuName: "ใส่ชื่อเมนูอย่างน้อยหนึ่งภาษา (ไม่เกิน 60 ตัวอักษร)",
    invalid_menuDesc: "รายละเอียดเมนูยาวเกิน 200 ตัวอักษร",
    invalid_menuPrice: "ราคาใส่เป็นตัวเลขเต็มบาท ไม่เกิน 100,000 หรือเว้นว่างไว้",
    invalid_menuSoldOut: "บันทึกไม่สำเร็จ ลองโหลดหน้าใหม่แล้วลองอีกครั้ง",
    invalid_photo: "หารูปที่เลือกไม่เจอ ลองเลือกรูปใหม่อีกครั้ง",
    invalid_text: "มีข้อความยาวเกิน 1,500 ตัวอักษร",
    invalid_textKey: "บันทึกไม่สำเร็จ ลองโหลดหน้าใหม่แล้วลองอีกครั้ง",
    payload_too_large: "ข้อมูลยาวเกินไป ลองตัดให้สั้นลง",
    fallback: "ทำรายการไม่สำเร็จ ลองอีกครั้ง",
  });

  // What an empty list says, with one of the shop's own mascots.
  const EMPTY_NOTES = Object.freeze({
    new: ["ไม่มีโน้ตที่ยังไม่พิมพ์", "เมื่อมีคนเขียนโน้ตจากหน้าเว็บ โน้ตจะมาอยู่ที่นี่"],
    printed: ["ยังไม่มีโน้ตที่พิมพ์แล้ว", "โน้ตที่ย้ายไปพิมพ์แล้วจะมาอยู่ที่นี่"],
    all: ["ยังไม่มีโน้ต", "เมื่อมีคนเขียนโน้ตจากหน้าเว็บ โน้ตจะมาอยู่ที่นี่"],
  });

  const $ = (selector) => document.querySelector(selector);
  const explain = (error) => (error?.code === "no_api" && CC.isLocalPreview() ? MESSAGES.no_api_local : MESSAGES[error?.code]) ?? MESSAGES.fallback;
  const todayLocal = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

  /** Page state. Replaced, never edited in place. */
  let state = Object.freeze({
    tab: "notes",
    page: "notes",
    filter: "new",
    notes: [],
    total: 0,
    counts: { new: 0, printed: 0 },
    site: null,
    settings: null,
    pendingDelete: null, // { note, button, timer }: a deleted note that can still be brought back
    deleting: Object.freeze([]), // ids of notes whose delete is on its way to the database
  });
  const setState = (patch) => {
    state = Object.freeze({ ...state, ...patch });
  };

  /* ---------- feedback ---------- */

  let toastTimer;
  function hideToast() {
    const toast = $("#toast");
    // A button that vanishes under the keyboard focus would drop it to the top of the page.
    if (toast.contains(document.activeElement)) $(`#panel-${state.page}`).focus();
    toast.hidden = true;
  }

  /**
   * A short message at the bottom. A message with an action returns its button;
   * it goes after action.ms, or stays until whoever asked for it takes it down.
   * Any newer message ends the time to bring back a deleted note, so a note is
   * never deleted after its "เอากลับมา" button has gone.
   */
  function say(message, kind = "ok", action = null) {
    commitPendingDelete();
    const toast = $("#toast");
    const button = action ? el("button", { class: "toast-action", type: "button", onclick: action.run, text: action.label }) : null;
    toast.replaceChildren(...[el("span", { text: message }), button].filter(Boolean));
    toast.dataset.kind = kind;
    toast.hidden = false;
    window.clearTimeout(toastTimer);
    const showFor = action ? action.ms ?? 0 : TOAST_MS;
    if (showFor > 0) toastTimer = window.setTimeout(hideToast, showFor);
    return button;
  }

  /** Wraps a save so each call waits for the one before, and so builds on what that one stored. */
  function oneAtATime(save) {
    let previous = Promise.resolve();
    return (...args) => {
      const result = previous.then(() => save(...args));
      previous = result.catch(() => undefined); // the caller reports the failure; the next save still runs
      return result;
    };
  }

  function showFieldError(selector, message) {
    const node = $(selector);
    node.textContent = message ?? "";
    node.hidden = !message;
  }

  /** Runs an action; a lost session returns to sign-in, anything else is explained. */
  async function attempt(action, errorSelector) {
    try {
      if (errorSelector) showFieldError(errorSelector, null);
      await action();
    } catch (error) {
      if (error.code === "unauthorized") {
        showLogin(explain(error));
        return;
      }
      if (errorSelector) showFieldError(errorSelector, explain(error));
      else say(explain(error), "error");
    }
  }

  /** A button that must be pressed twice, so nothing is removed by one stray tap. */
  function confirmButton(label, confirmLabel, onConfirm) {
    const text = el("span", { text: label });
    const button = el("button", { class: "tool tool-danger", type: "button" }, [icon("trash"), text]);
    let timer;
    button.addEventListener("click", () => {
      if (button.dataset.armed !== "true") {
        button.dataset.armed = "true";
        text.textContent = confirmLabel;
        timer = window.setTimeout(() => {
          button.dataset.armed = "false";
          text.textContent = label;
        }, CONFIRM_MS);
        return;
      }
      window.clearTimeout(timer);
      button.disabled = true;
      // If the action fails the row is still there, so the button must work again.
      Promise.resolve(onConfirm()).finally(() => {
        button.disabled = false;
        button.dataset.armed = "false";
        text.textContent = label;
      });
    });
    return button;
  }

  /** Asks before a deletion that cannot be undone. Resolves true when confirmed. */
  function askConfirm({ title, detail, confirmLabel }) {
    const dialog = $("#confirmDialog");
    $("#confirmTitle").textContent = title;
    $("#confirmDetail").textContent = detail;
    $("#confirmOk").textContent = confirmLabel;
    dialog.returnValue = "";
    dialog.showModal();
    return new Promise((resolve) => {
      dialog.addEventListener("close", () => resolve(dialog.returnValue === "confirm"), { once: true });
    });
  }

  /** Runs a form's action once: the submit button stays off until it settles. */
  async function submitOnce(event, action, errorSelector) {
    event.preventDefault();
    const button = event.currentTarget.querySelector('[type="submit"]');
    if (button.disabled) return;
    button.disabled = true;
    try {
      await attempt(action, errorSelector);
    } finally {
      button.disabled = false;
    }
  }

  /** A friendly empty list: one of the shop's mascots, a title and a hint. */
  function emptyState(tag, image, title, detail) {
    return el(tag, { class: "empty" }, [
      el("img", { class: "empty-mascot", src: `images/${image}`, width: 160, height: 160, alt: "" }),
      el("strong", { text: title }),
      detail,
    ]);
  }

  /** Date pickers count years A.D.; the line under each says the same day the Thai way. */
  function showThaiDate(input) {
    $(`#${input.id}BE`).textContent = input.value ? `ตรงกับ ${formatDay(input.value)}` : "";
  }

  function setToday(selector) {
    $(selector).value = todayLocal();
    showThaiDate($(selector));
  }

  /* ---------- sign in / out ---------- */

  function showLogin(message) {
    cancelPendingDelete();
    $("#bootMessage").hidden = true;
    $("#panelView").hidden = true;
    $("#logoutButton").hidden = true;
    $("#loginView").hidden = false;
    showFieldError("#loginError", message ?? null);
    $("#loginPassword").focus();
  }

  async function showPanel() {
    $("#bootMessage").hidden = true;
    $("#loginView").hidden = true;
    $("#panelView").hidden = false;
    $("#logoutButton").hidden = false;
    selectTab(pageFromHash());
    await attempt(() => Promise.all([loadNotes(), loadSite(), loadSettings(), CC.adminContent.load()]));
  }

  async function checkSession() {
    try {
      const session = await api("/api/admin/session");
      if (!session.configured) {
        window.location.replace("/start"); // no password yet: the owner sets one there first
        return;
      }
      if (session.signedIn) await showPanel();
      else showLogin(null);
    } catch (error) {
      showLogin(explain(error));
    }
  }

  async function submitLogin(event) {
    event.preventDefault();
    const password = $("#loginPassword").value;
    if (password === "") {
      showFieldError("#loginError", MESSAGES.wrong_password);
      return;
    }
    $("#loginSubmit").disabled = true;
    try {
      await api("/api/admin/login", { method: "POST", json: { password } });
      $("#loginForm").reset();
      await showPanel();
    } catch (error) {
      showFieldError("#loginError", explain(error));
    } finally {
      $("#loginSubmit").disabled = false;
    }
  }

  async function logout() {
    await commitPendingDelete(); // a note deleted just now goes before signing out, as the message said
    await attempt(async () => {
      await api("/api/admin/logout", { method: "POST", json: {} });
      setState({ notes: [], site: null, settings: null });
      showLogin(null);
    });
  }

  /* ---------- tabs ---------- */

  function pageFromHash() {
    const hash = window.location.hash.slice(1);
    const page = OLD_LINKS[hash] ?? hash;
    return PAGES.includes(page) ? page : "notes";
  }

  /** Shows one page. A page opened from inside a tab keeps that tab lit. */
  function selectTab(page) {
    const left = state.page;
    const tab = SUBPAGES[page] ?? page;
    setState({ tab, page });
    TABS.forEach((name) => {
      const button = $(`#tab-${name}`);
      button.setAttribute("aria-selected", String(name === tab));
      button.tabIndex = name === tab ? 0 : -1;
    });
    PAGES.forEach((name) => {
      $(`#panel-${name}`).hidden = name !== page;
    });
    if (window.location.hash !== `#${page}`) window.history.replaceState(null, "", `#${page}`);
    if (left !== page) noticeUnsaved(left);
  }

  /** Unsaved edits stay on a page that is left, out of sight, so say so and offer the way back. */
  function noticeUnsaved(page) {
    if (!$(`#panel-${page} .save-bar[data-dirty="true"]`)) return;
    say(`${UNSAVED_NAMES[page]}ยังไม่ได้บันทึก`, "ok", {
      label: "กลับไปบันทึก",
      ms: LEAVE_NOTICE_MS,
      run: () => {
        openTab(page);
        $(`#panel-${page} .save-bar [type="submit"]`).focus();
      },
    });
  }

  function openTab(tab) {
    if (state.page === tab) return;
    selectTab(tab);
    window.scrollTo({ top: 0 }); // the bottom bar can be pressed from far down a long page
  }

  /** The wording editor's link and its way back are plain links to #text and #shop. */
  function onHashChange() {
    if ($("#panelView").hidden) return;
    const page = pageFromHash();
    selectTab(page);
    ($(`#panel-${page} h2[tabindex]`) ?? $(`#panel-${page}`)).focus();
  }

  function onTabKey(event) {
    const current = TABS.indexOf(state.tab);
    const target = {
      ArrowRight: (current + 1) % TABS.length,
      ArrowLeft: (current - 1 + TABS.length) % TABS.length,
      Home: 0,
      End: TABS.length - 1,
    }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    const next = TABS[target];
    openTab(next);
    $(`#tab-${next}`).focus();
  }

  /* ---------- notes ---------- */

  let latestNotesRequest = 0;

  /**
   * Loads the first page for a filter, or the next page of the current one.
   * The filter only changes on screen once its notes have arrived, and an
   * answer that was overtaken by a newer request is dropped.
   */
  async function loadNotes({ append = false, filter = state.filter } = {}) {
    latestNotesRequest += 1;
    const request = latestNotesRequest;
    const query = new URLSearchParams();
    if (filter !== "all") query.set("status", filter);
    if (append && state.notes.length > 0) query.set("before", String(state.notes.at(-1).id));
    const page = await api(`/api/admin/notes?${query}`);
    if (request !== latestNotesRequest) return;
    setState({ filter, notes: append ? [...state.notes, ...page.notes] : page.notes, total: page.total, counts: page.counts });
    renderNotes();
  }

  /**
   * The notes on screen. A deleted note leaves the screen at once: first while
   * it can still be brought back, then while its delete is on its way.
   */
  function shownNotes() {
    const gone = [state.pendingDelete?.note.id, ...state.deleting];
    return state.notes.filter((note) => !gone.includes(note.id));
  }

  /** The server's counts, less the notes off the screen that it still counted when it answered. */
  function shownCounts() {
    const stillCounted = [state.pendingDelete?.note, ...state.notes.filter((note) => state.deleting.includes(note.id))].filter(Boolean);
    return stillCounted.reduce((counts, note) => ({ ...counts, [note.status]: Math.max(0, counts[note.status] - 1) }), state.counts);
  }

  function noteCard(note) {
    const printed = note.status === "printed";
    const toggle = el("button", { class: "tool", type: "button", onclick: () => attempt(() => setNoteStatus(note, printed ? "new" : "printed")) }, [
      icon(printed ? "undo" : "check"),
      printed ? "ย้ายกลับไปยังไม่พิมพ์" : "ย้ายไปพิมพ์แล้ว",
    ]);
    const remove = el("button", { class: "tool tool-danger", type: "button", onclick: () => deleteNote(note) }, [icon("trash"), "ลบ"]);

    return el("li", { class: "note-card", "data-status": note.status, "data-note-id": note.id }, [
      el("p", { class: "note-message", text: note.message, lang: note.lang }),
      el("p", { class: "note-from", text: note.name ? `จาก ${note.name}` : "ไม่ระบุชื่อ" }),
      el("p", { class: "note-meta" }, [
        el("span", { text: formatDay(note.createdAt) }),
        el("span", { class: `chip ${printed ? "chip-done" : "chip-new"}`, text: printed ? "พิมพ์แล้ว" : "ยังไม่พิมพ์" }),
      ]),
      el("div", { class: "note-tools" }, [toggle, remove]),
    ]);
  }

  function renderBadge(count) {
    const badge = $("#newNotesBadge");
    badge.textContent = formatCount(count);
    badge.hidden = count === 0;
    // Read out as words, since a bare number after "โน้ต" says nothing.
    $("#tab-notes").setAttribute("aria-label", count > 0 ? `โน้ต ยังไม่พิมพ์ ${formatCount(count)} ใบ` : "โน้ต");
  }

  function renderNotes() {
    const { filter } = state;
    const notes = shownNotes();
    const counts = shownCounts();
    const [title, detail] = EMPTY_NOTES[filter];
    $("#noteList").replaceChildren(...(notes.length > 0 ? notes.map(noteCard) : [emptyState("li", "mascot-wave.webp", title, detail)]));
    $("#countNew").textContent = formatCount(counts.new);
    $("#countPrinted").textContent = formatCount(counts.printed);
    renderBadge(counts.new);
    $("#moreNotes").hidden = state.notes.length >= state.total;
    $("#markPrinted").hidden = filter === "printed" || !notes.some((note) => note.status === "new");
    $("#printNotes").hidden = notes.length === 0;
    $("#printLabel").textContent = `พิมพ์ ${formatCount(notes.length)} ใบ`;
    const printed = notes.filter((note) => note.status === "printed");
    $("#bulkZone").hidden = filter !== "printed" || printed.length === 0;
    $("#deleteShownLabel").textContent = `ลบโน้ตที่พิมพ์แล้ว ${formatCount(printed.length)} ใบ`;
    document.querySelectorAll("[data-note-filter]").forEach((button) => {
      button.setAttribute("aria-pressed", String(button.dataset.noteFilter === filter));
    });
  }

  async function setNoteStatus(note, status) {
    await api(`/api/admin/notes/${note.id}`, { method: "PATCH", json: { status } });
    await loadNotes();
  }

  /**
   * Takes a note off the screen at once and offers "เอากลับมา" for a few seconds.
   * The database only hears about it when that time is up, so closing the page
   * before then keeps the note.
   */
  function deleteNote(note) {
    commitPendingDelete(); // a second delete settles the first one now
    const button = say("ลบโน้ตแล้ว 1 ใบ", "ok", { label: "เอากลับมา", run: undoDelete });
    setState({ pendingDelete: Object.freeze({ note, button, timer: window.setTimeout(commitPendingDelete, UNDO_MS) }) });
    renderNotes();
    button.focus(); // the button that was pressed has gone with its note
  }

  /** Ends the undo time without deleting, and takes down its message if it is still showing. */
  function cancelPendingDelete() {
    const pending = state.pendingDelete;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    setState({ pendingDelete: null });
    if (pending.button.isConnected) hideToast();
  }

  function undoDelete() {
    const pending = state.pendingDelete;
    if (!pending) return;
    cancelPendingDelete();
    renderNotes();
    say("เอาโน้ตกลับมาแล้ว");
    ($(`[data-note-id="${pending.note.id}"] .tool`) ?? $("#panel-notes")).focus();
  }

  async function commitPendingDelete() {
    const pending = state.pendingDelete;
    if (!pending) return;
    const { id } = pending.note;
    setState({ deleting: Object.freeze([...state.deleting, id]) });
    cancelPendingDelete();
    await attempt(async () => {
      try {
        await api(`/api/admin/notes/${id}`, { method: "DELETE" });
      } catch (error) {
        if (error.code !== "not_found") throw error;
      }
      await loadNotes();
    });
    setState({ deleting: Object.freeze(state.deleting.filter((other) => other !== id)) });
    renderNotes(); // a note that could not be deleted comes back into view
  }

  async function markShownAsPrinted() {
    // Only the notes on screen: older ones that were never loaded stay "new".
    const shownIds = shownNotes().filter((note) => note.status === "new").map((note) => note.id);
    if (shownIds.length === 0) return;
    const range = { fromId: Math.min(...shownIds), upToId: Math.max(...shownIds) };
    const { changed } = await api("/api/admin/notes/mark-printed", { method: "POST", json: range });
    await loadNotes();
    const button = say(`ย้ายไปพิมพ์แล้ว ${formatCount(changed)} ใบ`, "ok", {
      label: "เอากลับมา",
      ms: UNDO_MS,
      run: () => attempt(() => moveBackToNew(shownIds)),
    });
    button.focus(); // the button that was pressed has gone: no unprinted note is left on screen
  }

  /** Puts notes just moved to "printed" back, one request each: no route moves them back together. */
  async function moveBackToNew(ids) {
    hideToast();
    try {
      await Promise.all(ids.map((id) => api(`/api/admin/notes/${id}`, { method: "PATCH", json: { status: "new" } })));
      say(`ย้ายกลับไปยังไม่พิมพ์แล้ว ${formatCount(ids.length)} ใบ`);
    } finally {
      await loadNotes();
    }
  }

  /** Clears printed notes in one go, after saying how many: only the notes on screen are deleted. */
  async function deleteShownNotes() {
    const ids = shownNotes().filter((note) => note.status === "printed").map((note) => note.id);
    if (ids.length === 0) return;
    const notLoaded = shownCounts().printed - ids.length;
    const confirmed = await askConfirm({
      title: `ลบโน้ตที่พิมพ์แล้ว ${formatCount(ids.length)} ใบ?`,
      detail: [
        "ลบแล้วเอากลับมาไม่ได้",
        notLoaded > 0 ? `ส่วนโน้ตที่พิมพ์แล้วอีก ${formatCount(notLoaded)} ใบที่ยังไม่ขึ้นในหน้านี้จะยังอยู่` : "",
      ].filter(Boolean).join(" "),
      confirmLabel: `ลบ ${formatCount(ids.length)} ใบ`,
    });
    if (!confirmed) return;
    const { changed } = await api("/api/admin/notes/delete", { method: "POST", json: { ids } });
    say(`ลบโน้ตแล้ว ${formatCount(changed)} ใบ`);
    $("#panel-notes").focus(); // the button pressed is about to disappear
    await loadNotes();
  }

  /* ---------- pictures ---------- */

  function canvasToBlob(canvas, quality) {
    return new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
  }

  /** Shrinks a photo in the browser so uploads stay small and fast. */
  async function shrinkImage(file) {
    let bitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    } catch {
      throw new CC.ApiError("image_unreadable", 0);
    }
    const scale = Math.min(1, IMAGE_MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = el("canvas", { width: Math.round(bitmap.width * scale), height: Math.round(bitmap.height * scale) });
    const context = canvas.getContext("2d");
    context.fillStyle = "#fff"; // JPEG has no transparency
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    for (const quality of IMAGE_QUALITIES) {
      const blob = await canvasToBlob(canvas, quality);
      if (blob && blob.size <= IMAGE_MAX_BYTES) return new File([blob], "photo.jpg", { type: "image/jpeg" });
    }
    throw new CC.ApiError("image_too_large", 0);
  }

  /* ---------- fund and photos ---------- */

  // The public data has no slips; the owner's transfer list adds them.
  async function loadSite() {
    const [site, owner] = await Promise.all([api("/api/public"), api("/api/admin/donations")]);
    setState({ site: { ...site, donations: owner.donations } });
    renderDonations();
    renderPhotos();
  }

  function donationRow(donation) {
    const slip = donation.slipUrl
      ? el("a", { class: "btn-text", href: donation.slipUrl, target: "_blank", rel: "noopener", text: "ดูสลิป" })
      : el("span", { class: "fine", text: "ไม่มีสลิป" });
    return el("li", {}, [
      el("span", { text: formatDay(donation.date) }),
      el("span", { class: "row-amount", text: formatMoney(donation.amount) }),
      slip,
      el("button", { class: "tool tool-danger", type: "button", onclick: () => attempt(() => deleteDonation(donation)) }, [icon("trash"), "ลบ"]),
    ]);
  }

  /** A transfer changes the total everyone sees, so deleting one asks first and names it. */
  async function deleteDonation(donation) {
    const confirmed = await askConfirm({
      title: `ลบรายการโอน ${formatMoney(donation.amount)}?`,
      detail: `โอนวันที่ ${formatDay(donation.date)} ลบแล้วเอากลับมาไม่ได้`,
      confirmLabel: "ลบรายการนี้",
    });
    if (!confirmed) return;
    $("#panel-fund").focus(); // the row and its button are about to go
    await removeItem("donations", donation.id);
  }

  /** The total sent so far, and how far along the goal it is when there is one. */
  function renderGoal() {
    const total = state.site?.fundTotal ?? 0;
    const goal = state.settings?.fundGoal ?? 0;
    const percent = goal > 0 ? Math.min(PERCENT, Math.floor((total * PERCENT) / goal)) : 0;
    $("#fundTotal").textContent = state.site ? `โอนให้บ้านเด็กแล้ว ${formatMoney(total)}` : "";
    $("#fundGoalText").textContent = goal > 0 ? `จากเป้า ${formatMoney(goal)} · ${percent}%` : "ยังไม่ได้ตั้งเป้า";
    $("#fundProgress").hidden = goal <= 0;
    $("#fundProgress").value = percent;
  }

  function renderDonations() {
    const donations = state.site?.donations ?? [];
    const rows = donations.length > 0
      ? donations.map(donationRow)
      : [emptyState("li", "mascot.webp", "ยังไม่มีรายการโอน", "บันทึกการโอนครั้งแรกจากแบบฟอร์ม")];
    $("#donationList").replaceChildren(...rows);
    renderGoal();
  }

  function photoItem(photo) {
    return el("li", {}, [
      el("img", { src: photo.imageUrl, alt: photo.captionTh || photo.captionEn || "รูปจากวันไปส่งคุกกี้", loading: "lazy" }),
      el("span", { text: photo.captionTh || photo.captionEn || "ไม่มีคำบรรยาย" }),
      el("span", { class: "fine", text: formatDay(photo.date) }),
      confirmButton("ลบ", "กดอีกครั้งเพื่อลบ", () => attempt(() => removeItem("photos", photo.id))),
    ]);
  }

  function renderPhotos() {
    const photos = state.site?.photos ?? [];
    const items = photos.length > 0
      ? photos.map(photoItem)
      : [emptyState("li", "footer-sit.webp", "ยังไม่มีรูป", "เพิ่มรูปแรกจากแบบฟอร์ม")];
    $("#photoList").replaceChildren(...items);
  }

  async function removeItem(kind, id) {
    await api(`/api/admin/${kind}/${id}`, { method: "DELETE" });
    say("ลบแล้ว");
    await loadSite();
  }

  async function submitDonation(event) {
    await submitOnce(event, async () => {
      const form = new FormData();
      form.set("date", $("#donationDate").value);
      form.set("amount", $("#donationAmount").value.trim());
      const proof = $("#donationProof").files[0];
      if (proof) form.set("proof", await shrinkImage(proof));
      await api("/api/admin/donations", { method: "POST", form });
      $("#donationForm").reset();
      setToday("#donationDate");
      showFileName($("#donationProof"));
      say("บันทึกการโอนแล้ว");
      await loadSite();
    }, "#donationError");
  }

  async function submitPhoto(event) {
    await submitOnce(event, async () => {
      const file = $("#photoFile").files[0];
      if (!file) throw new CC.ApiError("image_required", 0);
      const form = new FormData();
      form.set("date", $("#photoDate").value);
      form.set("captionTh", $("#photoCaptionTh").value);
      form.set("captionEn", $("#photoCaptionEn").value);
      form.set("image", await shrinkImage(file));
      await api("/api/admin/photos", { method: "POST", form });
      $("#photoForm").reset();
      setToday("#photoDate");
      showFileName($("#photoFile"));
      previewPhoto();
      say("เพิ่มรูปแล้ว");
      await loadSite();
    }, "#photoError");
  }

  /** The picker's own text follows the phone's language, so the chosen file is named here in Thai. */
  function showFileName(input) {
    $(`#${input.id}Name`).textContent = input.files[0]?.name ?? "ยังไม่ได้เลือก";
  }

  function previewPhoto() {
    const file = $("#photoFile").files[0];
    const preview = $("#photoPreview");
    const previous = preview.querySelector("img");
    if (previous) URL.revokeObjectURL(previous.src);
    preview.hidden = !file;
    preview.replaceChildren(...(file ? [el("img", { src: URL.createObjectURL(file), alt: "ตัวอย่างรูปที่เลือก" })] : []));
  }

  /* ---------- settings: each one sits in the tab where it is used ---------- */

  async function loadSettings() {
    const settings = await api("/api/admin/settings");
    setState({ settings });
    $("#settingFundGoal").value = String(settings.fundGoal);
    $("#settingNoteOffset").value = String(settings.noteOffset);
    renderSettingStates();
    CC.adminContent.showSettings(settings); // the home's name sits in the shop tab
  }

  /**
   * The settings route stores all four values at once; each form changes only
   * its own. Saves take turns, so one form's save never undoes another's.
   */
  const saveSettings = oneAtATime(async (patch) => {
    if (!state.settings) throw new CC.ApiError("settings_not_loaded", 0);
    const saved = await api("/api/admin/settings", { method: "PUT", json: { ...state.settings, ...patch } });
    setState({ settings: saved });
    renderSettingStates();
    return saved;
  });

  function renderSettingStates() {
    const { fundGoal = 0, noteOffset = 0 } = state.settings ?? {};
    $("#fundGoalState").textContent = fundGoal > 0 ? formatMoney(fundGoal) : "ยังว่าง";
    $("#fundGoalState").dataset.filled = String(fundGoal > 0);
    $("#noteOffsetState").textContent = noteOffset > 0 ? `${formatCount(noteOffset)} ใบ` : "ยังว่าง";
    $("#noteOffsetState").dataset.filled = String(noteOffset > 0);
    renderGoal();
  }

  async function submitFundGoal(event) {
    await submitOnce(event, async () => {
      const saved = await saveSettings({ fundGoal: $("#settingFundGoal").value.trim() });
      $("#settingFundGoal").value = String(saved.fundGoal);
      say(saved.fundGoal > 0 ? `ตั้งเป้า ${formatMoney(saved.fundGoal)} แล้ว` : "เอาเป้าออกแล้ว หน้าเว็บจะไม่แสดงแถบเป้า");
    }, "#fundGoalError");
  }

  async function submitNoteOffset(event) {
    await submitOnce(event, async () => {
      const saved = await saveSettings({ noteOffset: $("#settingNoteOffset").value.trim() });
      $("#settingNoteOffset").value = String(saved.noteOffset);
      say("บันทึกจำนวนโน้ตกระดาษแล้ว");
    }, "#noteOffsetError");
  }

  /* ---------- start ---------- */

  function bindEvents() {
    $("#loginForm").addEventListener("submit", submitLogin);
    $("#logoutButton").addEventListener("click", logout);
    TABS.forEach((tab) => $(`#tab-${tab}`).addEventListener("click", () => openTab(tab)));
    $(".tabs").addEventListener("keydown", onTabKey);
    window.addEventListener("hashchange", onHashChange);

    document.querySelectorAll("[data-note-filter]").forEach((button) => {
      button.addEventListener("click", () => {
        attempt(() => loadNotes({ filter: button.dataset.noteFilter }));
      });
    });
    $("#moreNotes").addEventListener("click", () => attempt(() => loadNotes({ append: true })));
    $("#printNotes").addEventListener("click", () => window.print());
    $("#markPrinted").addEventListener("click", () => attempt(markShownAsPrinted));
    $("#deleteShown").addEventListener("click", () => attempt(deleteShownNotes));
    $("#noteOffsetForm").addEventListener("submit", submitNoteOffset);

    $("#donationForm").addEventListener("submit", submitDonation);
    $("#fundGoalForm").addEventListener("submit", submitFundGoal);
    $("#photoForm").addEventListener("submit", submitPhoto);
    $("#photoFile").addEventListener("change", previewPhoto);
    ["#donationProof", "#photoFile"].forEach((selector) => {
      $(selector).addEventListener("change", (event) => showFileName(event.target));
    });
    ["#donationDate", "#photoDate"].forEach((selector) => {
      $(selector).addEventListener("input", (event) => showThaiDate(event.target));
    });
  }

  function start() {
    CC.applyIcons();
    setToday("#donationDate");
    setToday("#photoDate");
    bindEvents();
    CC.adminContent.mount({ attempt, submitOnce, shrinkImage, showFieldError, confirmButton, oneAtATime, saveSettings, settings: () => state.settings });
    checkSession();
  }

  start();
})();
