// מדווח לאתר פעם ביום "התוכנה מותקנת כאן", לספירת ההתקנות בלוח הניהול. נשלחים רק מזהה
// אקראי של ההתקנה ומספר הגרסה - בלי פרטי משתמש. הצד השני: app/api/app-install באתר.
const crypto = require("crypto");

const INTERVAL = 60 * 60_000;

/** 1.0.7 -> 1000007. מספר שגדל עם הגרסה. */
function versionCode(version) {
  const [major, minor, patch] = String(version).split(".").map((n) => parseInt(n, 10) || 0);
  return major * 1_000_000 + (minor || 0) * 1_000 + (patch || 0);
}

function createReporter({ state, version, url, send, now = Date.now }) {
  let busy = false;

  /** שולח לכל היותר פעם ביום לכל גרסה. כשל - ננסה שוב בעוד שעה. */
  async function report() {
    const today = `${version}:${Math.floor(now() / 86_400_000)}`;
    if (busy || state.get().reported === today) return;
    busy = true;
    try {
      let id = state.get().installId;
      if (!id) {
        id = crypto.randomUUID();
        state.set({ installId: id });
      }
      const response = await send(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ id, versionName: version, versionCode: versionCode(version) })
      });
      if (response.ok) state.set({ reported: today });
    } catch {
      // אין רשת
    } finally {
      busy = false;
    }
  }

  return {
    report,
    start() {
      report();
      setInterval(report, INTERVAL);
    }
  };
}

module.exports = { createReporter, versionCode };
