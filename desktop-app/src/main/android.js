// אפליקציות אנדרואיד בתוך ווינדוס: מנוע (Windows Subsystem for Android) וכלי התקנה (adb, aapt)
// שארוזים עם התוכנה. הלוגיקה דומה לסקריפט ההתקנה שהיה עד כה בלחיצה כפולה על קובץ APK.
const { app, dialog, shell } = require("electron");
const { execFile } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const WSA_PACKAGE = "MicrosoftCorporationII.WindowsSubsystemForAndroid";
const DEVICE = "127.0.0.1:58526";
const PUBLIC_DIR = path.join(process.env.PUBLIC || "C:\\Users\\Public", "OgenPlay");
const ENGINE_DIR = path.join(process.env.ProgramData || "C:\\ProgramData", "OgenPlay", "engine");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** קובץ APK תקין הוא ארכיון zip, כלומר מתחיל ב-PK. */
function looksLikeApk(file) {
  try {
    const fd = fs.openSync(file, "r");
    const head = Buffer.alloc(2);
    const read = fs.readSync(fd, head, 0, 2, 0);
    fs.closeSync(fd);
    return read === 2 && head[0] === 0x50 && head[1] === 0x4b;
  } catch {
    return false;
  }
}

/** שם החבילה והשם שמוצג למשתמש, מתוך הפלט של `aapt dump badging`. */
function parseBadging(text) {
  const pkg = /package: name='([^']+)'/.exec(text);
  const label = /application-label:'([^'\r\n]+)'/.exec(text);
  return { packageName: pkg ? pkg[1] : null, label: label ? label[1] : null };
}

/** הסבר בעברית לשגיאת התקנה של adb. */
function explainInstallError(output) {
  const reasons = [
    [/VERSION_DOWNGRADE/, "כבר מותקנת גרסה חדשה יותר. כדי להתקין את הישנה צריך קודם להסיר את החדשה."],
    [/UPDATE_INCOMPATIBLE/, "מותקנת כבר אפליקציה כזו עם חתימה אחרת. צריך קודם להסיר אותה."],
    [/NO_MATCHING_ABIS/, "הקובץ לא מתאים לסוג המעבד של המחשב."],
    [/OLDER_SDK/, "האפליקציה דורשת גרסת אנדרואיד חדשה יותר."],
    [/INSUFFICIENT_STORAGE/, "אין מספיק מקום פנוי."],
    [/MISSING_SPLIT/, "זה רק חלק מאפליקציה מפוצלת. צריך להוריד קובץ APK מלא."],
    [/NO_CERTIFICATES|PARSE_FAILED|INVALID_APK/, "הקובץ פגום או לא חתום."]
  ];
  const detail = (/(INSTALL_\w+)/.exec(output) || [])[1] || output.trim().split(/\r?\n/).pop() || "";
  const hit = reasons.find(([re]) => re.test(output));
  return { reason: hit ? hit[1] : "ההתקנה נכשלה.", detail };
}

/** האם גרסת ווינדוס תומכת במנוע (ווינדוס 11 ומעלה). */
function supportsEngine(release = os.release()) {
  const build = Number(release.split(".")[2]);
  return build >= 22000;
}

function run(file, args, { timeout = 60_000 } = {}) {
  return new Promise((resolve) => {
    execFile(file, args, { timeout, windowsHide: true, encoding: "utf8", maxBuffer: 8 * 1024 * 1024 }, (error, stdout, stderr) => {
      resolve({ code: error ? (typeof error.code === "number" ? error.code : 1) : 0, out: `${stdout || ""}${stderr || ""}` });
    });
  });
}

const powershell = (script, options) =>
  run("powershell.exe", ["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", script], options);

function createAndroid({ getWindow, onChange }) {
  const resources = app.isPackaged ? process.resourcesPath : path.join(__dirname, "..", "..");
  const toolsDir = path.join(resources, "tools");
  const bundledEngine = path.join(resources, "engine");
  const adb = path.join(toolsDir, "adb.exe");
  const aapt = path.join(toolsDir, "aapt.exe");

  let busy = false;
  let status = { busy: false, text: "", engine: { installed: false, running: false, bundled: false, supported: true } };

  const publish = () => onChange({ ...status });
  function set(text, isBusy = busy) {
    status = { ...status, busy: isBusy, text };
    publish();
  }

  const box = (options) => dialog.showMessageBox(getWindow() || undefined, { noLink: true, ...options });
  const hasBundledEngine = () => fs.existsSync(path.join(bundledEngine, "AppxManifest.xml"));

  async function engineInfo() {
    const result = await powershell(
      `Get-AppxPackage -Name ${WSA_PACKAGE} | Select-Object -First 1 -ExpandProperty InstallLocation`,
      { timeout: 30_000 }
    );
    const location = result.code === 0 ? result.out.trim().split(/\r?\n/).pop() : "";
    const installed = !!location && fs.existsSync(path.join(location, "WsaClient", "WsaClient.exe"));
    const running = (await powershell("[bool](Get-Process vmmemWSA -ErrorAction SilentlyContinue)", { timeout: 15_000 })).out.trim() === "True";
    return { installed, running, location: installed ? location : "", bundled: hasBundledEngine(), supported: supportsEngine() };
  }

  async function refresh() {
    status = { ...status, engine: await engineInfo() };
    publish();
    return status.engine;
  }

  // wsa:// הוא הפרוטוקול ש-WSA רושם; הפעלה דרכו עובדת גם כשהתהליך עוד לא רץ
  const launch = (target) => shell.openExternal(target).catch(() => {});

  /** התקנת המנוע שארוז בתוכנה: דורשת אישור מנהל, ולפעמים הפעלה מחדש של המחשב. */
  async function installEngine() {
    const engine = await refresh();
    if (engine.installed) return true;
    if (!engine.supported) {
      await box({ type: "info", message: "אפליקציות אנדרואיד דורשות ווינדוס 11", detail: "בגרסה הזו של ווינדוס אי אפשר להפעיל אנדרואיד." });
      return false;
    }
    if (!engine.bundled) {
      await box({
        type: "warning",
        message: "מנוע האנדרואיד לא נמצא בתוכנה הזו",
        detail: "הגרסה שהתקנתם נבנתה בלי המנוע. הורידו מהחנות את גרסת התוכנה המלאה ('עוגן פליי למחשב - מלא') והתקינו אותה."
      });
      return false;
    }
    const { response } = await box({
      type: "question",
      message: "להתקין את מנוע האנדרואיד?",
      detail:
        "זו הגדרה חד-פעמית של כמה דקות. ווינדוס יבקש אישור מנהל, ואם צריך להפעיל רכיב וירטואלי - יהיה צורך להפעיל את המחשב מחדש בסוף.",
      buttons: ["התקנה", "ביטול"],
      defaultId: 0,
      cancelId: 1
    });
    if (response !== 0) return false;

    set("מתקין את מנוע האנדרואיד... (כמה דקות, אשרו את חלון ווינדוס)", true);
    fs.mkdirSync(PUBLIC_DIR, { recursive: true });
    const log = path.join(PUBLIC_DIR, "engine-setup.log");
    const q = (s) => `'${String(s).replace(/'/g, "''")}'`;
    const script = path.join(toolsDir, "setup-engine.ps1");
    const result = await powershell(
      `try { $p = Start-Process powershell -Verb RunAs -Wait -PassThru -WindowStyle Hidden -ArgumentList ` +
        `'-NoProfile','-ExecutionPolicy','Bypass','-File',${q(script)},'-Source',${q(bundledEngine)},'-Target',${q(ENGINE_DIR)},'-Log',${q(log)}; exit $p.ExitCode } catch { exit 2 }`,
      { timeout: 30 * 60_000 }
    );
    const after = await refresh();
    if (result.code === 2) {
      await box({ type: "info", message: "ההתקנה בוטלה", detail: "לא אושר חלון ההרשאות של ווינדוס." });
      return false;
    }
    if (result.code === 3010) {
      await box({
        type: "info",
        message: "צריך להפעיל את המחשב מחדש",
        detail: "הופעל רכיב וירטואלי של ווינדוס. אחרי הפעלה מחדש פתחו שוב את הקובץ, והמנוע יהיה מוכן."
      });
      return false;
    }
    if (result.code !== 0 || !after.installed) {
      const { response: more } = await box({
        type: "error",
        message: "התקנת המנוע נכשלה",
        detail: `פרטים נשמרו בקובץ: ${log}`,
        buttons: ["הצג את הקובץ", "סגירה"],
        defaultId: 1,
        cancelId: 1
      });
      if (more === 0) shell.showItemInFolder(log);
      return false;
    }
    return true;
  }

  const adbRun = (args, options) => run(adb, args, options);
  async function deviceState() {
    const { out } = await adbRun(["devices"], { timeout: 15_000 });
    const m = new RegExp(`${DEVICE.replace(/\./g, "\\.")}\\s+(\\w+)`).exec(out);
    return m ? m[1] : "none";
  }

  /** מחבר את adb לאנדרואיד, ומעיר אותו אם צריך. מחזיר true כשהחיבור מוכן. */
  async function connect() {
    const running = (await engineInfo()).running;
    if (running) {
      await adbRun(["connect", DEVICE], { timeout: 15_000 });
      await sleep(1500);
      const state = await deviceState();
      if (state === "device") return true;
      if (state !== "unauthorized") launch("wsa://system");
    } else {
      // חיבור בזמן שאנדרואיד עולה גורם לבקשת ההרשאה להיאבד, ולכן קודם מנתקים
      await adbRun(["kill-server"], { timeout: 15_000 });
      set("מפעיל את אנדרואיד... (כדקה)");
      launch("wsa://system");
      await sleep(40_000);
    }
    const deadline = Date.now() + 90_000;
    while (Date.now() < deadline) {
      await adbRun(["connect", DEVICE], { timeout: 15_000 });
      await sleep(3000);
      const state = await deviceState();
      if (state === "device") return true;
      set(
        state === "unauthorized"
          ? "אם נפתח חלון שמבקש לאשר ניפוי באגים - סמנו 'אפשר תמיד' ולחצו 'אפשר'"
          : "ממתין לאנדרואיד..."
      );
    }
    return false;
  }

  async function installApk(file) {
    if (busy) {
      await box({ type: "info", message: "יש התקנה בעיצומה", detail: "חכו שתסתיים ונסו שוב." });
      return;
    }
    busy = true;
    const name = path.basename(file);
    let work = null;
    try {
      if (!fs.existsSync(file)) return void (await box({ type: "error", message: "הקובץ לא נמצא", detail: file }));
      if (!looksLikeApk(file)) {
        return void (await box({
          type: "error",
          message: `${name}\n\nזה לא קובץ אפליקציה תקין`,
          detail: "לעתים זה דף חסימה של הסינון שנשמר במקום הקובץ, או הורדה שנקטעה."
        }));
      }
      set("בודק את מנוע האנדרואיד...", true);
      if (!(await refresh()).installed && !(await installEngine())) return;

      // כלי ההתקנה נכשלים על נתיב עם עברית, ולכן עובדים על עותק בנתיב באנגלית
      set(`מכין את ${name}`, true);
      work = path.join(PUBLIC_DIR, `tmp-${process.pid}-${Date.now()}`);
      fs.mkdirSync(work, { recursive: true });
      const copy = path.join(work, "app.apk");
      fs.copyFileSync(file, copy);
      const info = parseBadging((await run(aapt, ["dump", "badging", copy])).out);
      const title = info.label || name;

      if (!(await connect())) {
        shell.openExternal("wsa-settings://").catch(() => {});
        await box({
          type: "warning",
          message: "לא הצלחתי להתחבר לאנדרואיד",
          detail: "בחלון ההגדרות שנפתח: ב'הגדרות מתקדמות' ודאו שמצב מפתח דלוק, ואז ב'מערכת' לחצו 'כיבוי'. אחרי זה נסו שוב."
        });
        return;
      }

      set(`מתקין את ${title}...`, true);
      const result = await adbRun(["-s", DEVICE, "install", "-r", copy], { timeout: 5 * 60_000 });
      if (/^Success/m.test(result.out)) {
        const { response } = await box({
          type: "info",
          message: `${title} הותקנה בהצלחה`,
          detail: "היא מופיעה גם בתפריט התחל של ווינדוס.",
          buttons: info.packageName ? ["פתיחה עכשיו", "סגירה"] : ["סגירה"],
          defaultId: 0,
          cancelId: info.packageName ? 1 : 0
        });
        if (response === 0 && info.packageName) launch(`wsa://${info.packageName}`);
      } else {
        const { reason, detail } = explainInstallError(result.out);
        await box({ type: "error", message: `${title}\n\n${reason}`, detail });
      }
    } catch (e) {
      await box({ type: "error", message: "אירעה שגיאה בהתקנה", detail: String(e?.message || e) });
    } finally {
      if (work) fs.rmSync(work, { recursive: true, force: true });
      busy = false;
      set("", false);
      refresh().catch(() => {});
    }
  }

  async function pickAndInstall() {
    const result = await dialog.showOpenDialog(getWindow() || undefined, {
      title: "בחרו קובץ אפליקציה (APK)",
      filters: [{ name: "אפליקציית אנדרואיד", extensions: ["apk"] }],
      properties: ["openFile"]
    });
    if (!result.canceled && result.filePaths[0]) await installApk(result.filePaths[0]);
  }

  async function openSettings() {
    if (!(await refresh()).installed && !(await installEngine())) return;
    shell.openExternal("wsa-settings://").catch(() => {});
  }

  return {
    get: () => ({ ...status }),
    refresh,
    installApk,
    pickAndInstall,
    installEngine: async () => {
      if (busy) return;
      busy = true;
      try {
        await installEngine();
      } finally {
        busy = false;
        set("", false);
        refresh().catch(() => {});
      }
    },
    openSettings,
    launchApp: (pkg) => status.engine.installed && launch(`wsa://${pkg}`)
  };
}

const isApkPath = (file) => /\.apk$/i.test(file);
const isAndroidPackage = (file) => /\.(apk|xapk|apks|apkm)$/i.test(file);

module.exports = { createAndroid, looksLikeApk, parseBadging, explainInstallError, supportsEngine, isApkPath, isAndroidPackage };
