// רץ בדפי האתר לפני הקוד שלהם. לא חושף לאתר שום יכולת של המחשב.
const { contextBridge, ipcRenderer } = require("electron");

const isSite = location.protocol === "https:" && /^(www\.)?ogenplay\.com$/.test(location.hostname);

if (isSite) {
  // שיתוף -> העתקה ללוח. התראות הדפדפן לא פועלות כאן (התוכנה מתריעה בעצמה).
  contextBridge.executeInMainWorld({
    func: (share) => {
      navigator.share = (data = {}) => {
        const parts = data.text && data.url && data.text.includes(data.url) ? [data.text] : [data.text, data.url];
        share(parts.filter(Boolean).join("\n") || data.title || "");
        return Promise.resolve();
      };
      delete window.PushManager;
    },
    args: [(text) => ipcRenderer.send("site:share", String(text))]
  });

  // צבעי התוכנה עוקבים אחרי מצב בהיר/כהה וצבע הנושא שנבחרו באתר
  let last = "";
  const sendTheme = (force) => {
    const style = getComputedStyle(document.documentElement);
    const hex = (name) => {
      const parts = style.getPropertyValue(name).trim().split(/[\s,]+/).map(Number);
      if (parts.length !== 3 || parts.some(Number.isNaN)) return "";
      return "#" + parts.map((n) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, "0")).join("");
    };
    const theme = {
      light: document.documentElement.classList.contains("light"),
      bg: hex("--c-bg"),
      surface: hex("--c-surface"),
      surface2: hex("--c-surface2"),
      border: hex("--c-border"),
      primary: hex("--c-primary")
    };
    const key = JSON.stringify(theme);
    if (theme.bg && (force || key !== last)) {
      last = key;
      ipcRenderer.send("site:theme", theme);
    }
  };
  window.addEventListener("DOMContentLoaded", () => {
    sendTheme();
    new MutationObserver(() => sendTheme()).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["class", "data-accent", "style"]
    });
  });
  window.addEventListener("load", () => sendTheme(true));
  ipcRenderer.on("site:refresh-theme", () => document.readyState !== "loading" && sendTheme(true));

  // כפתורי "אחורה/קדימה" בעכבר
  window.addEventListener("mouseup", (e) => {
    if (e.button === 3 || e.button === 4) {
      e.preventDefault();
      ipcRenderer.send("site:mouse-nav", e.button === 3 ? "back" : "forward");
    }
  });

  // חיפוש מהיר מהתוכנה: ממלאים את תיבת החיפוש של החנות
  ipcRenderer.on("site:search", (_e, query) => {
    let tries = 0;
    const fill = () => {
      const done = contextBridge.executeInMainWorld({
        func: (value) => {
          const el = [...document.querySelectorAll("input")].find((i) => /חיפוש|חפש|search/i.test(i.placeholder || ""));
          // ממתינים שהדף יסיים להתעורר, אחרת הטקסט נמחק
          if (!el || !Object.keys(el).some((k) => k.startsWith("__react"))) return false;
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, value);
          el.dispatchEvent(new Event("input", { bubbles: true }));
          el.focus({ preventScroll: true });
          el.scrollIntoView({ block: "center", behavior: "smooth" });
          return true;
        },
        args: [String(query)]
      });
      if (!done && ++tries < 40) setTimeout(fill, 250);
    };
    fill();
  });
}
