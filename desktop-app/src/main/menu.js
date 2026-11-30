// תפריט לחצן ימני בעברית, וקיצורי מקלדת.
const { Menu, clipboard, shell } = require("electron");
const urls = require("./urls");

function showContextMenu(view, params, actions) {
  const wc = view.webContents;
  const items = [];
  const add = (label, click, extra) => items.push({ label, click, ...extra });
  const separator = () => items.length && items.at(-1).type !== "separator" && items.push({ type: "separator" });

  if (params.misspelledWord) {
    for (const word of params.dictionarySuggestions.slice(0, 5)) add(word, () => wc.replaceMisspelling(word));
    add("הוסף למילון", () => wc.session.addWordToSpellCheckerDictionary(params.misspelledWord));
    separator();
  }
  if (params.linkURL) {
    if (urls.isSite(params.linkURL)) {
      add("פתח בלשונית חדשה", () => actions.newTab(params.linkURL, { background: true }));
    }
    add("פתח בדפדפן", () => /^https?:/i.test(params.linkURL) && shell.openExternal(params.linkURL));
    add("העתק קישור", () => clipboard.writeText(params.linkURL));
    separator();
  }
  if (params.mediaType === "image") {
    add("העתק תמונה", () => wc.copyImageAt(params.x, params.y));
    add("שמור תמונה", () => wc.downloadURL(params.srcURL));
    separator();
  }
  if (params.isEditable) {
    add("בטל", () => wc.undo(), { enabled: params.editFlags.canUndo });
    add("בצע שוב", () => wc.redo(), { enabled: params.editFlags.canRedo });
    separator();
    add("גזור", () => wc.cut(), { enabled: params.editFlags.canCut });
    add("העתק", () => wc.copy(), { enabled: params.editFlags.canCopy });
    add("הדבק", () => wc.paste(), { enabled: params.editFlags.canPaste });
    add("בחר הכל", () => wc.selectAll());
  } else if (params.selectionText) {
    add("העתק", () => wc.copy());
  }
  if (!items.length) {
    add("חזרה", () => wc.navigationHistory.goBack(), { enabled: wc.navigationHistory.canGoBack() });
    add("קדימה", () => wc.navigationHistory.goForward(), { enabled: wc.navigationHistory.canGoForward() });
    add("רענון", () => wc.reload());
    separator();
    add("העתק את כתובת הדף", () => clipboard.writeText(wc.getURL()));
    add("פתח בדפדפן", () => urls.isSite(wc.getURL()) && shell.openExternal(wc.getURL()));
  }
  if (items.at(-1)?.type === "separator") items.pop();
  Menu.buildFromTemplate(items).popup();
}

/** מזהה קיצור לפי המקש הפיזי (code), כדי שיעבוד גם כשהמקלדת בעברית. */
function shortcut(input) {
  if (input.type !== "keyDown") return null;
  const { code, control, alt, shift } = input;
  if (control && !alt) {
    if (code === "KeyT") return ["new-tab"];
    if (code === "KeyW" || code === "F4") return ["close-tab"];
    if (code === "Tab") return ["cycle-tab", shift ? -1 : 1];
    if (/^Digit[1-9]$/.test(code)) return ["select-index", Number(code.slice(5)) - 1];
    if (code === "KeyR") return [shift ? "hard-reload" : "reload"];
    if (code === "KeyK" || code === "KeyL") return ["palette"];
    if (code === "KeyF") return ["find"];
    if (code === "KeyJ") return ["panel", "downloads"];
    if (code === "Comma") return ["panel", "settings"];
    if (code === "Equal" || code === "NumpadAdd") return ["zoom", 1];
    if (code === "Minus" || code === "NumpadSubtract") return ["zoom", -1];
    if (code === "Digit0" || code === "Numpad0") return ["zoom", 0];
  }
  if (alt && !control) {
    // באתר מימין לשמאל החץ ימינה הוא "אחורה", אבל נשארים עם המוסכמה של ווינדוס
    if (code === "ArrowLeft") return ["back"];
    if (code === "ArrowRight") return ["forward"];
    if (code === "Home") return ["home"];
  }
  if (code === "F5") return [control ? "hard-reload" : "reload"];
  if (code === "F11") return ["fullscreen"];
  if (code === "Escape") return ["escape"];
  return null;
}

module.exports = { showContextMenu, shortcut };
