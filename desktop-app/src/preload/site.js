// רץ בדפי האתר לפני הקוד שלהם. לא חושף לאתר שום יכולת של המחשב.
const { contextBridge, ipcRenderer, webFrame } = require("electron");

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

  // לתוכנה יש תפריט משלה, ולכן הכותרת והתחתית של האתר מוסתרות (הכפתורים שבהן נשארים זמינים לה)
  window.addEventListener("DOMContentLoaded", () => {
    webFrame.insertCSS("body > header, body > footer { display: none !important; }");
  });

  // מצב החשבון והמראה, כפי שהם מוצגים בכותרת המוסתרת
  const find = (selector) => document.querySelector(`body > header ${selector}`);
  const logoutButton = () => find("svg.lucide-log-out")?.closest("button");
  let lastAccount = "";
  const sendAccount = (force) => {
    const header = document.querySelector("body > header");
    // עד שהאתר סיים לבדוק את ההתחברות אין בכותרת לא "כניסה" ולא "פרופיל"
    const profile = find('a[href="/profile"]');
    if (!header || (!profile && !find('a[href^="/login"]'))) return;
    const root = document.documentElement;
    const account = {
      known: true,
      loggedIn: !!profile,
      name: profile?.querySelector("span span.font-bold")?.textContent?.trim() || "",
      admin: !!find('a[href="/dashboard/admin"]'),
      moderator: !!find('a[href="/dashboard/moderator"]'),
      light: root.classList.contains("light"),
      accent: root.getAttribute("data-accent") || "purple",
      english: root.lang === "en"
    };
    const key = JSON.stringify(account);
    if (force || key !== lastAccount) {
      lastAccount = key;
      ipcRenderer.send("site:account", account);
    }
  };
  let accountTimer = null;
  window.addEventListener("DOMContentLoaded", () => {
    const later = () => {
      if (accountTimer) return;
      accountTimer = setTimeout(() => {
        accountTimer = null;
        sendAccount();
      }, 400);
    };
    new MutationObserver(later).observe(document.body, { childList: true, subtree: true });
    new MutationObserver(later).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-accent", "lang"] });
    later();
  });
  ipcRenderer.on("site:refresh-theme", () => sendAccount(true));
  ipcRenderer.on("site:action", (_e, type, value) => {
    if (type === "logout") logoutButton()?.click();
    else if (type === "theme") find('button[aria-label^="מעבר למצב"]')?.click();
    else if (type === "language") find("button[data-no-translate]")?.click();
    else if (type === "accent" && /^[a-z]+$/.test(value)) {
      const root = document.documentElement;
      if (value === "purple") root.removeAttribute("data-accent");
      else root.setAttribute("data-accent", value);
      try {
        localStorage.setItem("ogen-accent", value);
      } catch {}
    }
  });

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
