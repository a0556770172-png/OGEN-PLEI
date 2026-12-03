/* מסך התוכנה: לשוניות, סרגל, ניווט צדדי, חלוניות וחיפוש מהיר. */
const $ = (selector) => document.querySelector(selector);
const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
};
const button = (className, content, onclick, title) =>
  el("button", { className, onclick, title: title || "" }, content);

const SECTIONS = [
  { path: "/", label: "חנות", icon: "store", match: (p) => p === "/" || p.startsWith("/apps") },
  { path: "/forum", label: "פורום", icon: "forum" },
  { path: "/community", label: "בקשות קהילה", icon: "users" },
  { path: "/users", label: "משתמשים", icon: "people" },
  { path: "/messages", label: "הודעות", icon: "mail", badge: "messages" },
  { path: "/notifications", label: "התראות", icon: "bell", badge: "notifications" },
  { divider: true },
  { path: "/dashboard/developer", label: "העלאה", icon: "upload" },
  { path: "/assistant", label: "עוזר חכם", icon: "bot" },
  { path: "/whats-new", label: "מה חדש", icon: "news" },
  { path: "/about", label: "הסברים", icon: "info" },
  { path: "/support", label: "תמיכה", icon: "help" }
];

let tabs = { tabs: [], activeId: null };
let downloads = [];
let watch = { loggedIn: false, notifications: 0, messages: 0, updates: [] };
let update = { state: "idle" };
let android = { busy: false, text: "", engine: {} };
let settings = {};
let account = { known: false, loggedIn: false };
let panel = null;
let paletteOpen = false;
let wasLoading = false;

const activeTab = () => tabs.tabs.find((t) => t.id === tabs.activeId);

for (const node of document.querySelectorAll("[data-icon]")) node.prepend(icon(node.dataset.icon));

/* ---------- מיקום דף האתר ---------- */

function layout() {
  const content = $("#content").getBoundingClientRect();
  // בזמן שמגירה או חיפוש פתוחים הדף מוסתר, ותמונה שלו מוצגת ברקע - כך הוא לא מתכווץ
  ogen.layout({ x: content.x, y: content.y, width: content.width, height: content.height }, covered);
}

let covered = false;
let coverRequest = 0;

/** מסתיר או מחזיר את דף האתר לפי מה שפתוח מעליו. */
async function updateCover() {
  const wanted = paletteOpen || !!panel;
  const request = ++coverRequest;
  if (wanted && !covered) {
    // מצלמים לפני ההסתרה
    const shot = await ogen.snapshot();
    if (request !== coverRequest) return;
    if (shot) $("#content").style.backgroundImage = `url(${shot})`;
  }
  covered = wanted;
  layout();
  if (!wanted) $("#content").style.backgroundImage = "";
}

function windowControlsSide() {
  const area = navigator.windowControlsOverlay?.getTitlebarAreaRect();
  document.documentElement.classList.toggle("controls-right", !!area && area.width > 0 && area.x === 0);
}
navigator.windowControlsOverlay?.addEventListener("geometrychange", windowControlsSide);
addEventListener("resize", layout);

/* ---------- לשוניות וסרגל ---------- */

function renderTabs() {
  const many = tabs.tabs.length > 1;
  if (many !== !$("#tabs").hidden) {
    $("#tabs").hidden = !many;
    document.documentElement.classList.toggle("tabbed", many);
    layout();
  }
  $("#tabs").replaceChildren(
    ...tabs.tabs.map((t) => {
      const close = el("span", { className: "x", title: "סגירה (Ctrl+W)" }, icon("close"));
      const node = el(
        "div",
        { className: `tab${t.id === tabs.activeId ? " on" : ""}`, title: t.title, role: "tab" },
        t.loading ? el("div", { className: "spinner" }) : null,
        el("span", { className: "name", textContent: t.title.replace(/\s*[|–-]\s*עוגן פליי.*$/, "") || t.title }),
        close
      );
      node.onmousedown = (e) => {
        if (e.button === 1 || e.target.closest(".x")) return;
        if (e.button === 0 && t.id !== tabs.activeId) ogen.command("select-tab", t.id);
      };
      node.onauxclick = (e) => e.button === 1 && ogen.command("close-tab", t.id);
      close.onclick = () => ogen.command("close-tab", t.id);
      return node;
    })
  );

  const tab = activeTab();
  if (!tab) return;
  $("#back").disabled = !tab.canGoBack;
  $("#forward").disabled = !tab.canGoForward;
  $("#reload").replaceChildren(icon(tab.loading ? "close" : "reload"));
  $("#reload").title = tab.loading ? "עצירה" : "רענון (F5)";

  const bar = $("#progress");
  if (tab.loading !== wasLoading) {
    bar.className = tab.loading ? "" : "on done";
    if (tab.loading) {
      void bar.offsetWidth;
      bar.className = "on";
    } else setTimeout(() => !wasLoading && (bar.className = ""), 700);
    wasLoading = tab.loading;
  }

  const error = tab.error;
  $("#offline").hidden = !error;
  $("#loading").hidden = !!error;
  if (error) {
    $("#offline-title").textContent = error.crashed ? "הדף קרס" : error.certificate ? "החיבור אינו מאובטח" : "אין חיבור לעוגן פליי";
    $("#offline-body").textContent = error.crashed
      ? "משהו השתבש בהצגת הדף. טעינה מחדש בדרך כלל פותרת את זה."
      : error.certificate
        ? "לא ניתן לאמת את תעודת האבטחה. בדקו את השעון במחשב ואת הגדרות הסינון."
        : "בדקו את החיבור לאינטרנט. ננסה שוב אוטומטית.";
    $("#offline-code").textContent = error.description || "";
  }
  renderSidebar();
}

function renderSidebar() {
  let path = "";
  try {
    path = new URL(activeTab()?.url).pathname;
  } catch {}
  const within = (base) => path === base || path.startsWith(`${base}/`);
  const item = (s, className = "") => {
    const on = s.match ? s.match(path) : within(s.path);
    const node = button(`${className}${on ? " on" : ""}`, s.image || icon(s.icon), () => go(s.path), s.label);
    node.append(el("span", { textContent: s.label }));
    node.onauxclick = (e) => e.button === 1 && ogen.command("new-tab");
    const count = s.badge ? watch[s.badge] : 0;
    if (count) node.append(el("b", { className: "badge", textContent: count > 99 ? "99+" : count }));
    return node;
  };
  $("#nav").replaceChildren(...SECTIONS.map((s) => (s.divider ? el("div", { className: "divider" }) : item(s))));

  const loggedIn = account.known ? account.loggedIn : watch.loggedIn;
  const name = account.name || "הפרופיל שלי";
  $("#account").replaceChildren(
    ...[
      account.admin ? item({ path: "/dashboard/admin", label: "ניהול", icon: "shield" }) : null,
      account.moderator ? item({ path: "/dashboard/moderator", label: "פיקוח", icon: "shield" }) : null,
      loggedIn
        ? item({ path: "/profile", label: name, image: el("i", { textContent: name.trim().charAt(0).toUpperCase() }) }, "me")
        : item({ path: "/login", label: "כניסה והרשמה", icon: "user" }, "me")
    ].filter(Boolean)
  );
}

function go(path) {
  togglePanel(null);
  ogen.command("open", path);
}

// ניסיון חוזר אוטומטי כשאין חיבור
setInterval(() => {
  const error = activeTab()?.error;
  if (error && !error.crashed && !error.certificate && navigator.onLine) ogen.command("retry");
}, 15000);
addEventListener("online", () => activeTab()?.error && ogen.command("retry"));

$("#new-tab").onclick = () => ogen.command("new-tab");
$("#back").onclick = () => ogen.command("back");
$("#forward").onclick = () => ogen.command("forward");
$("#reload").onclick = () => ogen.command(activeTab()?.loading ? "stop" : "reload");
$("#retry").onclick = () => ogen.command("retry");
$("#share").onclick = () => {
  ogen.command("copy-link");
  toast("הקישור לדף הועתק");
};
$("#omnibox").onclick = () => openPalette();
for (const b of document.querySelectorAll("[data-panel]")) b.onclick = () => togglePanel(b.dataset.panel);
$("#panel-close").onclick = () => togglePanel(null);

/* ---------- חלוניות ---------- */

function togglePanel(name, force = false) {
  const next = !force && panel === name ? null : name;
  if (next === panel) return renderPanel();
  panel = next;
  $("#panel").hidden = !panel;
  $("#scrim").hidden = !panel;
  for (const b of document.querySelectorAll("#top [data-panel]")) b.classList.toggle("on", b.dataset.panel === panel);
  renderPanel();
  updateCover();
  if (!panel) ogen.focusSite();
}
$("#scrim").onclick = () => togglePanel(null);

function size(bytes) {
  if (!bytes) return "0 MB";
  const units = ["B", "KB", "MB", "GB"];
  const i = Math.min(3, Math.floor(Math.log(bytes) / Math.log(1024)));
  return `${(bytes / 1024 ** i).toFixed(i > 1 ? 1 : 0)} ${units[i]}`;
}

function timeLeft(seconds) {
  if (!Number.isFinite(seconds)) return "";
  if (seconds < 60) return `עוד ${Math.max(1, Math.round(seconds))} שניות`;
  if (seconds < 3600) return `עוד ${Math.round(seconds / 60)} דקות`;
  return `עוד ${(seconds / 3600).toFixed(1)} שעות`;
}

const ltr = (text) => `⁦${text}⁩`;

function downloadCard(d) {
  const running = d.state === "progress" || d.state === "paused" || d.state === "interrupted";
  const percent = d.total ? Math.min(100, (d.received / d.total) * 100) : 0;
  const status = {
    progress: [ltr(`${size(d.received)} / ${size(d.total)}`), d.speed ? ltr(`${size(d.speed)}/s`) : "", d.speed && d.total ? timeLeft((d.total - d.received) / d.speed) : ""],
    paused: ["מושהה", ltr(`${size(d.received)} / ${size(d.total)}`)],
    interrupted: ["החיבור נקטע"],
    done: [d.missing ? "הקובץ הועבר או נמחק" : ltr(size(d.received)), new Date(d.finishedAt).toLocaleDateString("he-IL")],
    failed: [d.error || "ההורדה נכשלה"],
    cancelled: ["בוטלה"]
  }[d.state];

  const act = (type, iconName, title) => button("icon", icon(iconName), () => ogen.download(type, d.id), title);
  const text = (className, label, type) => button(className, label, () => ogen.download(type, d.id));
  const actions = [];
  if (d.state === "done" && !d.missing) actions.push(text("primary", /\.apk$/i.test(d.name) ? "התקנה" : "פתיחה", "open"), act("folder", "folder", "הצגה בתיקייה"));
  if (d.state === "progress") actions.push(act("pause", "pause", "השהיה"));
  if (d.state === "paused") actions.push(act("resume", "play", "המשך"));
  if (d.state === "interrupted" || d.state === "failed" || d.state === "cancelled" || d.missing) {
    actions.push(text("secondary", "נסו שוב", "retry"));
  }
  actions.push(running ? act("cancel", "close", "ביטול") : act("remove", "trash", "הסרה מהרשימה (הקובץ נשאר)"));

  return el(
    "div",
    { className: "card" },
    el(
      "div",
      { className: "top" },
      icon("file"),
      el(
        "div",
        { className: "info" },
        el("div", { className: "title", textContent: d.name, title: d.name }),
        el("div", { className: `sub${d.state === "failed" || d.state === "interrupted" ? " bad" : ""}`, textContent: status.filter(Boolean).join(" · ") })
      )
    ),
    running ? el("div", { className: "bar" }, progressFill(percent)) : null,
    el("div", { className: "actions" }, ...actions)
  );
}

function progressFill(percent) {
  const fill = el("i");
  fill.style.width = `${percent}%`;
  return fill;
}

const empty = (text) => el("div", { className: "empty", textContent: text });

const PANELS = {
  downloads: {
    title: "ההורדות שלי",
    render() {
      if (!downloads.length) return [empty("עוד לא הורדתם כלום. כל מה שתורידו מהחנות יופיע כאן.")];
      const nodes = downloads.map(downloadCard);
      if (downloads.some((d) => d.state === "done" || d.state === "cancelled" || d.state === "failed")) {
        nodes.push(button("secondary", "ניקוי הרשימה", () => ogen.download("clear")));
      }
      return nodes;
    }
  },
  updates: {
    title: "עדכונים זמינים",
    render() {
      if (!watch.loggedIn) {
        return [empty("התחברו כדי לקבל עדכונים על תוכנות שהורדתם."), button("primary", "התחברות", () => go("/login"))];
      }
      if (!watch.updates.length) return [empty("הכול מעודכן. כשתצא גרסה חדשה למשהו שהורדתם - נודיע לכם.")];
      return watch.updates.map((u) =>
        el(
          "div",
          { className: "card" },
          el(
            "div",
            { className: "top" },
            icon("sparkle"),
            el(
              "div",
              { className: "info" },
              el("div", { className: "title", textContent: u.name }),
              el("div", { className: "sub", textContent: `${ltr(u.downloadedVersion)} ← ${ltr(u.currentVersion)}` })
            )
          ),
          el("div", { className: "actions" }, button("primary", "לדף ההורדה", () => go(`/apps/${u.appId}`)))
        )
      );
    }
  },
  android: {
    title: "אפליקציות אנדרואיד",
    render() {
      const engine = android.engine || {};
      const send = (type) => () => ogen.android(type);
      let state;
      if (android.busy) state = android.text || "עובד...";
      else if (!engine.supported) state = "דורש ווינדוס 11";
      else if (engine.installed) state = engine.running ? "המנוע מותקן ופועל" : "המנוע מותקן ומוכן";
      else if (engine.bundled) state = "המנוע ארוז בתוכנה וממתין להתקנה";
      else state = "המנוע לא מותקן";
      const nodes = [
        el(
          "div",
          { className: "card" },
          el("div", { className: "title", textContent: "מנוע אנדרואיד" }),
          el("div", { className: "sub", textContent: state }),
          engine.installed
            ? null
            : button("primary", "התקנת המנוע", send("engine"))
        ),
        el(
          "div",
          { className: "card" },
          el("div", { className: "title", textContent: "התקנת אפליקציה" }),
          el("div", { className: "sub", textContent: "אפליקציות שהורדתם מהחנות מותקנות בלחיצה על 'התקנה' בהורדות. אפשר גם לבחור קובץ APK מהמחשב." }),
          button("primary", "בחירת קובץ APK", send("pick"))
        )
      ];
      const auto = el("input", { type: "checkbox", checked: !!settings.autoInstallApk });
      auto.onchange = () => ogen.setting("autoInstallApk", auto.checked);
      nodes.splice(1, 0, el("div", { className: "card" }, el("label", { className: "setting" }, el("span", {}, "התקנה אוטומטית אחרי הורדה", el("small", { textContent: "אפליקציה שהורדתם מהחנות תותקן באנדרואיד מיד כשההורדה מסתיימת" })), auto)));
      if (engine.installed) nodes.push(button("secondary", "הגדרות אנדרואיד", send("settings")));
      nodes.push(el("div", { className: "hint", textContent: "האפליקציות המותקנות מופיעות גם בתפריט התחל של ווינדוס." }));
      return nodes.filter(Boolean);
    }
  },
  settings: {
    title: "הגדרות",
    render() {
      const toggle = (key, label, hint) => {
        const input = el("input", { type: "checkbox", checked: !!settings[key] });
        input.onchange = () => ogen.setting(key, input.checked);
        return el("label", { className: "setting" }, el("span", {}, label, el("small", { textContent: hint })), input);
      };
      const updateText = {
        idle: "",
        checking: "בודק...",
        latest: "זו הגרסה העדכנית ביותר",
        downloading: `מוריד את גרסה ${update.next} (${update.percent}%)`,
        ready: `גרסה ${update.next} מוכנה להתקנה`,
        error: "לא ניתן לבדוק עדכונים כרגע",
        disabled: "עדכון אוטומטי פועל רק בתוכנה המותקנת"
      }[update.state];
      const clear = button("secondary", "ניקוי מטמון וטעינה מחדש", async () => {
        clear.disabled = true;
        await ogen.clearCache();
        toast("המטמון נוקה");
      });
      const heading = (text) => el("h3", { textContent: text });
      const site = (type, value) => ogen.siteAction(type, value);
      const swatches = ["purple", "blue", "teal", "emerald", "rose", "amber"].map((color) =>
        button(`swatch ${color}${(account.accent || "purple") === color ? " on" : ""}`, "", () => site("accent", color), "צבע")
      );
      const appearance = el(
        "div",
        { className: "card" },
        el("div", { className: "swatches" }, el("span", { textContent: "צבע" }), ...swatches),
        el(
          "div",
          { className: "row" },
          button("secondary", account.light ? "מצב כהה" : "מצב בהיר", () => site("theme")),
          button("secondary", account.english ? "עברית" : "English", () => site("language"))
        )
      );
      const links = el(
        "div",
        { className: "links" },
        ...[["/site-rules", "חוקי האתר"], ["/terms", "תנאי שימוש"], ["/privacy", "פרטיות"], ["/advertise", "פרסום באתר"]].map(([path, label]) =>
          button("", label, () => go(path))
        )
      );
      return [
        heading("מראה"),
        appearance,
        heading("התוכנה"),
        el(
          "div",
          { className: "card" },
          el("div", { className: "title", textContent: `גרסה ${update.version || ""}` }),
          el("div", { className: "sub", textContent: updateText, title: update.error || "" }),
          update.state === "ready"
            ? button("primary", "הפעל מחדש ועדכן", () => ogen.command("install-update"))
            : button("secondary", "בדוק אם יש עדכון", () => ogen.command("check-update"))
        ),
        el(
          "div",
          { className: "card" },
          toggle("notifications", "התראות בווינדוס", "הודעות, התראות מהאתר ועדכוני תוכנות"),
          toggle("closeToTray", "המשך לפעול ברקע", "סגירת החלון משאירה סמל ליד השעון"),
          toggle("startWithWindows", "הפעלה עם ווינדוס", "נפתח בשקט ליד השעון"),
          toggle("askWhereToSave", "לשאול איפה לשמור", "בכל הורדה"),
          toggle("autoInstallApk", "התקנה אוטומטית של אפליקציות", "אפליקציית אנדרואיד מהחנות מותקנת מיד אחרי ההורדה")
        ),
        heading("הורדות ותצוגה"),
        el(
          "div",
          { className: "card" },
          el("div", { className: "title", textContent: "תיקיית ההורדות" }),
          el("div", { className: "path", textContent: settings.downloadDir || settings.defaultDownloadDir || "" }),
          button("secondary", "בחירת תיקייה", () => ogen.chooseFolder())
        ),
        el(
          "div",
          { className: "card" },
          el(
            "div",
            { className: "zoom" },
            el("span", { textContent: "גודל התצוגה" }),
            button("secondary", "−", () => ogen.command("zoom", -1)),
            button("secondary", `${Math.round((settings.zoom || 1) * 100)}%`, () => ogen.command("zoom", 0), "איפוס"),
            button("secondary", "+", () => ogen.command("zoom", 1))
          ),
          clear
        ),
        account.loggedIn ? button("secondary", "יציאה מהחשבון", () => (togglePanel(null), site("logout"))) : null,
        links,
        el("div", {
          className: "hint",
          textContent: "קיצורים: Ctrl+K חיפוש · Ctrl+T לשונית · Ctrl+F חיפוש בדף · Ctrl+J הורדות · F11 מסך מלא"
        })
      ].filter(Boolean);
    }
  }
};

function renderPanel() {
  if (!panel) return;
  $("#panel-title").textContent = PANELS[panel].title;
  const scroll = $("#panel-body").scrollTop;
  $("#panel-body").replaceChildren(...PANELS[panel].render());
  $("#panel-body").scrollTop = scroll;
}

/* ---------- חיפוש מהיר ---------- */

let results = [];
let selected = 0;

function commands(query) {
  const all = [
    ...SECTIONS.filter((s) => s.path).map((s) => ({ label: `מעבר אל ${s.label}`, icon: s.icon, run: () => go(s.path) })),
    { label: "ההורדות שלי", icon: "download", run: () => togglePanel("downloads", true) },
    { label: "עדכונים זמינים", icon: "sparkle", run: () => togglePanel("updates", true) },
    { label: "הגדרות", icon: "settings", run: () => togglePanel("settings", true) },
    { label: "לשונית חדשה", icon: "plus", run: () => ogen.command("new-tab") },
    { label: "העתקת קישור לדף", icon: "link", run: () => $("#share").click() },
    { label: "פתיחת הדף בדפדפן", icon: "external", run: () => ogen.command("open-browser") },
    { label: "בדיקת עדכון לתוכנה", icon: "reload", run: () => (ogen.command("check-update"), togglePanel("settings", true)) },
    { label: "יציאה מהתוכנה", icon: "close", run: () => ogen.command("quit") }
  ];
  const q = query.trim();
  if (!q) return all;
  return [
    { label: `חיפוש "${q}" בחנות`, icon: "search", run: () => ogen.command("search", q) },
    ...all.filter((c) => c.label.includes(q))
  ];
}

function renderPalette() {
  results = commands($("#palette-input").value);
  selected = Math.min(selected, results.length - 1);
  $("#palette-list").replaceChildren(
    ...results.map((c, i) => {
      const node = el("li", { className: i === selected ? "on" : "" }, icon(c.icon), el("span", { textContent: c.label }));
      node.onmousemove = () => {
        if (selected === i) return;
        $("#palette-list .on")?.classList.remove("on");
        node.classList.add("on");
        selected = i;
      };
      node.onclick = () => runCommand(i);
      return node;
    })
  );
  $("#palette-list .on")?.scrollIntoView({ block: "nearest" });
}

function openPalette() {
  if (paletteOpen) return closePalette();
  paletteOpen = true;
  $("#palette-input").value = "";
  selected = 0;
  renderPalette();
  updateCover().then(() => {
    if (!paletteOpen) return;
    $("#palette").hidden = false;
    $("#palette-input").focus();
  });
}

function closePalette(focusSite = true) {
  if (!paletteOpen) return;
  paletteOpen = false;
  $("#palette").hidden = true;
  updateCover();
  if (focusSite && !panel) ogen.focusSite();
}

function runCommand(index) {
  const chosen = results[index];
  if (!chosen) return;
  closePalette();
  chosen.run();
}

$("#palette").onmousedown = (e) => e.target.id === "palette" && closePalette();
$("#palette-input").oninput = () => {
  selected = 0;
  renderPalette();
};
$("#palette-input").onkeydown = (e) => {
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    selected = (selected + (e.key === "ArrowDown" ? 1 : -1) + results.length) % results.length;
    renderPalette();
  } else if (e.key === "Enter") runCommand(selected);
};

/* ---------- חיפוש בדף ---------- */

function openFind() {
  $("#find").hidden = false;
  $("#omnibox").hidden = true;
  $("#find-input").focus();
  $("#find-input").select();
  if ($("#find-input").value) ogen.find($("#find-input").value, { first: true });
}
function closeFind() {
  if ($("#find").hidden) return;
  $("#find").hidden = true;
  $("#omnibox").hidden = false;
  $("#find-count").textContent = "";
  ogen.find("");
  ogen.focusSite();
}
$("#find-input").oninput = (e) => {
  if (!e.target.value) $("#find-count").textContent = "";
  ogen.find(e.target.value, { first: true });
};
$("#find-input").onkeydown = (e) => e.key === "Enter" && ogen.find(e.target.value, { forward: !e.shiftKey });
$("#find-next").onclick = () => ogen.find($("#find-input").value, { forward: true });
$("#find-prev").onclick = () => ogen.find($("#find-input").value, { forward: false });
$("#find-close").onclick = closeFind;

/* ---------- תגים, הודעות קצרות ואירועים ---------- */

let toastTimer;
function toast(text) {
  $("#toast").textContent = text;
  $("#toast").hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("#toast").hidden = true), 2600);
}

function badge(selector, count) {
  const node = $(`${selector} .badge`);
  node.hidden = !count;
  if (!node.classList.contains("dot")) node.textContent = count > 99 ? "99+" : count || "";
}

let lastOverlay = 0;
function taskbarBadge() {
  const count = watch.notifications + watch.messages;
  if (count === lastOverlay) return;
  lastOverlay = count;
  if (!count) return ogen.badge(null, "");
  const canvas = el("canvas", { width: 32, height: 32 });
  const c = canvas.getContext("2d");
  c.fillStyle = "#e11d48";
  c.arc(16, 16, 16, 0, Math.PI * 2);
  c.fill();
  c.fillStyle = "#fff";
  c.font = `bold ${count > 9 ? 17 : 22}px Segoe UI`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(count > 99 ? "99" : String(count), 16, 17);
  ogen.badge(canvas.toDataURL(), `${count} חדשות`);
}

ogen.on("tabs", (next) => {
  const switched = next.activeId !== tabs.activeId;
  tabs = next;
  renderTabs();
  if (switched) closeFind();
});
ogen.on("downloads", ({ list, started }) => {
  downloads = list;
  badge('[data-panel="downloads"]', list.filter((d) => d.state === "progress" || d.state === "paused").length);
  if (started) {
    toast(`ההורדה התחילה: ${started}`);
  }
  if (panel === "downloads") renderPanel();
});
ogen.on("watch", (next) => {
  watch = next;
  badge('[data-panel="updates"]', watch.updates.length);
  renderSidebar();
  taskbarBadge();
  if (panel === "updates") renderPanel();
});
ogen.on("update", (next) => {
  const wasReady = update.state === "ready";
  update = next;
  const chip = $("#update-chip");
  chip.hidden = !["downloading", "ready"].includes(update.state);
  chip.disabled = update.state !== "ready";
  chip.textContent = update.state === "ready" ? "עדכון מוכן - הפעלה מחדש" : `מתעדכן ${update.percent}%`;
  badge('[data-panel="settings"]', update.state === "ready" ? 1 : 0);
  if (!wasReady && update.state === "ready") toast(`גרסה ${update.next} מוכנה`);
  if (panel === "settings") renderPanel();
});
ogen.on("android", (next) => {
  android = next;
  badge('[data-panel="android"]', next.busy ? 1 : 0);
  if (panel === "android") renderPanel();
});
$("#update-chip").onclick = () => ogen.command("install-update");
ogen.on("settings", (next) => {
  settings = next;
  if (panel === "settings" || panel === "android") renderPanel();
});
ogen.on("theme", (theme) => {
  const root = document.documentElement;
  root.classList.toggle("light", theme.light);
  for (const key of ["bg", "surface", "surface2", "border", "primary"]) {
    if (theme[key]) root.style.setProperty(`--${key}`, theme[key]);
  }
});
ogen.on("account", (next) => {
  account = next;
  renderSidebar();
  if (panel === "settings") renderPanel();
});
ogen.on("find", ({ current, total }) => ($("#find-count").textContent = total ? `${current}/${total}` : "אין"));
ogen.on("command", (c) => {
  if (c.type === "palette") openPalette();
  else if (c.type === "find") {
    closePalette(false);
    openFind();
  } else if (c.type === "panel") {
    closePalette(false);
    togglePanel(c.name);
  } else if (c.type === "escape") {
    if (paletteOpen) closePalette();
    else if (panel) togglePanel(null);
    else if (!$("#find").hidden) closeFind();
  } else if (c.type === "close-overlays") {
    closePalette(false);
    togglePanel(null);
  }
  else if (c.type === "toast") toast(c.text);
  else if (c.type === "zoom") toast(`גודל תצוגה ${Math.round(c.zoom * 100)}%`);
});

windowControlsSide();
renderSidebar();
layout();
ogen.ready();
