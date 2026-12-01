// בדיקה חיה (פיתוח בלבד): OGEN_SMOKE=<תיקייה> מצלם את התוכנה במצבים שונים, כותב דוח ויוצא.
const { app } = require("electron");
const fs = require("fs");
const path = require("path");

module.exports = async ({ window, tabs, ses, updater, command, send }) => {
  const out = process.env.OGEN_SMOKE;
  fs.mkdirSync(out, { recursive: true });
  const report = { errors: [] };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const ui = (code) => window.webContents.executeJavaScript(code, true);
  window.webContents.on("console-message", (e) => e.level === "error" && report.errors.push(e.message));

  const shot = async (name) => {
    await sleep(600);
    // החלון ודף האתר הם שני משטחים נפרדים - מצלמים כל אחד
    window.show();
    window.moveTop();
    const grab = async (wc, file) => {
      for (let i = 0; i < 4; i++) {
        try {
          return fs.writeFileSync(path.join(out, file), (await wc.capturePage()).toPNG());
        } catch (e) {
          if (i === 3) report.errors.push(`${file}: ${e.message}`);
          await sleep(700);
        }
      }
    };
    await grab(window.webContents, `${name}-shell.png`);
    const site = tabs.active()?.view;
    if (site?.getVisible()) {
      await grab(site.webContents, `${name}-site.png`);
      report[`${name}-bounds`] = site.getBounds();
    }
  };

  try {
    await sleep(12000);
    const wc = tabs.active().view.webContents;
    report.url = wc.getURL();
    report.title = wc.getTitle();
    report.error = tabs.active().error;
    const cookies = await ses.cookies.get({ url: "https://ogenplay.com/", name: "ogen_client" });
    report.cookie = cookies.map(({ value, ...c }) => ({ ...c, valueOk: /^v1\.desktop\.\d+\.[0-9a-f]{64}$/.test(value) }));
    report.userAgent = await wc.executeJavaScript("navigator.userAgent");
    const res = await ses.fetch("https://ogenplay.com/");
    report.status = res.status;
    await shot("home");

    command("search", "vlc");
    await sleep(4000);
    report.search = await wc.executeJavaScript("[...document.querySelectorAll('input')].map(i=>i.value).filter(v=>v==='vlc')");
    await sleep(1500);
    await shot("search");

    send("app:command", { type: "panel", name: "settings" });
    await sleep(900);
    await shot("settings");
    report.account = await ui("document.querySelector('#account').innerText");
    send("app:command", { type: "panel", name: "settings" });
    await sleep(500);
    report.hidden = await wc.executeJavaScript("[...document.querySelectorAll('body > header, body > footer')].map(e=>getComputedStyle(e).display)");
    report.overflow = await wc.executeJavaScript("[document.documentElement.scrollWidth, document.documentElement.clientWidth]");

    send("app:command", { type: "palette" });
    await sleep(800);
    await shot("palette");
    send("app:command", { type: "escape" });

    command("new-tab");
    await sleep(500);
    command("open", "/forum");
    await sleep(5000);
    report.tabs = tabs.state().tabs.map((t) => ({ title: t.title, url: t.url }));
    await shot("forum");

    // הורדה מקומית לבדיקת מנהל ההורדות
    if (process.env.OGEN_SMOKE_DOWNLOAD) {
      ses.downloadURL(process.env.OGEN_SMOKE_DOWNLOAD);
      await sleep(4000);
      await shot("download");
      report.downloads = await ui("document.querySelector('#panel-body').innerText");
    }

    await tabs.active().view.webContents.loadURL("https://ogenplay.invalid/").catch(() => {});
    for (let i = 0; i < 40 && !tabs.active().error; i++) await sleep(500);
    report.offline = tabs.active().error?.description;
    await shot("offline");

    if (process.env.OGEN_UPDATE_URL) {
      for (let i = 0; i < 180 && !["ready", "error", "latest"].includes(updater.get().state); i++) await sleep(1000);
      await shot("update");
    }
    report.update = updater.get();
  } catch (e) {
    report.errors.push(String(e.stack || e));
  }
  fs.writeFileSync(path.join(out, "report.json"), JSON.stringify(report, null, 2));
  app.exit(0);
};
