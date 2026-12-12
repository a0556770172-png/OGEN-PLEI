import { spawn } from "node:child_process";
import { mkdir, stat, readdir, unlink, rename } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";

// אפליקציית הווידאו של טלפון Uniwa V2000: סרטון מאתר מאושר (למשל מבזק של הגיזרה) מומר כאן
// לקובץ שהטלפון מסוגל לנגן - MP4 בגודל המסך (עד 320 בצד הארוך), H.264 בסיסי ו-AAC - ונשלח ב-HTTP רגיל.
// כל סרטון מומר פעם אחת ונשמר במטמון לזמן קצר. רק אתרים מהרשימה, ורק עד 10 דקות סרטון.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SITES = ["hagizra.news", "mitmachim.top", "ogenplay.com"];
const DIR = "/tmp/ogen-lite-video";
const KEEP_MS = 6 * 3600_000;
const MAX_SECONDS = 600;
const running = new Map<string, Promise<boolean>>();

const allowed = (h: string) => SITES.some((d) => h === d || h.endsWith("." + d));

function convert(src: string, out: string): Promise<boolean> {
  return new Promise((resolve) => {
    const tmp = out + ".part.mp4";
    const p = spawn("nice", ["-n", "10", "ffmpeg", "-y", "-loglevel", "error", "-protocol_whitelist", "https,http,tls,tcp", "-t", String(MAX_SECONDS), "-i", src,
      "-vf", "scale=320:320:force_original_aspect_ratio=decrease,scale=trunc(iw/2)*2:trunc(ih/2)*2,fps=15", "-c:v", "libx264", "-profile:v", "baseline", "-level", "3.0", "-preset", "veryfast", "-b:v", "180k", "-maxrate", "220k", "-bufsize", "400k", "-pix_fmt", "yuv420p",
      "-c:a", "aac", "-ac", "1", "-ar", "22050", "-b:a", "40k", "-movflags", "+faststart", tmp], { stdio: "ignore" });
    const kill = setTimeout(() => p.kill("SIGKILL"), 240_000);
    p.on("close", async (code) => { clearTimeout(kill); if (code === 0) { await rename(tmp, out).catch(() => {}); resolve(true); } else { await unlink(tmp).catch(() => {}); resolve(false); } });
    p.on("error", () => { clearTimeout(kill); resolve(false); });
  });
}

async function cleanup() {
  try { const now = Date.now(); for (const f of await readdir(DIR)) { const s = await stat(DIR + "/" + f); if (now - s.mtimeMs > KEEP_MS) await unlink(DIR + "/" + f).catch(() => {}); } } catch {}
}

export async function GET(req: Request) {
  const raw = new URL(req.url).searchParams.get("u") || "";
  let u: URL;
  try { u = new URL(raw); } catch { return new Response("E\tכתובת לא תקינה\n", { status: 400 }); }
  if (!/^https?:$/.test(u.protocol) || !allowed(u.hostname)) return new Response("E\tהסרטון לא מאתר מאושר\n", { status: 403 });
  await mkdir(DIR, { recursive: true });
  const out = DIR + "/" + createHash("sha1").update(u.toString()).digest("hex") + ".mp4";
  let ok = await stat(out).then(() => true, () => false);
  if (!ok) {
    let job = running.get(out);
    if (!job) { if (running.size >= 2) return new Response("E\tהשרת עסוק, נסו שוב בעוד דקה\n", { status: 503 }); job = convert(u.toString(), out); running.set(out, job); job.finally(() => running.delete(out)); cleanup(); }
    ok = await job;
  }
  if (!ok) return new Response("E\tלא הצלחנו להמיר את הסרטון\n", { status: 502 });
  const size = (await stat(out)).size;
  return new Response(Readable.toWeb(createReadStream(out)) as ReadableStream, { headers: { "Content-Type": "video/mp4", "Content-Length": String(size), "Cache-Control": "public, max-age=3600" } });
}
