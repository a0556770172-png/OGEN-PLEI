// זיהוי התוכנה מול ogenplay.com כלקוח רשמי. הצד השני: lib/clientGuard.ts בשרת.
const crypto = require("crypto");

const COOKIE_NAME = "ogen_client";
const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

/** v1.desktop.<זמן בשניות>.<HMAC-SHA256 בהקסה>. המפתח משמש כטקסט כמו שהוא. */
function makeToken(secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  const payload = `v1.desktop.${nowSeconds}`;
  const signature = crypto.createHmac("sha256", Buffer.from(secret, "utf8")).update(payload).digest("hex");
  return `${payload}.${signature}`;
}

function makeCookie(secret, nowSeconds = Math.floor(Date.now() / 1000)) {
  return {
    url: "https://ogenplay.com/",
    name: COOKIE_NAME,
    value: makeToken(secret, nowSeconds),
    domain: "ogenplay.com",
    path: "/",
    secure: true,
    httpOnly: true,
    sameSite: "lax",
    expirationDate: nowSeconds + MAX_AGE_SECONDS
  };
}

/** ה-User-Agent של Chrome בלי הסימנים של Electron, בתוספת OgenPlayApp/<גרסה>. */
function makeUserAgent(defaultUserAgent, version) {
  const clean = defaultUserAgent.replace(/\s(?:Electron|OgenPlay|ogenplay-desktop|OgenPlayApp)\/\S+/gi, "");
  return `${clean} OgenPlayApp/${version}`;
}

module.exports = { COOKIE_NAME, MAX_AGE_SECONDS, makeToken, makeCookie, makeUserAgent };
