#!/usr/bin/env node
// כלי ההעלאה של עוגן פליי - להעלאת אפליקציות ותוכנות מהמחשב (גם ע"י Claude Code ועוזרים דומים).
// קובץ יחיד, בלי תלויות. דורש Node 18 ומעלה. הסבר: ogenplay help
import { createReadStream } from "node:fs";
import { chmod, copyFile, mkdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import { spawn } from "node:child_process";
import http from "node:http";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const SERVER = (process.env.OGENPLAY_URL || "https://ogenplay.com").replace(/\/+$/, "");
const HOME_DIR = process.env.OGENPLAY_HOME || path.join(os.homedir(), ".ogenplay");
const CONFIG_FILE = path.join(HOME_DIR, "config.json");
const SKILL_DIR = path.join(process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), ".claude"), "skills", "ogenplay");
const AUTO_ICON_FILE = /\.(apk|apks|xapk|apkm|exe|msi|msix|msixbundle|appx|appxbundle|zip)$/i;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".gif": "image/gif" };
const PC_ANDROID_LABEL = "לא רלוונטי (תוכנה למחשב)";

const HELP = `כלי ההעלאה של עוגן פליי

התחברות (פעם אחת, עם החשבון שלכם באתר - גם התחברות עם Google):
  ogenplay login               מציג קוד, פותח את האתר וממתין לאישור
  ogenplay login --no-wait     רק מציג קוד ומסיים; אחרי האישור: ogenplay login --check
  ogenplay logout

מידע:
  ogenplay me [--json]         החשבון, המכסות, האפליקציות שלי, קטגוריות וגרסאות אנדרואיד

העלאת אפליקציה / תוכנה חדשה:
  ogenplay upload <קובץ> --name "שם" --version 1.0.0 [אפשרויות]
    --min-android <מספר|pc>    גרסת אנדרואיד מינימלית (4-15). חובה לקובץ APK
    --category <ערך>           קטגוריה (ראו me). ברירת מחדל: general
    --short "תיאור קצר"
    --description "טקסט"       או --description-file <קובץ טקסט>
    --icon <תמונה>             בלי זה האייקון מחולץ מקובץ ההתקנה (APK/EXE/MSI ועוד)
    --screenshot <תמונה>       אפשר לחזור על האפשרות כמה פעמים
    --offline <offline|online|unknown>
    --netfree                  מותאם נטפרי (עבר עריכה להמעטת פרסומות)
    --zip-target <apps|software>   חובה לקובץ ZIP
    --partner <שם משתמש>       העלאה שיתופית
    --package <שם חבילה>
    --allow-duplicate          להעלות גם אם כבר יש לכם אפליקציה באותו שם
    --dry-run                  לבדוק הכול בלי להעלות

גרסה חדשה לאפליקציה קיימת:
  ogenplay update <מזהה או שם> <קובץ> --version 1.1.0 [--zip-target apps|software] [--dry-run]

התקנה ל-Claude Code:
  ogenplay install             שומר את הכלי ומלמד את Claude להשתמש בו ("תעלה לעוגן פליי")

כל העלאה עוברת בדיקה של צוות האתר לפני שהיא מתפרסמת.`;

class CliError extends Error {}
const fail = (message) => {
  throw new CliError(message);
};

// ---------- ארגומנטים ----------
const BOOLEAN_FLAGS = new Set(["json", "netfree", "dry-run", "no-wait", "check", "allow-duplicate", "help"]);
const VALUE_FLAGS = new Set([
  "name", "version", "min-android", "category", "short", "description", "description-file", "icon",
  "screenshot", "offline", "zip-target", "partner", "package"
]);

export function parseArgs(argv) {
  const positional = [];
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (!arg.startsWith("--")) {
      positional.push(arg);
      continue;
    }
    const eq = arg.indexOf("=");
    const key = arg.slice(2, eq === -1 ? undefined : eq);
    if (BOOLEAN_FLAGS.has(key)) {
      flags[key] = true;
      continue;
    }
    if (!VALUE_FLAGS.has(key)) fail(`אפשרות לא מוכרת: --${key}`);
    const value = eq === -1 ? argv[++i] : arg.slice(eq + 1);
    if (value === undefined || (eq === -1 && value.startsWith("--"))) fail(`חסר ערך לאפשרות --${key}`);
    if (key === "screenshot") (flags.screenshot ??= []).push(value);
    else flags[key] = value;
  }
  return { positional, flags };
}

// ---------- הגדרות מקומיות ----------
async function readConfig() {
  try {
    return JSON.parse(await readFile(CONFIG_FILE, "utf8"));
  } catch {
    return {};
  }
}

async function writeConfig(config) {
  await mkdir(HOME_DIR, { recursive: true, mode: 0o700 });
  await writeFile(CONFIG_FILE, JSON.stringify(config, null, 2), { mode: 0o600 });
  await chmod(CONFIG_FILE, 0o600).catch(() => {});
}

// ---------- פניות לאתר ----------
async function api(route, { method = "GET", body, token } = {}) {
  let res;
  try {
    res = await fetch(`${SERVER}${route}`, {
      method,
      redirect: "error",
      headers: {
        ...(body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
  } catch (e) {
    fail(`אין חיבור אל ${SERVER} (${e.cause?.message || e.message})`);
  }
  const json = await res.json().catch(() => null);
  if (!res.ok || !json) fail(json?.error || `האתר החזיר שגיאה (קוד ${res.status})`);
  return json;
}

async function requireToken() {
  const config = await readConfig();
  // אסימון נשלח רק לאתר שהנפיק אותו
  if (!config.token || config.server !== SERVER) fail("לא מחוברים. הריצו קודם: ogenplay login");
  return config.token;
}

// העלאה ישירה לאחסון. דרך node:http כדי שקובץ גדול בחיבור איטי לא ייקטע בגלל מגבלת זמן.
function putFile(url, file, size, contentType) {
  return new Promise((resolve, reject) => {
    const target = new URL(url);
    const client = target.protocol === "http:" ? http : https;
    const req = client.request(target, { method: "PUT", headers: { "Content-Type": contentType, "Content-Length": size } }, (res) => {
      res.resume();
      res.on("end", () =>
        res.statusCode >= 200 && res.statusCode < 300 ? resolve() : reject(new CliError(`העלאת הקובץ לאחסון נכשלה (קוד ${res.statusCode})`))
      );
    });
    req.on("error", (e) => reject(new CliError(`העלאת הקובץ לאחסון נכשלה: ${e.message}`)));
    const stream = createReadStream(file);
    let sent = 0;
    let shown = 0;
    stream.on("data", (chunk) => {
      sent += chunk.length;
      const percent = Math.floor((sent / size) * 100);
      if (size > 5 * 1024 * 1024 && percent >= shown + 20) {
        shown = percent - (percent % 20);
        console.error(`  ${shown}%`);
      }
    });
    stream.on("error", (e) => req.destroy(e));
    stream.pipe(req);
  });
}

// ---------- בדיקות קבצים וערכים ----------
async function fileInfo(file, label = "הקובץ") {
  const info = await stat(file).catch(() => null);
  if (!info?.isFile()) fail(`${label} לא נמצא: ${file}`);
  if (!info.size) fail(`${label} ריק: ${file}`);
  return { path: file, name: path.basename(file), size: info.size };
}

async function imageInfo(file, label) {
  const info = await fileInfo(file, label);
  const contentType = IMAGE_TYPES[path.extname(file).toLowerCase()];
  if (!contentType) fail(`${label} חייב להיות png, jpg, webp או gif: ${file}`);
  if (info.size > MAX_IMAGE_BYTES) fail(`${label} גדול מדי (מקסימום 5MB): ${file}`);
  return { ...info, contentType };
}

export function fileKind(name) {
  const lower = name.toLowerCase();
  if ([".apk", ".apks", ".xapk"].some((ext) => lower.endsWith(ext))) return "apk";
  return lower.endsWith(".zip") ? "zip" : "software";
}

export function androidLabel(value, kind, allowed) {
  if (value === undefined) {
    if (kind === "software") return PC_ANDROID_LABEL;
    fail("חובה לציין --min-android (מספר בין 4 ל-15, או pc לתוכנה למחשב)");
  }
  const label =
    value === "pc"
      ? PC_ANDROID_LABEL
      : allowed.find((v) => v === value || v.startsWith(`אנדרואיד ${value} `));
  if (!label) fail(`ערך לא תקין (--min-android): ${value}. אפשרויות: 4-15 או pc`);
  return label;
}

export function textToHtml(text) {
  const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => `<p>${escape(p).replace(/\n/g, "<br>")}</p>`)
    .join("");
}

function zipTargetFor(kind, flag) {
  if (flag !== undefined && !["apps", "software"].includes(flag)) fail("--zip-target חייב להיות apps או software");
  if (kind === "zip" && !flag) fail("לקובץ ZIP חובה לציין --zip-target apps (אפליקציה) או software (תוכנה)");
  return flag === "software" ? "software" : "apk";
}

function checkSize(file, me) {
  if (file.size > me.maxFileMb * 1024 * 1024) {
    fail(`הקובץ שוקל ${(file.size / 1024 / 1024).toFixed(1)}MB, והמקסימום בחשבון שלכם הוא ${me.maxFileMb}MB`);
  }
}

// ---------- התחברות ----------
function openBrowser(url) {
  const [command, args] =
    process.platform === "win32"
      ? ["rundll32", ["url.dll,FileProtocolHandler", url]]
      : process.platform === "darwin"
        ? ["open", [url]]
        : ["xdg-open", [url]];
  try {
    const child = spawn(command, args, { stdio: "ignore", detached: true });
    child.on("error", () => {});
    child.unref();
  } catch {
    // המשתמש יפתח את הקישור בעצמו
  }
}

async function checkApproval(pending) {
  const result = await api("/api/cli/auth/poll", { method: "POST", body: { deviceCode: pending.deviceCode } });
  if (result.status === "approved") {
    await writeConfig({ server: SERVER, token: result.token, expiresAt: result.expiresAt });
    const me = await api("/api/cli/me", { token: result.token });
    console.log(`מחוברים בתור ${me.username}.`);
    return true;
  }
  if (result.status === "pending") return false;
  await writeConfig({});
  fail(result.status === "denied" ? "הבקשה נדחתה באתר." : "הקוד פג. הריצו שוב: ogenplay login");
}

async function login(flags) {
  if (flags.check) {
    const { pending, server } = await readConfig();
    if (!pending || server !== SERVER) fail("אין בקשת התחברות פתוחה. הריצו: ogenplay login");
    if (!(await checkApproval(pending))) console.log("עדיין ממתינים לאישור באתר. אחרי האישור הריצו שוב: ogenplay login --check");
    return;
  }

  const start = await api("/api/cli/auth/start", { method: "POST", body: { deviceName: `${os.hostname()} (${process.platform})` } });
  const pending = { deviceCode: start.deviceCode };
  await writeConfig({ server: SERVER, pending });
  const url = `${SERVER}/cli`;
  console.log(`\nכדי לחבר את המחשב לחשבון שלכם:\n  1. פתחו: ${url}\n  2. התחברו (למשל עם Google) והקלידו את הקוד:  ${start.userCode}\n  3. לחצו "אישור"\n`);
  openBrowser(url);
  if (flags["no-wait"]) {
    console.log("אחרי האישור הריצו: ogenplay login --check");
    return;
  }

  console.log("ממתינים לאישור...");
  const deadline = Date.now() + start.expiresIn * 1000;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, start.interval * 1000));
    if (await checkApproval(pending)) return;
  }
  fail("הקוד פג. הריצו שוב: ogenplay login");
}

async function logout() {
  const config = await readConfig();
  if (config.token && config.server === SERVER) {
    await api("/api/cli/logout", { method: "POST", token: config.token }).catch((e) => console.error(e.message));
  }
  await rm(CONFIG_FILE, { force: true });
  console.log("התנתקתם.");
}

async function showMe(flags) {
  const me = await api("/api/cli/me", { token: await requireToken() });
  if (flags.json) return console.log(JSON.stringify(me, null, 2));
  console.log(`${me.username} · מסלול ${me.plan} · ${me.appsUsed}/${me.maxApps} אפליקציות · עד ${me.maxFileMb}MB לקובץ`);
  if (!me.canUpload) console.log("החשבון עדיין לא חשבון מפתח - הירשמו כמפתחים בעמוד הפרופיל באתר.");
  console.log("\nהאפליקציות שלי:");
  for (const a of me.apps) console.log(`  ${a.id}  ${a.name}  גרסה ${a.version}  (${a.status}, ${a.downloads} הורדות)`);
  if (!me.apps.length) console.log("  אין עדיין");
  console.log(`\nקטגוריות: ${me.categories.map((c) => `${c.value} (${c.label})`).join(", ")}`);
}

// ---------- העלאה ----------
async function upload(positional, flags) {
  const filePath = positional[0] ?? fail('שימוש: ogenplay upload <קובץ> --name "שם" --version 1.0.0');
  const name = flags.name?.trim() || fail("חובה לציין --name");
  const version = flags.version?.trim() || fail("חובה לציין --version");
  const file = await fileInfo(filePath);
  const kind = fileKind(file.name);
  const zipTarget = zipTargetFor(kind, flags["zip-target"]);
  const offlineSupport = flags.offline ?? "unknown";
  if (!["offline", "online", "unknown"].includes(offlineSupport)) fail("--offline חייב להיות offline, online או unknown");
  if (flags.description !== undefined && flags["description-file"] !== undefined) fail("בחרו --description או --description-file, לא שניהם");
  const description = flags["description-file"]
    ? await readFile(flags["description-file"], "utf8").catch(() => fail(`קובץ התיאור לא נמצא: ${flags["description-file"]}`))
    : (flags.description ?? "");
  const icon = flags.icon ? await imageInfo(flags.icon, "האייקון") : null;
  const screenshots = [];
  for (const s of flags.screenshot ?? []) screenshots.push(await imageInfo(s, "צילום המסך"));

  const canAutoExtract = AUTO_ICON_FILE.test(file.name);
  if (!icon && !canAutoExtract) fail("חובה לצרף אייקון (--icon): מקובץ מהסוג הזה אי אפשר לחלץ אוטומטית");

  const token = await requireToken();
  const me = await api("/api/cli/me", { token });
  if (!me.canUpload) fail("רק חשבון מפתח יכול להעלות. הירשמו כמפתחים בעמוד הפרופיל באתר.");
  checkSize(file, me);
  if (me.appsUsed >= me.maxApps) fail(`הגעתם למכסת האפליקציות (${me.maxApps})`);
  if (screenshots.length > me.maxScreenshots) fail(`אפשר לצרף עד ${me.maxScreenshots} צילומי מסך`);
  const minAndroidVersion = androidLabel(flags["min-android"], kind, me.androidVersions);
  const category = flags.netfree ? "netfree" : (flags.category ?? "general");
  if (flags.category && !me.categories.some((c) => c.value === flags.category)) {
    fail(`קטגוריה לא קיימת: ${flags.category}. אפשרויות: ${me.categories.map((c) => c.value).join(", ")}`);
  }
  const existing = me.apps.find((a) => a.name.trim().toLowerCase() === name.toLowerCase());
  if (existing && !flags["allow-duplicate"]) {
    fail(`כבר יש לכם אפליקציה בשם הזה. לגרסה חדשה: ogenplay update ${existing.id} <קובץ> --version ${version}\n(להעלאה כאפליקציה נפרדת: --allow-duplicate)`);
  }

  if (flags["dry-run"]) {
    console.log("בדיקה בלבד - לא הועלה כלום. הפרטים:");
    console.log(JSON.stringify({ file: file.name, sizeBytes: file.size, name, version, category, minAndroidVersion, offlineSupport, icon: icon?.name ?? "חילוץ אוטומטי", screenshots: screenshots.length }, null, 2));
    return;
  }

  const contentType = "application/octet-stream";
  const init = await api("/api/apps/upload-init", {
    method: "POST",
    token,
    body: {
      fileName: file.name,
      fileSize: file.size,
      contentType,
      iconFileName: icon?.name,
      iconContentType: icon?.contentType,
      screenshots: screenshots.map((s) => ({ fileName: s.name, contentType: s.contentType })),
      partnerUsername: flags.partner
    }
  });

  console.error(`מעלה את ${file.name}...`);
  await putFile(init.uploadUrl, file.path, file.size, contentType);

  const warnings = [];
  let iconKey = null;
  let packageName = flags.package;
  if (icon) {
    try {
      await putFile(init.iconUploadUrl, icon.path, icon.size, icon.contentType);
      iconKey = init.iconKey;
    } catch (e) {
      warnings.push(`האייקון לא הועלה: ${e.message}`);
    }
  }
  if (canAutoExtract && (!icon || !packageName)) {
    try {
      const extracted = await api("/api/apps/extract-icon", { method: "POST", token, body: { fileKey: init.fileKey, packageOnly: !!icon } });
      if (!icon && extracted.iconKey) iconKey = extracted.iconKey;
      packageName ||= extracted.packageName;
      if (!icon && !iconKey) warnings.push("לא הצלחנו לחלץ אייקון מהקובץ - אפשר להוסיף אייקון בעריכת האפליקציה באתר");
    } catch {
      // לא קריטי
    }
  }

  const screenshotKeys = [];
  for (let i = 0; i < (init.screenshotUploads?.length ?? 0); i++) {
    try {
      await putFile(init.screenshotUploads[i].uploadUrl, screenshots[i].path, screenshots[i].size, screenshots[i].contentType);
      screenshotKeys.push(init.screenshotUploads[i].key);
    } catch (e) {
      warnings.push(`צילום מסך לא הועלה (${screenshots[i].name}): ${e.message}`);
    }
  }

  const { app } = await api("/api/apps/finalize", {
    method: "POST",
    token,
    body: {
      name,
      version,
      category,
      shortDescription: flags.short ?? "",
      descriptionHtml: textToHtml(description),
      fileKey: init.fileKey,
      fileName: file.name,
      iconKey,
      minAndroidVersion,
      offlineSupport,
      zipTarget,
      packageName,
      screenshotKeys,
      partnerUsername: flags.partner
    }
  });

  if (!iconKey) warnings.push("אין לאפליקציה אייקון - הוסיפו אחד בעריכת האפליקציה באתר.");
  for (const w of warnings) console.log(`שימו לב: ${w}`);
  console.log(
    app.status === "approved" ? `"${name}" פורסמה.` : `"${name}" הועלתה ונשלחה לבדיקת הצוות.`
  );
  console.log(`${SERVER}/apps/${app.slug || app.id}\nמזהה: ${app.id}`);
}

async function update(positional, flags) {
  const [which, filePath] = positional;
  if (!which || !filePath) fail("שימוש: ogenplay update <מזהה או שם> <קובץ> --version 1.1.0");
  const version = flags.version?.trim() || fail("חובה לציין --version");
  const file = await fileInfo(filePath);
  const zipTarget = zipTargetFor(fileKind(file.name), flags["zip-target"]);

  const token = await requireToken();
  const me = await api("/api/cli/me", { token });
  const matches = me.apps.filter((a) => a.id === which || a.name.trim().toLowerCase() === which.trim().toLowerCase() || a.packageName === which);
  if (matches.length === 0) fail(`לא נמצאה אפליקציה שלכם בשם או במזהה: ${which}. ראו: ogenplay me`);
  if (matches.length > 1) fail(`יש כמה אפליקציות שמתאימות. ציינו מזהה: ${matches.map((a) => a.id).join(", ")}`);
  const app = matches[0];
  if (version === String(app.version).trim()) fail(`מספר הגרסה זהה לגרסה הנוכחית (${app.version})`);

  if (flags["dry-run"]) {
    console.log(`בדיקה בלבד - לא הועלה כלום. ${app.name}: גרסה ${app.version} -> ${version}, קובץ ${file.name}`);
    return;
  }

  const contentType = "application/octet-stream";
  // מכסת הגודל לגרסה חדשה נבדקת בשרת (תלויה בבעל האפליקציה)
  const init = await api(`/api/apps/${app.id}/version-upload-init`, {
    method: "POST",
    token,
    body: { fileName: file.name, fileSize: file.size, contentType }
  });
  console.error(`מעלה את ${file.name}...`);
  await putFile(init.uploadUrl, file.path, file.size, contentType);
  const done = await api(`/api/apps/${app.id}/version-finalize`, {
    method: "POST",
    token,
    body: { fileKey: init.fileKey, fileName: file.name, version, zipTarget }
  });

  console.log(
    done.pendingProposal
      ? `גרסה ${version} של "${app.name}" נשלחה לבדיקת הצוות. עד לאישור מוצגת בחנות הגרסה הקודמת.`
      : `גרסה ${version} של "${app.name}" נשמרה.`
  );
  console.log(`${SERVER}/apps/${app.id}`);
}

// ---------- התקנה ל-Claude Code ----------
export function skillText(scriptPath) {
  const run = `node "${scriptPath}"`;
  return `---
name: ogenplay
description: העלאת אפליקציה או תוכנה לחנות עוגן פליי (ogenplay.com) ופרסום גרסה חדשה. להשתמש כשהמשתמש מבקש להעלות, לפרסם או לעדכן משהו בעוגן פליי / Ogen Play.
---

# העלאה לעוגן פליי

הכלי: \`${run} <פקודה>\`. לרשימת כל האפשרויות: \`${run} help\`.

## סדר הפעולות
1. \`${run} me --json\` - בודק שמחוברים, ומחזיר את האפליקציות הקיימות, הקטגוריות והמכסות.
2. אם לא מחוברים: \`${run} login --no-wait\`, להציג למשתמש את הקישור והקוד, ואחרי שאישר: \`${run} login --check\`.
   המשתמש מתחבר ומאשר בעצמו בדפדפן. אין לבקש ממנו סיסמה.
3. אם האפליקציה כבר קיימת ברשימה - \`update\`. אחרת - \`upload\`.
4. להריץ קודם עם \`--dry-run\`, להציג למשתמש את הפרטים (שם, גרסה, קובץ, קטגוריה, תיאור), ורק אחרי אישורו להעלות.

## כללים
- את מספר הגרסה וגרסת האנדרואיד המינימלית לקחת מהפרויקט (למשל versionName ו-minSdk ב-build.gradle) ולא לנחש.
  המרת minSdk לגרסת אנדרואיד: 21-22=5, 23=6, 24-25=7, 26-27=8, 28=9, 29=10, 30=11, 31-32=12, 33=13, 34=14, 35=15.
- להעלות קובץ release חתום, לא קובץ debug.
- אם לא ידוע אם האפליקציה עובדת בלי אינטרנט (--offline) או אם היא מותאמת נטפרי (--netfree) - לשאול את המשתמש.
- חוקי האתר: אסורים תמונות לא צנועות או תוכן שאינו הולם לציבור החרדי, בממשק, בתיאור, בסמל או בכל מקום אחר. הפרה חוסמת את החשבון לצמיתות.
- כל העלאה עוברת בדיקה ידנית לפני שהיא מתפרסמת.
`;
}

async function install() {
  const source = fileURLToPath(import.meta.url);
  const target = path.join(HOME_DIR, "ogenplay.mjs");
  await mkdir(HOME_DIR, { recursive: true, mode: 0o700 });
  if (path.resolve(source) !== path.resolve(target)) await copyFile(source, target);
  await mkdir(SKILL_DIR, { recursive: true });
  await writeFile(path.join(SKILL_DIR, "SKILL.md"), skillText(target.replace(/\\/g, "/")));
  console.log(`הכלי נשמר ב: ${target}\nClaude Code למד להשתמש בו: ${path.join(SKILL_DIR, "SKILL.md")}`);
  console.log('עכשיו התחברו (ogenplay login), ובשיחה חדשה עם Claude אפשר לכתוב: "תעלה את האפליקציה לעוגן פליי".');
}

export async function main(argv) {
  const [command = "help", ...rest] = argv;
  const { positional, flags } = parseArgs(rest);
  if (flags.help || ["help", "--help", "-h"].includes(command)) return console.log(HELP);
  const commands = {
    login: () => login(flags),
    logout,
    me: () => showMe(flags),
    whoami: () => showMe(flags),
    upload: () => upload(positional, flags),
    update: () => update(positional, flags),
    install
  };
  if (!Object.hasOwn(commands, command)) fail(`פקודה לא מוכרת: ${command}. ראו: ogenplay help`);
  await commands[command]();
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch((e) => {
    console.error(e instanceof CliError ? e.message : `שגיאה לא צפויה: ${e.stack || e}`);
    process.exitCode = 1;
  });
}
