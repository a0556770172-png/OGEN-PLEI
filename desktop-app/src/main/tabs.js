// לשוניות: כל לשונית היא WebContentsView שמציג את האתר מעל חלון התוכנה.
const { app, WebContentsView, shell, dialog } = require("electron");
const path = require("path");
const urls = require("./urls");
const { showContextMenu } = require("./menu");

const MAX_TABS = 12;

function createTabs({ window, session, settings, onChange, onShortcut, onTheme, onFind }) {
  const tabs = [];
  let activeId = null;
  let nextId = 1;
  let layout = { x: 0, y: 0, width: 0, height: 0 };
  let covered = false; // חלון קופץ של התוכנה או מסך שגיאה מכסים את האתר
  let fullscreen = false;
  let background = "#0a0b10";

  const active = () => tabs.find((t) => t.id === activeId);
  const byContents = (wc) => tabs.find((t) => t.view.webContents === wc);

  function state() {
    return {
      activeId,
      tabs: tabs.map((t) => {
        const wc = t.view.webContents;
        return {
          id: t.id,
          title: t.title || "עוגן פליי",
          url: t.url,
          loading: wc.isLoading(),
          error: t.error,
          audible: wc.isCurrentlyAudible(),
          canGoBack: wc.navigationHistory.canGoBack(),
          canGoForward: wc.navigationHistory.canGoForward()
        };
      })
    };
  }
  const changed = () => onChange(state());

  function applyBounds() {
    const [width, height] = window.getContentSize();
    for (const t of tabs) {
      const visible = t.id === activeId && (fullscreen || (!covered && !t.error));
      t.view.setVisible(visible);
      if (t.id === activeId) t.view.setBounds(fullscreen ? { x: 0, y: 0, width, height } : urls.viewBounds(layout, width, app.getLocale()));
    }
  }

  async function googleLogin(contents, url) {
    // Google חוסם התחברות מתוך תוכנות - פותחים בדפדפן וחוזרים עם קוד דרך ogenplay://
    // זה עובד רק אם השרת יודע להחזיר לתוכנה, ולכן בודקים קודם.
    let supported = false;
    try {
      const res = await session.fetch(`${urls.BASE}/auth/callback?app=1&flow=oauth`, { redirect: "follow" });
      supported = (await res.text()).includes("ogenplay://auth/callback");
    } catch {}
    if (supported) {
      shell.openExternal(urls.forAppLogin(url));
      dialog.showMessageBox(window, {
        type: "info",
        message: "ההתחברות ממשיכה בדפדפן",
        detail: "אחרי שתבחרו חשבון Google, אשרו את הפתיחה של עוגן פליי.",
        buttons: ["הבנתי"]
      });
    } else {
      await dialog.showMessageBox(window, {
        type: "info",
        message: "התחברות עם Google עדיין לא זמינה בתוכנה",
        detail: "התחברו עם אימייל וסיסמה. אם נרשמתם רק עם Google, אפשר להגדיר סיסמה דרך \"שכחתי סיסמה\".",
        buttons: ["הבנתי"]
      });
    }
    if (!contents.isDestroyed()) contents.reload();
  }

  /** מחזיר true אם הקישור טופל כאן ולא צריך להיטען בלשונית. */
  function route(contents, url) {
    const kind = urls.classify(url);
    if (kind === "site") return false;
    if (kind === "download") contents.downloadURL(url);
    else if (kind === "google-auth") googleLogin(contents, url);
    else if (kind === "external") shell.openExternal(url);
    return true;
  }

  function create(url = urls.BASE + "/", { background: inBackground = false } = {}) {
    if (tabs.length >= MAX_TABS) {
      active()?.view.webContents.loadURL(url);
      return;
    }
    const view = new WebContentsView({
      webPreferences: {
        session,
        preload: path.join(__dirname, "..", "preload", "site.js"),
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
        spellcheck: true
      }
    });
    const tab = { id: nextId++, view, title: "", url, error: null };
    const wc = view.webContents;
    view.setBackgroundColor(background);
    tabs.push(tab);
    window.contentView.addChildView(view);

    wc.setWindowOpenHandler(({ url: target, disposition }) => {
      if (!route(wc, target)) create(target, { background: disposition === "background-tab" });
      return { action: "deny" };
    });
    wc.on("will-navigate", (event) => route(wc, event.url) && event.preventDefault());
    wc.on("will-redirect", (event) => {
      if (!event.isMainFrame || urls.isFilterPage(event.url)) return;
      if (route(wc, event.url)) event.preventDefault();
    });

    wc.on("page-title-updated", (_e, title) => {
      tab.title = title;
      changed();
    });
    wc.on("did-start-navigation", (details) => {
      if (details.isMainFrame && !details.isSameDocument) tab.error = null;
    });
    const navigated = () => {
      tab.url = wc.getURL();
      wc.setZoomFactor(settings.get().zoom);
      applyBounds();
      changed();
    };
    wc.on("did-navigate", navigated);
    wc.on("did-navigate-in-page", (_e, _url, isMainFrame) => isMainFrame && navigated());
    wc.on("did-start-loading", changed);
    wc.on("did-stop-loading", changed);
    wc.on("audio-state-changed", changed);
    wc.on("did-fail-load", (_e, code, description, failedUrl, isMainFrame) => {
      if (!isMainFrame || code === -3) return; // -3: ניווט שבוטל
      tab.error = { code, description, url: failedUrl, certificate: code <= -200 && code > -300 };
      tab.url = failedUrl;
      applyBounds();
      changed();
    });
    wc.on("render-process-gone", (_e, details) => {
      if (details.reason === "clean-exit") return;
      tab.error = { code: 0, description: details.reason, url: tab.url, crashed: true };
      applyBounds();
      changed();
    });
    wc.on("context-menu", (_e, params) => showContextMenu(view, params, { newTab: create }));
    wc.on("before-input-event", (event, input) => onShortcut(event, input));
    wc.on("zoom-changed", (_e, direction) => onShortcut(null, null, ["zoom", direction === "in" ? 1 : -1]));
    wc.on("enter-html-full-screen", () => {
      fullscreen = true;
      applyBounds();
    });
    wc.on("leave-html-full-screen", () => {
      fullscreen = false;
      applyBounds();
    });
    wc.on("found-in-page", (_e, result) => onFind(result));

    wc.loadURL(url).catch(() => {});
    if (!inBackground || !activeId) select(tab.id);
    else {
      applyBounds();
      changed();
    }
    return tab.id;
  }

  function select(id) {
    const tab = tabs.find((t) => t.id === id);
    if (!tab) return;
    active()?.view.webContents.stopFindInPage("clearSelection");
    activeId = id;
    fullscreen = false;
    applyBounds();
    if (!covered && !tab.error) tab.view.webContents.focus();
    tab.view.webContents.send("site:refresh-theme");
    changed();
  }

  function close(id = activeId) {
    const index = tabs.findIndex((t) => t.id === id);
    if (index < 0) return;
    const [tab] = tabs.splice(index, 1);
    window.contentView.removeChildView(tab.view);
    tab.view.webContents.close();
    if (!tabs.length) {
      activeId = null;
      create();
    } else if (id === activeId) select(tabs[Math.min(index, tabs.length - 1)].id);
    else changed();
  }

  function open(url) {
    const tab = active();
    if (!tab) return create(url);
    tab.error = null;
    tab.view.webContents.loadURL(url).catch(() => {});
    applyBounds();
    changed();
  }

  return {
    create,
    close,
    select,
    open,
    state,
    active,
    byContents,
    count: () => tabs.length,
    cycle(step) {
      const index = tabs.findIndex((t) => t.id === activeId);
      select(tabs[(index + step + tabs.length) % tabs.length].id);
    },
    selectIndex: (i) => tabs[i] && select(tabs[i].id),
    retry(id = activeId) {
      const tab = tabs.find((t) => t.id === id);
      if (!tab) return;
      const url = tab.error?.url || tab.url;
      tab.error = null;
      tab.view.webContents.loadURL(url).catch(() => {});
      applyBounds();
      changed();
    },
    setLayout(rect, isCovered) {
      layout = rect;
      covered = isCovered;
      applyBounds();
    },
    relayout: applyBounds,
    setBackground(color) {
      background = color;
      for (const t of tabs) t.view.setBackgroundColor(color);
    },
    setZoom: (factor) => tabs.forEach((t) => t.view.webContents.setZoomFactor(factor)),
    /** תמונת הדף הנוכחי, לרקע של חיפוש מהיר. */
    async snapshot() {
      const tab = active();
      if (!tab || tab.error) return null;
      try {
        return (await tab.view.webContents.capturePage()).toDataURL();
      } catch {
        return null;
      }
    },
    isActive: (wc) => active()?.view.webContents === wc,
    onTheme(wc, theme) {
      if (active()?.view.webContents === wc) onTheme(theme);
    }
  };
}

module.exports = { createTabs };
