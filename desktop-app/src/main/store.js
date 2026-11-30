// שמירת הגדרות ורשימת הורדות בקובצי JSON בתיקיית המשתמש.
const fs = require("fs");
const path = require("path");

function createStore(file, defaults) {
  let data = structuredClone(defaults);
  try {
    const saved = JSON.parse(fs.readFileSync(file, "utf8"));
    data = Array.isArray(defaults) ? (Array.isArray(saved) ? saved : data) : { ...data, ...saved };
  } catch {
    // אין קובץ עדיין, או שהוא פגום - מתחילים מברירות המחדל
  }
  let timer = null;

  function flush() {
    clearTimeout(timer);
    timer = null;
    try {
      fs.mkdirSync(path.dirname(file), { recursive: true });
      // כתיבה לקובץ זמני והחלפה, כדי שכיבוי באמצע לא ישאיר קובץ שבור
      fs.writeFileSync(`${file}.tmp`, JSON.stringify(data, null, 2));
      fs.renameSync(`${file}.tmp`, file);
    } catch (e) {
      console.error("שמירה נכשלה:", e.message);
    }
  }

  return {
    get: () => data,
    set(next) {
      data = Array.isArray(data) ? next : { ...data, ...next };
      if (!timer) timer = setTimeout(flush, 400);
    },
    flush
  };
}

module.exports = { createStore };
