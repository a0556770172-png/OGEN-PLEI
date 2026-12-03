const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");
const identity = require("../src/main/identity");
const urls = require("../src/main/urls");
const { createReporter, versionCode } = require("../src/main/report");

const SECRET = "0123456789abcdef0123456789abcdef";

/** אותה בדיקה שהשרת עושה (lib/clientGuard.ts), עם Web Crypto. */
async function serverAccepts(token, secret, now = Date.now() / 1000) {
  const [version, platform, time, signature, extra] = token.split(".");
  if (version !== "v1" || platform !== "desktop" || !signature || extra !== undefined) return false;
  if (!(Math.abs(now - Number(time)) <= identity.MAX_AGE_SECONDS)) return false;
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = Buffer.from(await crypto.subtle.sign("HMAC", key, encoder.encode(`v1.${platform}.${time}`))).toString("hex");
  return expected === signature;
}

test("החתימה מתאימה למה שהשרת מצפה", async () => {
  const token = identity.makeToken(SECRET);
  assert.match(token, /^v1\.desktop\.\d+\.[0-9a-f]{64}$/);
  assert.ok(await serverAccepts(token, SECRET));
  assert.ok(!(await serverAccepts(token, "other")));
  assert.ok(!(await serverAccepts(identity.makeToken(SECRET, 1000), SECRET)));
});

test("מאפייני העוגייה", () => {
  const cookie = identity.makeCookie(SECRET, 1_000_000);
  assert.equal(cookie.name, "ogen_client");
  assert.equal(cookie.domain, "ogenplay.com");
  assert.equal(cookie.path, "/");
  assert.ok(cookie.secure && cookie.httpOnly);
  assert.equal(cookie.sameSite, "lax");
  assert.equal(cookie.expirationDate, 1_000_000 + 30 * 86400);
});

test("User-Agent", () => {
  const ua = identity.makeUserAgent("Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 OgenPlay/1.0.0 Electron/45.0.0 Safari/537.36", "1.2.3");
  assert.equal(ua, "Mozilla/5.0 (Windows NT 10.0) Chrome/140.0 Safari/537.36 OgenPlayApp/1.2.3");
});

test("ניתוב קישורים", () => {
  assert.equal(urls.classify("https://ogenplay.com/forum"), "site");
  assert.equal(urls.classify("https://www.ogenplay.com/"), "site");
  assert.equal(urls.classify("https://ogenplay.com.evil.com/"), "external");
  assert.equal(urls.classify("http://ogenplay.com/"), "external");
  assert.equal(urls.classify("https://ogenplay.com/api/sb/auth/v1/authorize?provider=google"), "google-auth");
  assert.equal(urls.classify("https://x.r2.cloudflarestorage.com/a?response-content-disposition=attachment"), "download");
  assert.equal(urls.classify("https://x.r2.cloudflarestorage.com/a"), "external");
  assert.equal(urls.classify("file:///c:/windows/system32/calc.exe"), "block");
  assert.equal(urls.classify("javascript:alert(1)"), "block");
  assert.equal(urls.classify("ms-settings:"), "block");
});

test("דפי חסימה של סינון", () => {
  assert.ok(urls.isFilterPage("https://safepage.etrog.net.il/?a=block"));
  assert.ok(urls.isFilterPage("https://netfree.link/block"));
  assert.ok(!urls.isFilterPage("https://etrog.net.il.evil.com/"));
  assert.ok(!urls.isFilterPage("https://evilnetfree.link/"));
});

test("קישורי ogenplay://", () => {
  assert.equal(urls.fromDeepLink("ogenplay://auth/callback?code=abc&flow=oauth"), "https://ogenplay.com/auth/callback?code=abc&flow=oauth");
  assert.equal(urls.fromDeepLink("ogenplay://open?path=%2Fapps%2Fx"), "https://ogenplay.com/apps/x");
  assert.equal(urls.fromDeepLink("ogenplay://open?path=%2F%2Fevil.com"), null);
  assert.equal(urls.fromDeepLink("ogenplay://open?path=https://evil.com"), null);
  assert.equal(urls.fromDeepLink("ogenplay://run/calc"), null);
  assert.equal(urls.sitePath("/\\evil.com"), null);
});

test("התחברות Google חוזרת לתוכנה", () => {
  const out = new URL(urls.forAppLogin("https://ogenplay.com/api/sb/auth/v1/authorize?provider=google&redirect_to=" + encodeURIComponent("https://ogenplay.com/auth/callback?flow=oauth") + "&code_challenge=zz"));
  assert.equal(new URL(out.searchParams.get("redirect_to")).searchParams.get("app"), "1");
  assert.equal(out.searchParams.get("code_challenge"), "zz");
});

test("שמות קבצים", () => {
  const url = "https://x.r2.cloudflarestorage.com/k/abc?response-content-disposition=" +
    encodeURIComponent(`attachment; filename="a.exe"; filename*=UTF-8''${encodeURIComponent("תוכנה.exe")}`);
  assert.equal(urls.fileNameFromUrl(url), "תוכנה.exe");
  assert.equal(urls.safeFileName("..\\..\\evil.exe"), ".._.._evil.exe");
  assert.equal(urls.safeFileName("CON.txt"), "_CON.txt");
  assert.equal(urls.safeFileName("a\u202Egpj.exe"), "a_gpj.exe");
  assert.ok(urls.safeFileName("x".repeat(300) + ".exe").endsWith(".exe"));
  assert.ok(urls.isRunnable("a.EXE") && urls.isRunnable("a.msi") && !urls.isRunnable("a.zip"));
});

test("המפתח לא נמצא בקוד שנכנס לגיט", () => {
  const ignore = fs.readFileSync(path.join(__dirname, "..", ".gitignore"), "utf8");
  assert.ok(ignore.includes("src/main/generated/"));
});

test("דיווח התקנה: פעם ביום, מזהה קבוע, ניסיון חוזר אחרי כשל", async () => {
  let data = {};
  const state = { get: () => data, set: (next) => (data = { ...data, ...next }) };
  const sent = [];
  let ok = false;
  let time = 10 * 86_400_000;
  const reporter = createReporter({
    state, version: "1.0.7", url: "u", now: () => time,
    send: async (_url, options) => (sent.push(JSON.parse(options.body)), { ok })
  });
  await reporter.report(); // נכשל
  ok = true;
  await reporter.report(); // מצליח
  await reporter.report(); // כבר דווח היום
  assert.equal(sent.length, 2);
  time += 86_400_000;
  await reporter.report();
  assert.equal(sent.length, 3);
  assert.equal(new Set(sent.map((s) => s.id)).size, 1);
  assert.match(sent[0].id, /^[a-zA-Z0-9-]{16,64}$/);
  assert.equal(sent[0].versionCode, 1000007);
  assert.equal(versionCode("1.2.3"), 1002003);
});

test("מיקום הדף בממשק מימין לשמאל", () => {
  const rect = { x: 0, y: 88, width: 1208, height: 584 };
  assert.equal(urls.viewBounds(rect, 1280, "he").x, 72);
  assert.equal(urls.viewBounds(rect, 1280, "he-IL").x, 72);
  assert.equal(urls.viewBounds({ ...rect, x: 360, width: 848 }, 1280, "he").x, 72);
  assert.equal(urls.viewBounds(rect, 1280, "en-US").x, 0);
});

test("android: parseBadging, explainInstallError, looksLikeApk", () => {
  const { parseBadging, explainInstallError, looksLikeApk, supportsEngine } = require("../src/main/android");
  const p = parseBadging("package: name='com.x.y' versionCode='1'\napplication-label:'האפליקציה'\n");
  assert.deepEqual(p, { packageName: "com.x.y", label: "האפליקציה" });
  assert.equal(explainInstallError("Failure [INSTALL_FAILED_VERSION_DOWNGRADE]").detail, "INSTALL_FAILED_VERSION_DOWNGRADE");
  assert.match(explainInstallError("Failure [INSTALL_FAILED_NO_MATCHING_ABIS]").reason, /מעבד/);
  const file = path.join(require("os").tmpdir(), `t-${process.pid}.apk`);
  fs.writeFileSync(file, "PKxx");
  assert.equal(looksLikeApk(file), true);
  fs.writeFileSync(file, "<html>");
  assert.equal(looksLikeApk(file), false);
  fs.rmSync(file);
  assert.equal(supportsEngine("10.0.26200"), true);
  assert.equal(supportsEngine("10.0.19045"), false);
});
