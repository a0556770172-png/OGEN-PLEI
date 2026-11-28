import Link from "next/link";
import { LogIn, Terminal } from "lucide-react";
import { getCachedUser } from "@/lib/auth-cache";
import CliConnectPanel from "@/components/CliConnectPanel";
import CopyBlock from "@/components/CopyBlock";

export const metadata = { title: "העלאה מהמחשב — עוגן פליי" };
export const dynamic = "force-dynamic";

const CLAUDE_PROMPT = `תתקין את כלי ההעלאה של עוגן פליי: הורד את https://ogenplay.com/cli/ogenplay.mjs, הרץ אותו עם node והפקודה install, ואז עם הפקודה login --no-wait. תראה לי את הקישור והקוד כדי שאאשר.`;

export default async function CliPage() {
  const user = await getCachedUser();

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-4">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-black">
          <Terminal className="h-6 w-6 text-primary-light" /> העלאה מהמחשב
        </h1>
        <p className="mt-1 text-sm text-gray-400">
          מחברים את המחשב לחשבון פעם אחת, ואז אפשר לבקש מ-Claude Code (או מעוזר דומה): &quot;תעלה את האפליקציה לעוגן פליי&quot;.
        </p>
      </div>

      {user ? (
        <CliConnectPanel />
      ) : (
        <section className="card flex flex-col items-center gap-3 p-6 text-center">
          <p className="text-sm text-gray-400">כדי לאשר חיבור של מחשב צריך להתחבר לאתר (גם עם Google).</p>
          <Link href="/login?redirect=/cli" className="btn-primary">
            <LogIn className="h-4 w-4" /> התחברות
          </Link>
        </section>
      )}

      <section className="card flex flex-col gap-3 p-6">
        <h2 className="text-lg font-bold text-white">התקנה דרך Claude Code</h2>
        <p className="text-sm text-gray-400">העתיקו את ההודעה הזו ושלחו ל-Claude:</p>
        <CopyBlock text={CLAUDE_PROMPT} />
        <p className="text-xs text-gray-500">
          נדרש Node.js בגרסה 18 ומעלה. אם הוא לא מותקן, אפשר לבקש מ-Claude להתקין אותו.
        </p>
      </section>

      <section className="card flex flex-col gap-3 p-6">
        <h2 className="text-lg font-bold text-white">התקנה ידנית</h2>
        <p className="text-sm text-gray-400">
          <a href="/cli/ogenplay.mjs" download className="font-bold text-primary-light hover:underline">
            הורידו את הקובץ ogenplay.mjs
          </a>{" "}
          והריצו בתיקייה שבה הוא נמצא:
        </p>
        <CopyBlock ltr text="node ogenplay.mjs install" />
        <CopyBlock ltr text="node ogenplay.mjs login" />
        <CopyBlock ltr text={'node ogenplay.mjs upload app-release.apk --name "My App" --version 1.0.0 --min-android 7'} />
        <p className="text-xs text-gray-500">
          כל האפשרויות: <code dir="ltr">node ogenplay.mjs help</code>. כל העלאה עוברת בדיקה של צוות האתר, בדיוק כמו
          העלאה מהאתר, וכפופה ל<Link href="/site-rules" className="text-primary-light hover:underline">חוקי האתר</Link>.
        </p>
      </section>
    </div>
  );
}
