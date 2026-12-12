import { NextResponse } from "next/server";

// "הדפדפן הכשר" של טלפון Uniwa V2000 (אפליקציה בכרטיס הזיכרון, E:\Ogen\Browser.jar).
// לטלפון אין HTTPS ואין מאגר תעודות, ולכן הוא פונה לכאן ב-HTTP רגיל (lite.ogenplay.com, ראו
// deploy/nginx/lite-http.conf). השרת טוען בעצמו את הדף ב-HTTPS, רק מאתרים שברשימה המאושרת,
// והופך אותו לשורות פשוטות שמתאימות למסך של 240x320 ולגלישה איטית:
//   T<tab>כותרת   H<tab>כותרת משנה   P<tab>פסקה   L<tab>טקסט<tab>קישור   N<tab>עמוד<tab>מתוך
// כל אתר אחר נדחה, כך שהנתיב הזה לא יכול לשמש פרוקסי פתוח.
// הוספת אתר: משתנה הסביבה LITE_SITES (רשימת דומיינים מופרדת בפסיקים) בנוסף לרשימה כאן.
const DEFAULT_SITES = ["mitmachim.top", "ogenplay.com", "hagizra.news"];
const PAGE_CHARS = 9000;          // בערך 10-20 מסכים בטלפון; המשך בעמוד הבא (p)
const MAX_HTML = 3_000_000;
const TIMEOUT_MS = 15000;

function allowed(host: string): boolean {
  const list = DEFAULT_SITES.concat((process.env.LITE_SITES || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
  host = host.toLowerCase();
  return list.some((d) => host === d || host.endsWith("." + d));
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", shy: "", ndash: "-", mdash: "-", hellip: "...", laquo: '"', raquo: '"', rlm: "", lrm: "" };
function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === "#") { const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ""; }
    return ENT[e.toLowerCase()] ?? m;
  });
}
const clean = (s: string) => decode(s.replace(/<[^>]*>/g, " ")).replace(/[\u200e\u200f\u202a-\u202e]/g, "").replace(/[\t\r\n ]+/g, " ").trim();

// HTML -> שורות. לא פרסר מלא: מספיק לאתרי תוכן ופורומים, ובלי תלות חיצונית.
function toLines(html: string, base: URL): string[] {
  const titleM = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  html = html.replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<(script|style|noscript|svg|template|iframe|head|form|select|button|nav|footer)\b[\s\S]*?<\/\1>/gi, " ");
  const out: string[] = [];
  // גוף הדף בלבד
  const bodyM = /<body[^>]*>([\s\S]*)<\/body>/i.exec(html);
  const body = bodyM ? bodyM[1] : html;
  if (titleM) out.push("T\t" + clean(titleM[1]));
  let text = "";
  const flush = () => { const t = text.replace(/\s+/g, " ").trim(); if (t.length > 1) out.push("P\t" + t); text = ""; };
  const re = /<(\/?)([a-z0-9]+)([^>]*)>|([^<]+)/gi;
  let m: RegExpExecArray | null; let link: { href: string; text: string } | null = null; let head = 0;
  while ((m = re.exec(body))) {
    if (m[4] !== undefined) { const t = decode(m[4]).replace(/[\u200e\u200f]/g, ""); if (link) link.text += t; else text += t; continue; }
    const close = m[1] === "/", tag = m[2].toLowerCase(), attrs = m[3] || "";
    if (tag === "a") {
      if (!close) {
        const h = /href\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(attrs);
        const href = h ? decode(h[2] ?? h[3] ?? h[4] ?? "") : "";
        flush(); link = { href, text: "" };
      } else if (link) {
        const t = link.text.replace(/\s+/g, " ").trim();
        try {
          if (t && link.href && !/^(javascript|mailto|tel):/i.test(link.href) && !link.href.startsWith("#")) {
            const u = new URL(link.href, base);
            if (u.protocol.startsWith("http")) out.push("L\t" + t.slice(0, 120) + "\t" + u.toString());
          } else if (t) text += " " + t + " ";
        } catch { if (t) text += " " + t + " "; }
        link = null;
      }
      continue;
    }
    if (/^h[1-4]$/.test(tag)) { if (!close) { flush(); head = 1; } else { const t = text.replace(/\s+/g, " ").trim(); if (t) out.push("H\t" + t); text = ""; head = 0; } continue; }
    if (tag === "img" && !close) { const a = /alt\s*=\s*("([^"]*)"|'([^']*)')/i.exec(attrs); const alt = a ? clean(a[2] ?? a[3] ?? "") : ""; if (alt.length > 2 && !link) text += " [" + alt + "] "; continue; }
    if (["p", "div", "br", "li", "tr", "section", "article", "blockquote", "ul", "ol", "table", "dd", "dt", "hr", "header", "main", "aside"].includes(tag)) { if (link) link.text += " "; else if (!head) { if (tag === "li" && !close) { flush(); text = "• "; } else flush(); } }
  }
  flush();
  // שורות כפולות רצופות (תפריטים שחוזרים) - פעם אחת
  return out.filter((l, i) => i === 0 || l !== out[i - 1]);
}

// הגיזרה (hagizra.news) היא אתר שנבנה כולו בסקריפט, ולכן הדף עצמו ריק. התוכן שלה הוא ערוץ
// מבזקים, ונלקח ישירות מה-API הציבורי שלה (אותו API שהאתר עצמו קורא). "עוד" = הודעות ישנות יותר.
async function hagizra(url: URL): Promise<string[]> {
  const before = url.searchParams.get("before") || "0";
  const r = await fetch("https://hagizra.news/api/v3/messages?offset=" + encodeURIComponent(before) + "&limit=25&direction=older", { headers: { "User-Agent": "Mozilla/5.0 OgenLite/1.0" }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!r.ok) throw new Error("hagizra " + r.status);
  const j = (await r.json()) as { messages?: { id: number; text?: string; timestamp?: string; deleted?: boolean; is_ads?: boolean; file?: { url?: string; filetype?: string } }[] };
  const out = ["T\tהגיזרה - מבזקים"];
  let last = 0;
  for (const m of j.messages || []) {
    last = m.id;
    if (m.deleted || m.is_ads) continue;
    let t = m.text || "";
    const media: string[] = [];
    t = t.replace(/\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/g, (_x, label: string, u: string) => {
      const clean = u.split("#")[0];
      if (/video|\.mp4|\.m3u8|\.webm/i.test(label + clean)) media.push("L\tצפייה בווידאו\t" + clean);
      else if (/\.(jpe?g|png|webp|gif)$/i.test(clean)) { /* תמונה: מדלגים */ }
      else media.push("L\t" + (label.replace(/#/g, "").trim() || "קישור") + "\t" + clean);
      return "";
    });
    t = t.replace(/\*\*|__|~~|`/g, "").replace(/[\u200e\u200f]/g, "").replace(/[\u{1F000}-\u{1FFFF}\u{2190}-\u{2BFF}\u{FE00}-\u{FE0F}\u{200D}\u{20E3}]/gu, "");
    const time = m.timestamp ? new Date(m.timestamp).toLocaleTimeString("he-IL", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jerusalem" }) : "";
    const parts = t.split(/\n+/).map((x) => x.trim()).filter((x) => /[\p{L}\p{N}]/u.test(x));
    if (!parts.length && !media.length) continue;
    out.push("H\t" + time);
    for (const x of parts) out.push("P\t" + x);
    if (m.file?.url && /video/i.test(m.file.filetype || "")) media.push("L\tצפייה בווידאו\t" + m.file.url);
    out.push(...media);
  }
  if (last) out.push("L\tעוד מבזקים (ישנים יותר)\thttps://hagizra.news/?before=" + last);
  return out;
}

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const raw = q.get("u") || "";
  const page = Math.max(0, parseInt(q.get("p") || "0", 10) || 0);
  let url: URL;
  try { url = new URL(raw.includes("://") ? raw : "https://" + raw); } catch { return txt("E\tכתובת לא תקינה", 400); }
  if (url.protocol === "http:") url.protocol = "https:";
  if (!allowed(url.hostname)) return txt("E\tהאתר הזה לא ברשימה המאושרת", 403);

  if (url.hostname === "hagizra.news" || url.hostname === "www.hagizra.news") {
    try { return txt(["U\t" + url.toString()].concat(await hagizra(url), ["N\t1\t1"]).join("\n"), 200); }
    catch { return txt("E\tהגיזרה לא ענתה בזמן", 504); }
  }

  let html = "", final = url;
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), TIMEOUT_MS);
    // הפניות - ידנית, כדי לבדוק שכל קפיצה נשארת באתר מאושר
    let cur = url;
    for (let hop = 0; hop < 5; hop++) {
      const r = await fetch(cur, { redirect: "manual", signal: ctl.signal, headers: { "User-Agent": "Mozilla/5.0 (Linux; Android 10; Mobile) OgenLite/1.0", "Accept-Language": "he,en;q=0.5" } });
      if (r.status >= 300 && r.status < 400 && r.headers.get("location")) {
        cur = new URL(r.headers.get("location")!, cur);
        if (!allowed(cur.hostname)) { clearTimeout(t); return txt("E\tהאתר מפנה למקום שלא ברשימה המאושרת", 403); }
        continue;
      }
      const type = r.headers.get("content-type") || "";
      if (!/html|text\/plain|xml/i.test(type)) { clearTimeout(t); return txt("E\tהקובץ הזה הוא לא דף (" + type.split(";")[0] + ")", 415); }
      const buf = await r.arrayBuffer(); clearTimeout(t);
      const cs = /charset=([\w-]+)/i.exec(type)?.[1] || "utf-8";
      html = new TextDecoder(/1255|hebrew|8859-8/i.test(cs) ? "windows-1255" : "utf-8").decode(buf.slice(0, MAX_HTML));
      final = cur;
      if (!r.ok) return txt("E\tהאתר החזיר שגיאה " + r.status, 502);
      break;
    }
  } catch {
    return txt("E\tהאתר לא ענה בזמן", 504);
  }

  const lines = toLines(html, final);
  // חלוקה לעמודים קטנים, לפי אורך
  const pages: string[][] = [[]]; let n = 0;
  for (const l of lines) { if (n > PAGE_CHARS && !l.startsWith("T\t")) { pages.push([]); n = 0; } pages[pages.length - 1].push(l); n += l.length; }
  const p = Math.min(page, pages.length - 1);
  const head = ["U\t" + final.toString()];
  if (p > 0 && lines[0]?.startsWith("T\t")) head.push(lines[0]);
  return txt(head.concat(pages[p], ["N\t" + (p + 1) + "\t" + pages.length]).join("\n"), 200);
}

function txt(s: string, status: number) {
  return new NextResponse(s + "\n", { status, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=120" } });
}
