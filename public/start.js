/* /start: the owner sets the admin password the first time, and only then.
   Once a password exists the page offers the way on instead of the form.
   The server decides (POST /api/setup refuses a second password); this page only follows. */

(() => {
  "use strict";

  const CC = window.ChipCity;
  // The same limits as LIMITS.passwordMin and LIMITS.passwordMax in worker/lib.js.
  const MIN_LENGTH = 10;
  const MAX_LENGTH = 200;

  const MESSAGES = Object.freeze({
    too_short: "รหัสผ่านต้องยาวอย่างน้อย 10 ตัวอักษร",
    too_long: "รหัสผ่านยาวเกิน 200 ตัวอักษร",
    mismatch: "รหัสผ่านสองช่องไม่ตรงกัน",
    invalid_password: "รหัสผ่านต้องยาว 10 ถึง 200 ตัวอักษร",
    network: "เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองอีกครั้ง",
    db_not_configured: "ยังไม่ได้เชื่อมฐานข้อมูล บอกคนที่ทำเว็บให้ช่วยดู",
    db_not_set_up: "ฐานข้อมูลยังไม่มีตาราง บอกคนที่ทำเว็บให้ช่วยดู",
    no_api: "เว็บตอบกลับไม่ได้ตอนนี้ ลองโหลดหน้าใหม่ ถ้ายังไม่ได้ บอกคนที่ทำเว็บให้ช่วยดู",
    // Only seen on the developer's own computer.
    no_api_local: "หน้านี้ต้องเปิดผ่าน npm run dev (Live Server ไม่มีระบบหลังบ้าน)",
    fallback: "ตั้งรหัสผ่านไม่สำเร็จ ลองโหลดหน้าใหม่แล้วลองอีกครั้ง",
  });

  const DONE = Object.freeze({
    justSet: {
      title: "เรียบร้อยแล้ว",
      detail: "ตั้งรหัสผ่านและเข้าสู่ระบบบนเครื่องนี้ให้แล้ว จดรหัสผ่านเก็บไว้ในที่ปลอดภัย",
    },
    alreadySet: {
      title: "ตั้งรหัสผ่านไปแล้ว",
      detail: "หน้านี้ใช้ได้ครั้งเดียว เข้าหลังบ้านด้วยรหัสที่ตั้งไว้ ถ้าลืมรหัสผ่าน บอกคนที่ทำเว็บให้ช่วยล้างแล้วตั้งใหม่",
    },
  });

  const VIEWS = Object.freeze(["#bootMessage", "#setupView", "#doneView"]);

  const $ = (selector) => document.querySelector(selector);

  function explain(error) {
    const code = error instanceof CC.ApiError ? error.code : "fallback";
    if (code === "no_api" && CC.isLocalPreview()) return MESSAGES.no_api_local;
    return MESSAGES[code] ?? MESSAGES.fallback;
  }

  function showOnly(view) {
    VIEWS.forEach((selector) => {
      $(selector).hidden = selector !== view;
    });
  }

  function showDone(kind, moveFocus) {
    $("#doneTitle").textContent = DONE[kind].title;
    $("#doneDetail").textContent = DONE[kind].detail;
    showOnly("#doneView");
    if (moveFocus) $("#doneTitle").focus();
  }

  function showError(message) {
    const box = $("#setupError");
    box.textContent = message ?? "";
    box.hidden = message === null;
  }

  /** What is wrong with the typed passwords, and which field to fix; null when fine. */
  function problemWith(password, repeat) {
    if (password.trim().length < MIN_LENGTH) return { message: MESSAGES.too_short, field: "#setupPassword" };
    if (password.length > MAX_LENGTH) return { message: MESSAGES.too_long, field: "#setupPassword" };
    if (password !== repeat) return { message: MESSAGES.mismatch, field: "#setupRepeat" };
    return null;
  }

  function showTyped() {
    const type = $("#setupShow").checked ? "text" : "password";
    $("#setupPassword").type = type;
    $("#setupRepeat").type = type;
  }

  function clearForm() {
    $("#setupForm").reset();
    showTyped();
  }

  async function submitSetup(event) {
    event.preventDefault();
    const password = $("#setupPassword").value;
    const problem = problemWith(password, $("#setupRepeat").value);
    showError(problem?.message ?? null);
    if (problem !== null) {
      $(problem.field).focus();
      return;
    }

    $("#setupSubmit").disabled = true;
    try {
      await CC.api("/api/setup", { method: "POST", json: { password } });
      clearForm();
      showDone("justSet", true);
    } catch (error) {
      if (error instanceof CC.ApiError && error.code === "already_set") {
        clearForm(); // someone else set it first; this password was not kept
        showDone("alreadySet", true);
      } else {
        showError(explain(error));
      }
    } finally {
      $("#setupSubmit").disabled = false;
    }
  }

  async function start() {
    $("#setupForm").addEventListener("submit", submitSetup);
    $("#setupShow").addEventListener("change", showTyped);
    try {
      const session = await CC.api("/api/admin/session");
      if (session.configured) {
        showDone("alreadySet", false);
        return;
      }
      showOnly("#setupView");
      $("#setupPassword").focus();
    } catch (error) {
      $("#bootMessage").textContent = explain(error);
      showOnly("#bootMessage");
    }
  }

  start();
})();
