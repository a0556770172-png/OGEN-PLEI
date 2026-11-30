// רץ בכל דף של האתר לפני הקוד שלו, ומחבר יכולות דפדפן שחסרות בתוך אפליקציה.
(function () {
  if (window.top !== window || !window.OgenNative) return;
  function send(message) { window.OgenNative.postMessage(JSON.stringify(message)); }

  // שיתוף - חלון השיתוף של המכשיר
  navigator.share = function (data) {
    data = data || {};
    var parts = [data.text, data.url].filter(Boolean);
    if (data.text && data.url && data.text.indexOf(data.url) >= 0) parts = [data.text];
    send({ type: "share", text: parts.join("\n") || data.title || "" });
    return Promise.resolve();
  };

  // העתקה
  var write = function (text) {
    send({ type: "copy", text: String(text) });
    return Promise.resolve();
  };
  if (navigator.clipboard) navigator.clipboard.writeText = write;
  else Object.defineProperty(navigator, "clipboard", { value: { writeText: write } });

  // איזו אפליקציה בחנות יורדת עכשיו - כדי להציע לה עדכונים בהמשך
  var nativeFetch = window.fetch;
  window.fetch = function (input, init) {
    var result = nativeFetch.apply(this, arguments);
    var match = typeof input === "string" && input.match(/^\/api\/download\/([0-9a-fA-F-]{36})$/);
    if (!match) return result;
    return result.then(function (response) {
      if (!response.ok) return response;
      return response.clone().json().then(function (json) {
        if (json && json.url) send({ type: "appDownload", appId: match[1], url: json.url });
        return response;
      }, function () { return response; });
    });
  };

  // משיכה לרענון רק כשגם החלוניות הפנימיות נמצאות בראש
  document.addEventListener("touchstart", function (event) {
    var scrolled = false;
    for (var el = event.target; el && el !== document.body && el !== document.documentElement; el = el.parentElement) {
      if (el.nodeType !== 1) continue;
      var style = getComputedStyle(el);
      // חלון קופץ או אזור שנגלל בעצמו
      if (style.position === "fixed" && el.offsetHeight >= window.innerHeight * 0.8) { scrolled = true; break; }
      if (el.scrollHeight > el.clientHeight + 1 && /(auto|scroll)/.test(style.overflowY)) { scrolled = true; break; }
    }
    send({ type: "scroll", scrolled: scrolled });
  }, { passive: true, capture: true });

  // מצב בהיר/כהה
  function theme() { send({ type: "theme", light: document.documentElement.classList.contains("light") }); }
  function watch() {
    theme();
    new MutationObserver(theme).observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch);
  else watch();
})();
