import { requireAdmin } from "@/lib/business/requireAdmin";
import { createAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const esc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

// ההסכם החתום כמו שנשמר, לצפייה ולהדפסה.
export async function GET(_request: Request, { params }: { params: { id: string } }) {
  const a = await requireAdmin();
  if ("res" in a) return a.res;
  const { data: g } = await createAdminSupabase().from("business_agreements").select("*").eq("id", params.id).maybeSingle();
  if (!g) return new Response("לא נמצא", { status: 404 });
  const signature = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(g.signature_png) ? g.signature_png : "";
  const html = `<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8"><title>הסכם חתום - ${esc(g.full_name)}</title>
<style>body{font:16px/1.7 Arial,sans-serif;max-width:720px;margin:40px auto;padding:0 20px;color:#111;background:#fff}pre{white-space:pre-wrap;font:inherit}img{border:1px solid #ccc;max-width:360px}</style>
<pre>${esc(g.agreement_text)}</pre><hr>
<p>שם: <b>${esc(g.full_name)}</b> (משתמש: ${esc(g.username)})<br>טלפון: <span dir="ltr">${esc(g.phone)}</span><br>נחתם: ${esc(new Date(g.signed_at).toLocaleString("he-IL", { timeZone: "Asia/Jerusalem" }))}<br>סעיפים שאושרו: ${esc((g.accepted_clauses ?? []).length)}<br>כתובת IP: <span dir="ltr">${esc(g.ip)}</span></p>
<img src="${signature}" alt="חתימה"></html>`;
  return new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'", "Cache-Control": "no-store" } });
}
