// העתקה ללוח, עם גיבוי לדפדפנים ישנים ול-WebView בלי הרשאת לוח.
export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const t = document.createElement("textarea");
    t.value = text;
    t.style.position = "fixed";
    t.style.opacity = "0";
    document.body.appendChild(t);
    t.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch {
      // אין גישה ללוח
    }
    t.remove();
    return ok;
  }
}
