// בודק ברקע התראות, הודעות שלא נקראו ועדכונים לתוכנות שהורדו. משתמש בהתחברות הקיימת.
const { Notification } = require("electron");
const urls = require("./urls");

const INTERVAL = 3 * 60_000;
const UPDATES_INTERVAL = 30 * 60_000;

/** אילו התראות להציג עכשיו. seen = null בבדיקה הראשונה (לא מציפים בהתראות ישנות). */
function freshItems(items, known) {
  if (!known) return [];
  const seen = new Set(known);
  return items.filter((i) => !i.seen_at && !seen.has(i.id)).slice(0, 5).reverse();
}

function createWatcher({ session, state, settings, onChange, openPath }) {
  let timer = null;
  let running = false;
  let lastUpdatesCheck = 0;
  let current = { loggedIn: false, notifications: 0, messages: 0, updates: [] };

  async function getJson(path) {
    const res = await session.fetch(urls.BASE + path, { signal: AbortSignal.timeout(20_000), cache: "no-store" });
    if (res.status === 401 || res.status === 403) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  }

  async function isLoggedIn() {
    const cookies = await session.cookies.get({ url: urls.BASE });
    return cookies.some((c) => c.name.startsWith("sb-ogenplay-auth-token") && !c.name.includes("code-verifier"));
  }

  function toast(title, body, path) {
    if (!Notification.isSupported()) return;
    const note = new Notification({ title, body: body || "" });
    note.on("click", () => openPath(path));
    note.show();
  }

  async function check(force = false) {
    if (running) return;
    running = true;
    try {
      if (!(await isLoggedIn())) {
        current = { loggedIn: false, notifications: 0, messages: 0, updates: [] };
        lastUpdatesCheck = 0;
        return;
      }
      current.loggedIn = true;
      const [feed, unread] = await Promise.all([getJson("/api/notifications/feed"), getJson("/api/notifications/unread")]);
      if (feed) {
        const items = feed.items || [];
        current.notifications = feed.unread || 0;
        if (settings.get().notifications) {
          for (const item of freshItems(items, state.get().knownNotifications)) {
            toast(item.title, item.body, urls.sitePath(item.url) || "/notifications");
          }
        }
        state.set({ knownNotifications: items.map((i) => i.id) });
      }
      if (unread) current.messages = unread.totalUnread || 0;

      if (force || Date.now() - lastUpdatesCheck > UPDATES_INTERVAL) {
        const result = await getJson("/api/apps/updates");
        if (result) {
          lastUpdatesCheck = Date.now();
          current.updates = result.updates || [];
          const known = new Set(state.get().knownUpdates || []);
          const key = (u) => `${u.appId}@${u.currentVersion}`;
          const added = current.updates.filter((u) => !known.has(key(u)));
          if (added.length && settings.get().notifications) {
            toast(
              added.length === 1 ? `עדכון זמין: ${added[0].name}` : `${added.length} עדכונים זמינים`,
              added.map((u) => u.name).join(", "),
              added.length === 1 ? `/apps/${added[0].appId}` : "/"
            );
          }
          state.set({ knownUpdates: current.updates.map(key) });
        }
      }
    } catch {
      // אין רשת או שהשרת עמוס - ננסה שוב בסבב הבא
    } finally {
      running = false;
      onChange(current);
    }
  }

  return {
    start() {
      check();
      timer = setInterval(check, INTERVAL);
    },
    stop: () => clearInterval(timer),
    check,
    get: () => current
  };
}

module.exports = { createWatcher, freshItems };
