/* =====================================================================
   CHIP CITY: the starting shop details and page wording.

   The owner changes all of this on the admin page (admin.html); what is
   saved there is kept in the Cloudflare database and wins over this file.
   1. "config.shop" is used until the owner first saves the "ข้อมูลร้าน" tab.
      A part left empty is NOT shown on the real website. On your own
      computer a dashed "waiting on the shop" box marks the gap.
   2. "text" holds every word on the page as a Thai / English pair. A line
      changed in the "ข้อความบนเว็บ" tab replaces the one written here.

   {orphanage} is replaced with the children's home name from the admin page.
   ⁠ is an invisible "keep together" mark: it stops a Thai line from
   breaking between two words that belong together, e.g. "บ้าน⁠เด็ก".
   ===================================================================== */

window.ChipCity = {
  config: {
    defaultLang: "th",
    currency: "฿",

    // Same shape as the "shop" document the admin page saves (see worker/content.js).
    shop: {
      // Where to message the shop. icon: instagram, tiktok, facebook, line or link.
      socials: [
        { name: "Instagram", handle: "@the.chipcity", url: "https://www.instagram.com/the.chipcity/", icon: "instagram" },
        { name: "TikTok", handle: "@the.chipcity", url: "https://www.tiktok.com/@the.chipcity", icon: "tiktok" },
      ],

      // Cookies for sale: { th, en, descTh, descEn, price, photoUrl, soldOut }.
      menu: [],

      // How to order, in the shop's own words (which channel, payment, delivery).
      orderSteps: { th: "", en: "" },

      // How much of the profit goes to the home.
      shareRule: { th: "", en: "" },

      // Who runs the shop, with the true story of why it started.
      owner: { name: "", photoUrl: "", th: "", en: "" },

      // About the children's home: where it is, who lives there, its own link.
      home: { url: "", th: "", en: "" },
    },

    // Shown only when the page is opened without the API (for example Live Server).
    sample: {
      settings: { orphanageTh: "", orphanageEn: "", fundGoal: 10000 },
      noteCount: 128,
      donations: [
        { id: 3, date: "2026-11-20", amount: 1500, hasSlip: false },
        { id: 2, date: "2026-10-18", amount: 2000, hasSlip: false },
        { id: 1, date: "2026-09-12", amount: 1500, hasSlip: false },
      ],
      photos: [
        { id: 2, date: "2026-11-20", captionTh: "ตัวอย่าง: คำบรรยายรูปอยู่ตรงนี้", captionEn: "Sample: the caption goes here", imageUrl: null },
        { id: 1, date: "2026-10-18", captionTh: "ตัวอย่าง: คำบรรยายรูปอยู่ตรงนี้", captionEn: "Sample: the caption goes here", imageUrl: null },
      ],
    },
  },

  text: {
    "orphanage.fallback": { th: "บ้าน⁠เด็กที่เราสนับสนุน", en: "the children's home we support" },

    "meta.title": { th: "Chip City | กินคุกกี้ แล้วฝากโน้ตถึงน้องที่บ้านเด็ก", en: "Chip City | Eat a cookie, leave a note for the kids" },

    "common.close": { th: "ปิด", en: "Close" },
    "common.retry": { th: "ลองอีกครั้ง", en: "Try again" },
    "common.sample": { th: "ตัวเลขตัวอย่าง ยังไม่ใช่ของจริง", en: "Sample numbers, not real ones" },
    "common.loadError": { th: "โหลดตัวเลขล่าสุดไม่ได้", en: "Couldn't load the latest numbers." },
    "common.skip": { th: "ข้ามไปที่เนื้อหา", en: "Skip to content" },

    "nav.order": { th: "คุกกี้", en: "Cookies" },
    "nav.letter": { th: "เงินกับโน้ตไปไหน", en: "Where it goes" },
    "nav.jars": { th: "ยอดโอน", en: "Totals" },
    "nav.photos": { th: "รูป", en: "Photos" },
    "nav.write": { th: "เขียนโน้ต", en: "Write a note" },
    "nav.home": { th: "Chip City หน้าแรก", en: "Chip City home" },
    "nav.main": { th: "เมนูหลัก", en: "Main menu" },
    "lang.label": { th: "เปลี่ยนภาษา", en: "Change language" },

    "hero.titleA": { th: "กินคุกกี้", en: "Eat a cookie." },
    "hero.titleB": { th: "แล้วฝากโน้ตถึงน้องหน่อย", en: "Leave the kids a note." },
    "hero.lead": { th: "Chip City ขายคุกกี้ แล้วแบ่งกำไรส่วน⁠หนึ่งให้{orphanage} ส่วนโน้ต ใครก็เขียน⁠ได้ ไม่⁠ต้อง⁠ซื้อ", en: "Chip City sells cookies and gives part of the profit to {orphanage}. Anyone can write a note, no purchase needed." },
    "hero.cta": { th: "เขียนโน้ตถึงน้อง", en: "Write the kids a note" },
    "hero.shop": { th: "ดูคุกกี้", en: "See the cookies" },
    "hero.mascotAlt": { th: "มาสคอตคุกกี้ของ Chip City โบกมือทักทาย", en: "The Chip City cookie mascot waving hello" },
    "bubble.line1": { th: "ฝากโน้ตมาได้เลยน้า", en: "Hand me a note!" },
    "bubble.line2": { th: "เดี๋ยวเอาไปส่งให้เอง", en: "I'll take it to the kids." },
    "hero.tally": { th: "ในโหลมีโน้ต {count} ใบแล้ว", en: "{count} notes in the jar so far" },
    "hero.tallyZero": { th: "โหลยังว่าง เขียนใบแรกได้เลย", en: "The jar is empty. Write the first note." },

    "order.title": { th: "อยากกินคุกกี้ไหม", en: "Want a cookie?" },
    "order.body": { th: "ดูคุกกี้แล้วทักร้านได้ที่", en: "See the cookies and message the shop on" },
    "menu.title": { th: "คุกกี้ที่มี", en: "The cookies" },
    "menu.soldOut": { th: "หมดชั่วคราว", en: "Sold out for now" },

    "letter.title": { th: "เงินกับโน้ตไปไหนบ้าง", en: "Where the money and the notes go" },
    "letter.p1": { th: "เราขายคุกกี้ ได้กำไรก็แบ่งส่วนหนึ่งให้{orphanage}", en: "We sell cookies. Part of the profit goes to {orphanage}." },
    "letter.p2": { th: "โน้ตที่เขียนมา เราอ่านก่อน แล้วพิมพ์ลงกระดาษ เอาไปให้น้องพร้อมคุกกี้", en: "We read each note first, print it out, and bring it to the kids with the cookies." },
    "letter.p3": { th: "โอนเมื่อไหร่ เราลงวันที่กับยอดเงินไว้ในหน้านี้ ไปส่งแล้วก็เอารูปมาลงด้วย", en: "Each transfer goes on this page with its date and amount. After a drop-off we post photos too." },

    "who.title": { th: "ใครทำร้านนี้", en: "Who runs this shop" },
    "home.title": { th: "เกี่ยวกับบ้านเด็ก", en: "About the children's home" },
    "home.link": { th: "ลิงก์ของบ้านเด็ก", en: "The home's own link" },

    "jars.title": { th: "โน้ตกี่ใบ โอนไปกี่บาท", en: "Notes written, money sent" },
    "jars.sub": { th: "ใบแรกใส่โน้ต ใบที่สองนับเงินที่โอนไปแล้ว", en: "One holds the notes. The other counts the money sent so far." },
    "noteJar.title": { th: "โหลโน้ต", en: "Note jar" },
    "noteJar.count": { th: "ใบที่เขียนมาแล้ว", en: "notes written so far" },
    "noteJar.alt": { th: "โหลแก้วที่มีกระดาษโน้ตพับอยู่ข้างใน", en: "A glass jar with folded notes inside" },
    "noteJar.privacy": { th: "โน้ตไม่แสดงบนเว็บ เราอ่านก่อน แล้วพิมพ์ลงกระดาษไปให้น้อง", en: "Notes aren't shown on the site. We read each one first, then print it out for the kids." },
    "fundJar.title": { th: "โหลเงิน", en: "Money jar" },
    "fundJar.total": { th: "โอนให้{orphanage}แล้ว", en: "sent to {orphanage} so far" },
    "fundJar.alt": { th: "โหลแก้วที่มีเหรียญอยู่ข้างใน", en: "A glass jar with coins inside" },
    "fundJar.goal": { th: "{percent}% ของเป้าที่ร้านตั้งไว้ {goal}", en: "{percent}% of the shop's {goal} target" },
    "fundJar.goalLabel": { th: "ความคืบหน้าเทียบกับเป้า", en: "Progress towards the goal" },
    "ledger.title": { th: "รายการโอน", en: "Transfers" },
    "ledger.hasSlip": { th: "มีสลิป", en: "Slip on file" },
    "ledger.noSlip": { th: "ยังไม่มีสลิป", en: "No slip yet" },
    "ledger.slipPrivate": { th: "สลิปมีชื่อและข้อมูลส่วนตัว จึงไม่ลงบนเว็บ", en: "Slips show names and personal details, so they are not posted here." },
    "ledger.empty": { th: "ยังไม่มีรายการโอน", en: "No transfers yet" },
    "ledger.total": { th: "รวม", en: "Total" },

    "photos.title": { th: "รูปจากวันที่เอาคุกกี้ไปให้น้อง", en: "Photos from dropping off the cookies" },
    "photos.sub": { th: "ถ่ายตอนเอาคุกกี้กับโน้ตไปส่ง", en: "Taken when we dropped off the cookies and notes." },
    "photos.consent": { th: "รูปที่เห็นหน้าน้อง เราลงเฉพาะที่ได้รับอนุญาตเป็นหนังสือแล้ว", en: "We only post photos showing a child's face once we have written permission." },
    "photos.emptyTitle": { th: "ยังไม่มีรูป", en: "No photos yet" },
    "photos.emptyBody": { th: "ไปส่งเมื่อไหร่ จะเอารูปมาลงตรงนี้", en: "We'll post them here after a drop-off." },
    "photo.placeholder": { th: "ยังไม่มีรูป", en: "No photo yet" },
    "photo.open": { th: "ดูรูป: {caption}", en: "View photo: {caption}" },
    "photo.untitled": { th: "ไม่มีคำบรรยาย", en: "No caption" },
    "lightbox.title": { th: "รูปจากวันที่เอาคุกกี้ไปให้น้อง", en: "Photo from dropping off the cookies" },
    "lightbox.prev": { th: "รูปก่อนหน้า", en: "Previous photo" },
    "lightbox.next": { th: "รูปถัดไป", en: "Next photo" },

    "footer.contact": { th: "ติดต่อร้าน", en: "Reach the shop" },

    "note.title": { th: "เขียนโน้ตถึงน้อง", en: "Write the kids a note" },
    "note.to": { th: "ถึง น้องๆ", en: "To the kids," },
    "note.hint": { th: "สั้นๆ ก็ได้ รบกวนอย่าใส่เบอร์โทร ไลน์ หรือที่อยู่ เพื่อความเป็นส่วนตัวของทุกคน", en: "Short is fine. Please leave out phone numbers, LINE IDs and addresses, to keep everyone's details private." },
    "note.messageLabel": { th: "ข้อความ", en: "Your message" },
    "note.placeholder": { th: "เช่น กินคุกกี้ให้อร่อยนะ วันนี้ก็สู้ๆ", en: "e.g. Enjoy the cookies! Have a great day." },
    "note.nameLabel": { th: "จาก (ไม่ใส่ก็ได้)", en: "From (optional)" },
    "note.namePlaceholder": { th: "ชื่อเล่น", en: "A nickname" },
    "note.honeypot": { th: "เว้นช่องนี้ว่างไว้", en: "Leave this field empty" },
    "note.submit": { th: "ส่งโน้ตลงโหล", en: "Send my note" },
    "note.sending": { th: "กำลังส่ง…", en: "Sending…" },
    "note.privacy": { th: "ไม่แสดงบนเว็บ เราอ่านก่อน แล้วพิมพ์ลงกระดาษไปให้น้อง พร้อมชื่อที่ใส่ไว้", en: "It isn't shown on the site. We read it first, then print it out for the kids with the name you gave." },
    "note.dataTitle": { th: "เราเก็บข้อมูลอะไรบ้าง", en: "What we keep" },
    "note.dataBody": { th: "ข้อความกับชื่อเก็บไว้ในระบบของร้านจนกว่าเราจะลบ เพื่อกันสแปม เราเก็บรหัสที่แปลงมาจาก IP ไว้ชั่วคราว (ย้อนกลับเป็น IP ไม่ได้ และไม่เก็บ IP จริง) เว็บนี้อยู่บน Cloudflare และโหลดตัวอักษรจาก Google ซึ่งเห็น IP ของผู้เข้าชมตามปกติ อยากให้ลบโน้ต ทักร้านทางช่องทางท้ายหน้า แล้วบอกข้อความกับชื่อที่ใส่ไว้", en: "Your message and name stay in the shop's system until we delete them. To stop spam we briefly keep a scrambled code made from your IP address; it can't be turned back into the address, and the real address isn't stored. The site runs on Cloudflare and loads fonts from Google, which see visitors' IP addresses as usual. To have a note deleted, message the shop on a channel at the bottom of the page and tell us what it said and the name you used." },
    "note.errorEmpty": { th: "เขียนข้อความก่อนนะ", en: "Write something first." },
    "note.errorBusy": { th: "เขียนมาหลายใบติดกันแล้ว รอสักครู่แล้วลองใหม่นะ", en: "That's a lot of notes in a row. Please wait a little and try again." },
    "note.errorToday": { th: "วันนี้เขียนมาเยอะมากแล้ว พรุ่งนี้ค่อยมาเขียนต่อนะ", en: "That's plenty of notes for today. Please come back tomorrow." },
    "note.errorGeneric": { th: "ส่งไม่ผ่าน ลองอีกครั้งนะ", en: "That didn't go through. Please try again." },
    "note.successTitle": { th: "โน้ตลงโหลแล้ว", en: "Your note is in the jar" },
    "note.successCount": { th: "ใบที่ {count} ในโหล", en: "Note no. {count} in the jar" },
    "note.successBody": { th: "เราจะพิมพ์ลงกระดาษ แล้วเอาไปให้น้องตอนไปส่งคุกกี้ ไปส่งแล้วจะลงรูปวันนั้นไว้ในหน้านี้ ขอบคุณมากนะ", en: "We'll print it out and bring it when we deliver the cookies, then post photos from that day here. Thank you!" },
    "note.again": { th: "เขียนอีกใบ", en: "Write another" },
    "note.done": { th: "เสร็จแล้ว", en: "Done" },
    "note.sampleMode": { th: "โหมดตัวอย่าง: โน้ตนี้เก็บไว้ในเครื่องนี้เท่านั้น", en: "Sample mode: this note stays on this device only." },

    // Seen only on your own computer, where a part of the shop details is still empty.
    "slot.label": { th: "รอข้อมูลจากร้าน", en: "Waiting on the shop" },
    "slot.note": { th: "ใส่ได้ในหน้าหลังบ้าน แท็บข้อมูลร้าน กล่องนี้เห็นเฉพาะตอนเปิดดูในเครื่อง เว็บจริงไม่แสดง", en: "Fill it in on the admin page, in the Shop details tab. Shown in local preview only, hidden on the live site." },
    "slot.menu": { th: "รูปคุกกี้ ชื่อรส และราคา", en: "Cookie photos, flavour names and prices" },
    "slot.orderSteps": { th: "วิธีสั่ง: ทักช่องทางไหน จ่ายยังไง ส่งที่ไหนได้บ้าง", en: "How to order: which channel, how to pay, where you deliver" },
    "slot.shareRule": { th: "แบ่งกำไรให้บ้านเด็กเท่าไหร่ เช่น กี่เปอร์เซ็นต์ หรือกี่บาทต่อกล่อง", en: "How much of the profit goes to the home, e.g. a percentage or an amount per box" },
    "slot.owner": { th: "ชื่อคนทำร้าน รูป และเรื่องจริงว่าทำไมถึงเริ่มทำ", en: "Who runs the shop, a photo, and the true story of why it started" },
    "slot.home": { th: "บ้านเด็กอยู่ที่ไหน ดูแลเด็กอายุเท่าไหร่ และลิงก์ของบ้านเด็ก (ชื่อบ้านเด็กใส่ในหน้าหลังบ้าน ต้องให้บ้านเด็กอนุญาตก่อน)", en: "Where the home is, the children's ages and its link (the name is set on the admin page and needs the home's permission first)" },
  },
};
