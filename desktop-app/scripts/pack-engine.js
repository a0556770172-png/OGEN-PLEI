// מכין את תיקיית המנוע (engine/) לבנייה המלאה של התוכנה, כך שמנוע האנדרואיד יהיה ארוז בתוך קובץ ההתקנה.
//
//   node scripts/pack-engine.js [תיקיית WSA]   מעתיק את תיקיית ה-WSA (ברירת מחדל: C:\WSA) אל engine/
//   node scripts/pack-engine.js --check        רק בודק שהתיקייה engine/ תקינה
const fs = require("fs");
const path = require("path");

const target = path.join(__dirname, "..", "engine");
const needed = ["AppxManifest.xml", "WsaClient/WsaClient.exe", "WsaService", "Tools"];
// חשוב: userdata.vhdx נארז כמו שהוא, ולכן המקור חייב להיות מנוע נקי שמעולם לא הופעל.
// מנוע שרץ במחשב שלכם מכיל את האפליקציות והנתונים שלכם.

function verify(dir) {
  const missing = needed.filter((f) => !fs.existsSync(path.join(dir, f)));
  if (missing.length) {
    console.error(`בתיקייה ${dir} חסר: ${missing.join(", ")}`);
    process.exit(1);
  }
}

const args = process.argv.slice(2);
if (args.includes("--check")) {
  verify(target);
  console.log("תיקיית המנוע תקינה.");
  process.exit(0);
}

const source = path.resolve(args[0] || "C:\WSA");
verify(source);
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(source, target, { recursive: true });
verify(target);
console.log(`המנוע הועתק אל ${target}. עכשיו: npm run dist:full`);
