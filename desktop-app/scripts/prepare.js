// קורא את מפתח הזיהוי בזמן הבנייה ויוצר ממנו קובץ שלא נכנס לגיט. המפתח לעולם לא מודפס.
//
// מקורות, לפי הסדר:
//   1. משתנה הסביבה OGEN_CLIENT_SECRET (הבנייה בגיטהאב)
//   2. הקובץ שמוגדר ב-OGEN_KEYSTORE_PROPERTIES
//   3. קודים/ogen-app-signing/keystore.properties בתיקיות שמעל
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

function findProperties() {
  if (process.env.OGEN_KEYSTORE_PROPERTIES) return process.env.OGEN_KEYSTORE_PROPERTIES;
  let dir = path.resolve(__dirname, "..");
  while (true) {
    const candidate = path.join(dir, "קודים", "ogen-app-signing", "keystore.properties");
    if (fs.existsSync(candidate)) return candidate;
    const parent = path.dirname(dir);
    if (parent === dir) return null;
    dir = parent;
  }
}

function readSecret() {
  const fromEnv = (process.env.OGEN_CLIENT_SECRET || "").trim();
  if (fromEnv) return fromEnv;
  const file = findProperties();
  if (!file) return "";
  const match = fs.readFileSync(file, "utf8").match(/^\s*clientSecret\s*=\s*(.+?)\s*$/m);
  return match ? match[1] : "";
}

const secret = readSecret();
if (!secret) {
  console.error("לא נמצא clientSecret. הגדירו OGEN_CLIENT_SECRET או OGEN_KEYSTORE_PROPERTIES.");
  process.exit(1);
}

// ערבול קל, כדי שהמפתח לא יופיע כטקסט גלוי בקובץ ההתקנה. זו אינה הצפנה.
const bytes = Buffer.from(secret, "utf8");
const mask = crypto.randomBytes(bytes.length);
const mixed = Buffer.from(bytes.map((b, i) => b ^ mask[i]));

const outDir = path.join(__dirname, "..", "src", "main", "generated");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(
  path.join(outDir, "secret.js"),
  `// נוצר אוטומטית בבנייה - לא להכניס לגיט
const a = Buffer.from("${mixed.toString("base64")}", "base64");
const b = Buffer.from("${mask.toString("base64")}", "base64");
module.exports = () => Buffer.from(a.map((v, i) => v ^ b[i])).toString("utf8");
`
);
console.log("מפתח הזיהוי נטען.");
