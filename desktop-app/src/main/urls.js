// לאן כל קישור הולך. פונקציות טהורות, כדי שאפשר לבדוק אותן.
const path = require("path");

const HOST = "ogenplay.com";
const BASE = `https://${HOST}`;
const PROTOCOL = "ogenplay";

function parse(url) {
  try {
    return new URL(url);
  } catch {
    return null;
  }
}

function isSite(url) {
  const u = parse(url);
  return !!u && u.protocol === "https:" && (u.hostname === HOST || u.hostname === `www.${HOST}`) && !u.port;
}

/** קישור הורדה חתום מאחסון הקבצים של האתר. */
function isFileDownload(url) {
  const u = parse(url);
  return (
    !!u &&
    u.protocol === "https:" &&
    u.hostname.endsWith(".r2.cloudflarestorage.com") &&
    !!u.searchParams.get("response-content-disposition")
  );
}

/** דף חסימה של ספק סינון - מוצג בתוך התוכנה כשהסינון מפנה אליו. */
function isFilterPage(url) {
  const u = parse(url);
  return !!u && /(^|\.)(netfree\.link|etrog\.net\.il|rimon\.net\.il)$/.test(u.hostname);
}

/** "download" / "google-auth" / "site" / "external" / "block" */
function classify(url) {
  const u = parse(url);
  if (!u) return "block";
  if (isFileDownload(url)) return "download";
  if (isSite(url)) return u.pathname === "/api/sb/auth/v1/authorize" ? "google-auth" : "site";
  return ["http:", "https:", "mailto:", "tel:"].includes(u.protocol) ? "external" : "block";
}

/** נתיב פנימי באתר בלבד ("/x"), אחרת null. */
function sitePath(value) {
  if (typeof value !== "string" || !value.startsWith("/")) return null;
  const u = parse(BASE + value);
  if (!u || value.startsWith("//") || value.startsWith("/\\")) return null;
  return u.pathname + u.search + u.hash;
}

/** קישור ogenplay:// שהגיע ממערכת ההפעלה -> הכתובת באתר שיש לפתוח. */
function fromDeepLink(link) {
  const u = parse(link);
  if (!u || u.protocol !== `${PROTOCOL}:`) return null;
  // חזרה מהתחברות Google. הקוד תקף רק יחד עם המפתח ששמור בעוגיות של התוכנה (PKCE).
  if (u.hostname === "auth" && u.pathname === "/callback") return `${BASE}/auth/callback${u.search}`;
  if (u.hostname === "open") {
    const target = sitePath(u.searchParams.get("path") || "/");
    return target ? BASE + target : null;
  }
  return null;
}

/** מסמן לאתר שאחרי ההתחברות יש לחזור לתוכנה. */
function forAppLogin(authorizeUrl) {
  const u = new URL(authorizeUrl);
  const redirect = u.searchParams.get("redirect_to");
  if (redirect) {
    const r = new URL(redirect);
    r.searchParams.set("app", "1");
    u.searchParams.set("redirect_to", r.toString());
  }
  return u.toString();
}

/** שם הקובץ מתוך קישור ההורדה החתום. */
function fileNameFromUrl(url) {
  const u = parse(url);
  if (!u) return "download";
  const disposition = u.searchParams.get("response-content-disposition") || "";
  const utf8 = disposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8) {
    try {
      return decodeURIComponent(utf8[1]);
    } catch {}
  }
  const ascii = disposition.match(/filename="([^"]+)"/i);
  if (ascii) return ascii[1];
  return path.posix.basename(u.pathname) || "download";
}

/** שם קובץ בטוח לווינדוס. */
function safeFileName(name) {
  let clean = String(name || "")
    .replace(/[<>:"/\\|?*\u0000-\u001f‎‏‪-‮⁦-⁩]/g, "_")
    .replace(/[. ]+$/g, "")
    .trim();
  if (/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(clean)) clean = `_${clean}`;
  if (clean.length > 180) {
    const ext = path.extname(clean).slice(0, 20);
    clean = clean.slice(0, 180 - ext.length) + ext;
  }
  return clean || "download";
}

/** קבצים שהרצה שלהם יכולה לשנות את המחשב - מבקשים אישור לפני פתיחה. */
const RUNNABLE = new Set(
  "appx appxbundle bat chm cmd com cpl exe gadget hta inf iso img jar js jse lnk msc msi msix msixbundle msp mst pif ps1 psm1 reg scf scr sct url vb vbe vbs vhd vhdx wsc wsf wsh xll"
    .split(" ")
);
const isRunnable = (file) => RUNNABLE.has(path.extname(file).slice(1).toLowerCase());

/**
 * בממשק מימין לשמאל (ווינדוס בעברית) מערכת התצוגה מודדת את x של דף מוטמע מהצד הימני, ואילו
 * מסך התוכנה מוסר אותו מהצד השמאלי. בלי ההיפוך הדף מכסה את סרגל הצד ומשאיר פס ריק משמאל.
 */
function viewBounds(rect, windowWidth, locale) {
  if (!/^(he|iw|ar|fa|ur|yi)(-|$)/i.test(locale || "")) return rect;
  return { ...rect, x: Math.max(0, windowWidth - rect.x - rect.width) };
}

module.exports = {
  viewBounds,
  HOST, BASE, PROTOCOL, isSite, isFileDownload, isFilterPage, classify, sitePath, fromDeepLink, forAppLogin,
  fileNameFromUrl, safeFileName, isRunnable
};
