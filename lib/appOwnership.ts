import { createAdminSupabase } from "./supabase/admin";
import { addPoints } from "./points";
import { likeRecipient, splitEqually } from "./partners";

// "ציבורי ופרטי": העברת אפליקציה בין ציבורית (הצעה למאגר - נעולה לעריכה) לפרטית (בבעלות
// מפתח שיכול לערוך ולהעלות גרסאות), ו/או העברת הבעלות למשתמש אחר, ו/או הפיכתה לשיתופית
// (שני שותפים) או חזרה לרגילה (בעלים יחיד).
//
// מוניטין רטרואקטיבי: כל המוניטין שהאפליקציה הניבה עובר יחד איתה מהבעלים הקודם לחדש -
// הבונוס על ההעלאה/ההצעה, +2 על כל הורדה ו-+1 על כל לייק. כך הבעלים הקודם לא נשאר עם
// מוניטין על אפליקציה שכבר לא שלו, והחדש מקבל בדיוק את מה שהיא הרוויחה.
//
// איך זה נשאר מדויק גם אחרי כמה העברות הלוך ושוב: כל מה שנרשם ב-points_log עם app_id
// (העלאה, הורדות, והעברות קודמות) מסוכם לכל משתמש; לייקים לא נרשמים ביומן אלא נזקפים לפי
// app_likes.credited_to (ולייק ישן בלי הערך - לבעלים הנוכחי), ולכן הם מועברים לפי הזקיפה
// הנוכחית ונרשמים בנפרד (LIKES_REASON) כדי לא להיספר פעמיים. בונוס של הצעה ציבורית נרשם בעבר
// בלי app_id - בהעברה הראשונה הוא "משוחזר" ליומן (BASE_REASON) בלי לשנות את המוניטין,
// כדי שגם הוא יעבור.
//
// אפליקציה שיתופית (שני שותפים, ראו lib/partners.ts): המוניטין הכולל של האפליקציה מתחלק שווה
// בשווה בין השותפים. בכל העברה (רגילה->שיתופית, שיתופית->רגילה, החלפת בעלים/שותף) סוכם כל
// המוניטין שהצטבר אצל בעלי האפליקציה הקודמים, ומחולק מחדש לפי ההרכב החדש - כך שהחלוקה תמיד
// "שווה בשווה" ואף נקודה לא נוצרת ולא נעלמת. הלייקים נזקפים כל אחד לאחד השותפים (likeRecipient).

const BASE_REASON = "app_base_backfill";
const LIKES_REASON = "app_transfer_likes";
const SUGGESTION_POINTS = 5; // כמו ב-app/api/suggestions/[id]/route.ts

export type AppSource = "public_suggestion" | "developer_upload";

type User = { id: string; username: string };

export type OwnershipPreview = {
  appId: string;
  appName: string;
  fromSource: AppSource;
  toSource: AppSource;
  // ההרכב לפני ואחרי: הבעלים תמיד ראשון, השותף (באפליקציה שיתופית) שני.
  fromHolders: User[];
  toHolders: User[];
  // האם הבעלים/השותף/סוג האפליקציה השתנה (בלי זה אין מה לבצע).
  holdersChange: boolean;
  // שינוי המוניטין לכל משתמש מושפע: delta חיובי = מקבל, שלילי = מאבד. logged = העלאה והורדות, likes = לייקים.
  changes: { id: string; username: string; delta: number; logged: number; likes: number }[];
};

type Admin = ReturnType<typeof createAdminSupabase>;

async function ensureBaseBackfilled(admin: Admin, app: { id: string; source: string }) {
  if (app.source !== "public_suggestion") return; // בהעלאה פרטית הבונוס כבר נרשם עם app_id
  const { count } = await admin
    .from("points_log")
    .select("id", { count: "exact", head: true })
    .eq("app_id", app.id)
    .eq("reason", BASE_REASON);
  if ((count ?? 0) > 0) return;
  const { data: suggestion } = await admin
    .from("app_suggestions")
    .select("suggested_by, points_awarded")
    .eq("created_app_id", app.id)
    .maybeSingle();
  if (!suggestion?.points_awarded || !suggestion.suggested_by) return;
  // רישום בלבד - המציע כבר קיבל את הנקודות האלה בזמן אישור ההצעה.
  await admin.from("points_log").insert({ profile_id: suggestion.suggested_by, delta: SUGGESTION_POINTS, reason: BASE_REASON, app_id: app.id });
}

async function loggedPointsFor(admin: Admin, appId: string, profileId: string): Promise<number> {
  const { data } = await admin
    .from("points_log")
    .select("delta, reason")
    .eq("app_id", appId)
    .eq("profile_id", profileId)
    .limit(10000);
  return (data ?? []).filter((r) => r.reason !== LIKES_REASON).reduce((sum, r) => sum + (r.delta ?? 0), 0);
}

type LikeRow = { user_id: string; credited_to: string | null };

// כל הלייקים של האפליקציה, ולמי כל אחד נזקף כרגע. לייק ישן (בלי credited_to) נזקף לבעלים
// הנוכחי, חוץ מלייק שהבעלים עצמו נתן (הוא מעולם לא זיכה אותו).
async function likesOf(admin: Admin, appId: string, developerId: string): Promise<(LikeRow & { owner: string | null })[]> {
  const { data, error } = await admin.from("app_likes").select("user_id, credited_to").eq("app_id", appId).limit(20000);
  let rows = (data ?? []) as LikeRow[];
  if (error) {
    // עמודת credited_to עוד לא קיימת (מיגרציה 0084 לא רצה) - נופלים לשליפה בלי העמודה.
    const fallback = await admin.from("app_likes").select("user_id").eq("app_id", appId).limit(20000);
    rows = ((fallback.data ?? []) as { user_id: string }[]).map((r) => ({ user_id: r.user_id, credited_to: null }));
  }
  return rows.map((r) => ({ ...r, owner: r.credited_to ?? (r.user_id !== developerId ? developerId : null) }));
}

export async function findUserByUsername(username: string) {
  const admin = createAdminSupabase();
  const clean = username.trim();
  if (!clean) return null;
  const escaped = clean.replace(/[\\%_]/g, (c) => `\\${c}`);
  const { data } = await admin.from("profiles").select("id, username, role").ilike("username", escaped).limit(1).maybeSingle();
  return data;
}

// מצב היעד של ההעברה:
//   toSource - ציבורית (הצעה למאגר, נעולה לעריכה) או פרטית (בבעלות מפתח).
//   toUserId - הבעלים החדש (null = הבעלים נשאר).
//   toPartnerId - השותף החדש. null = אפליקציה רגילה בלי שותף (גם כדי "להוריד" שותף קיים).
//                 חייב להיות null באפליקציה ציבורית.
export type OwnershipTarget = { toSource: AppSource; toUserId: string | null; toPartnerId: string | null };

async function loadApp(admin: Admin, appId: string) {
  const { data: app, error } = await admin
    .from("apps")
    .select("id, name, source, price_cents, developer_id, partner_id, developer:profiles!apps_developer_id_fkey(id, username), partner:profiles!apps_partner_id_fkey(id, username)")
    .eq("id", appId)
    .single();
  if (error || !app) return null;
  return app as any;
}

async function checkPrivateHolder(admin: Admin, user: User): Promise<string | null> {
  // אפליקציה פרטית מנוהלת בדשבורד המפתח - הבעלים (והשותף) חייבים להיות מפתחים (או מנהל).
  const { data: p } = await admin.from("profiles").select("role").eq("id", user.id).single();
  if (p?.role !== "developer" && p?.role !== "admin") {
    return `${user.username} הוא משתמש רגיל ולא מפתח - אפליקציה פרטית חייבת להיות בבעלות מפתח (הוא יכול להירשם כמפתח מהפרופיל)`;
  }
  return null;
}

type Plan = {
  preview: OwnershipPreview;
  likeUpdates: { credited_to: string | null; userIds: string[] }[];
  newOwnerId: string;
  newPartnerId: string | null;
};

async function planOwnership(appId: string, target: OwnershipTarget): Promise<Plan | { error: string }> {
  const admin = createAdminSupabase();
  const app = await loadApp(admin, appId);
  if (!app) return { error: "האפליקציה לא נמצאה" };
  // הבעלים של אפליקציה בתשלום חתם על ההסכם ומקבל את הכסף - אין העברה ואין שותפים.
  if (app.price_cents != null) return { error: "אפליקציה בתשלום אי אפשר להעביר לבעלים אחר, לשתף או להפוך לציבורית" };

  const fromSource: AppSource = app.source === "public_suggestion" ? "public_suggestion" : "developer_upload";
  const fromOwner: User = { id: app.developer_id, username: app.developer?.username ?? "—" };
  const fromPartner: User | null = app.partner_id ? { id: app.partner_id, username: app.partner?.username ?? "—" } : null;
  const fromHolders = fromPartner ? [fromOwner, fromPartner] : [fromOwner];

  // הבעלים החדש (או הקיים)
  let toOwner = fromOwner;
  if (target.toUserId && target.toUserId !== fromOwner.id) {
    const { data: p } = await admin.from("profiles").select("id, username").eq("id", target.toUserId).single();
    if (!p) return { error: "המשתמש החדש לא נמצא" };
    toOwner = { id: p.id, username: p.username };
  }
  // השותף החדש
  let toPartner: User | null = null;
  if (target.toSource === "developer_upload" && target.toPartnerId) {
    if (target.toPartnerId === toOwner.id) return { error: "הבעלים והשותף לא יכולים להיות אותו משתמש" };
    if (fromPartner && fromPartner.id === target.toPartnerId) toPartner = fromPartner;
    else {
      const { data: p } = await admin.from("profiles").select("id, username, banned").eq("id", target.toPartnerId).single();
      if (!p) return { error: "השותף החדש לא נמצא" };
      if (p.banned) return { error: `${p.username} חסום ולא יכול להיות שותף` };
      toPartner = { id: p.id, username: p.username };
    }
  }
  const toHolders = toPartner ? [toOwner, toPartner] : [toOwner];

  if (target.toSource === "developer_upload") {
    for (const u of toHolders) {
      const err = await checkPrivateHolder(admin, u);
      if (err) return { error: err };
    }
  }

  const sameSet = fromHolders.length === toHolders.length && fromHolders.every((u) => toHolders.some((t) => t.id === u.id));
  const sameOrder = sameSet && fromHolders.every((u, i) => toHolders[i].id === u.id);
  if (sameOrder && target.toSource === fromSource) return { error: "אין שינוי - האפליקציה כבר במצב הזה ובבעלות הזו" };

  const everyone = [...fromHolders, ...toHolders];
  const changes = new Map<string, { id: string; username: string; logged: number; likes: number }>();
  const touch = (u: User) => {
    if (!changes.has(u.id)) changes.set(u.id, { id: u.id, username: u.username, logged: 0, likes: 0 });
    return changes.get(u.id)!;
  };
  const likeUpdates: Plan["likeUpdates"] = [];

  // המוניטין זז רק כשקבוצת הבעלים משתנה (החלפת סדר בין בעלים לשותף, או שינוי ציבורי/פרטי
  // בלבד, לא משנים מי מקבל מה).
  if (!sameSet) {
    // מוניטין מהיומן (העלאה + הורדות + העברות קודמות), מסוכם על כל הבעלים הקודמים.
    let total = 0;
    const loggedByOld = new Map<string, number>();
    for (const u of fromHolders) {
      const v = await loggedPointsFor(admin, app.id, u.id);
      loggedByOld.set(u.id, v);
      total += v;
    }
    // בונוס הצעה ציבורית שעוד לא שוחזר ליומן - נספר כאן בתצוגה המקדימה (ישוחזר בביצוע).
    if (fromSource === "public_suggestion") {
      const { count } = await admin.from("points_log").select("id", { count: "exact", head: true }).eq("app_id", app.id).eq("reason", BASE_REASON);
      if ((count ?? 0) === 0) {
        const { data: s } = await admin.from("app_suggestions").select("suggested_by, points_awarded").eq("created_app_id", app.id).maybeSingle();
        if (s?.points_awarded && fromHolders.some((u) => u.id === s.suggested_by)) {
          total += SUGGESTION_POINTS;
          loggedByOld.set(s.suggested_by, (loggedByOld.get(s.suggested_by) ?? 0) + SUGGESTION_POINTS);
        }
      }
    }
    total = Math.max(0, total);
    const shares = splitEqually(total, toHolders.map((u) => u.id));
    const targetLogged = new Map(shares.map((s) => [s.profileId, s.amount]));
    for (const u of everyone) {
      const before = loggedByOld.get(u.id) ?? 0;
      const after = targetLogged.get(u.id) ?? 0;
      if (after !== before) touch(u).logged = after - before;
    }

    // לייקים: כל לייק נזקף מחדש לפי ההרכב החדש (נקודה אחת, לאחד השותפים).
    const likes = await likesOf(admin, app.id, app.developer_id);
    const newIds = toHolders.map((u) => u.id);
    const bucket = new Map<string | null, string[]>();
    const likeDelta = new Map<string, number>();
    for (const l of likes) {
      const recipient = likeRecipient(newIds, l.user_id);
      if (recipient !== l.owner) {
        if (l.owner) likeDelta.set(l.owner, (likeDelta.get(l.owner) ?? 0) - 1);
        if (recipient) likeDelta.set(recipient, (likeDelta.get(recipient) ?? 0) + 1);
      }
      // כותבים credited_to מחדש לכל לייק שההרכב החדש משנה את הנזקף שלו (או שעוד לא נרשם).
      if (recipient !== l.owner || l.credited_to !== recipient) {
        const arr = bucket.get(recipient) ?? [];
        arr.push(l.user_id);
        bucket.set(recipient, arr);
      }
    }
    for (const [uid, d] of likeDelta) {
      if (d === 0) continue;
      const u = everyone.find((x) => x.id === uid);
      if (u) touch(u).likes = d;
    }
    for (const [credited_to, userIds] of bucket) likeUpdates.push({ credited_to, userIds });
  }

  const changeList = [...changes.values()]
    .map((c) => ({ ...c, delta: c.logged + c.likes }))
    .filter((c) => c.logged !== 0 || c.likes !== 0);

  return {
    preview: {
      appId: app.id,
      appName: app.name,
      fromSource,
      toSource: target.toSource,
      fromHolders,
      toHolders,
      holdersChange: !sameOrder,
      changes: changeList
    },
    likeUpdates,
    newOwnerId: toOwner.id,
    newPartnerId: toPartner?.id ?? null
  };
}

// מחשב מה יקרה בהעברה - בלי לשנות כלום (לתצוגה מקדימה לפני אישור).
export async function previewOwnership(appId: string, target: OwnershipTarget): Promise<OwnershipPreview | { error: string }> {
  const plan = await planOwnership(appId, target);
  if ("error" in plan) return plan;
  return plan.preview;
}

// מבצע את ההעברה בפועל. מחזיר את התצוגה המקדימה שבוצעה.
export async function transferOwnership(appId: string, target: OwnershipTarget) {
  const admin = createAdminSupabase();
  const { data: app } = await admin.from("apps").select("id, source").eq("id", appId).single();
  if (!app) return { error: "האפליקציה לא נמצאה" } as const;
  await ensureBaseBackfilled(admin, app);

  const plan = await planOwnership(appId, target);
  if ("error" in plan) return plan;
  const { preview } = plan;

  const { error } = await admin
    .from("apps")
    .update({ source: preview.toSource, developer_id: plan.newOwnerId, partner_id: plan.newPartnerId })
    .eq("id", appId);
  if (error) return { error: "שגיאה בעדכון האפליקציה" } as const;

  // מעדכנים למי נזקף כל לייק (כדי שביטול לייק עתידי יוריד מהאדם הנכון).
  for (const u of plan.likeUpdates) {
    for (let i = 0; i < u.userIds.length; i += 200) {
      await admin
        .from("app_likes")
        .update({ credited_to: u.credited_to })
        .eq("app_id", appId)
        .in("user_id", u.userIds.slice(i, i + 200));
    }
  }

  const rows: { profile_id: string; delta: number; reason: string; app_id: string }[] = [];
  for (const c of preview.changes) {
    if (c.logged) rows.push({ profile_id: c.id, delta: c.logged, reason: c.logged > 0 ? "app_transfer_in" : "app_transfer_out", app_id: appId });
    if (c.likes) rows.push({ profile_id: c.id, delta: c.likes, reason: LIKES_REASON, app_id: appId });
  }
  if (rows.length) await admin.from("points_log").insert(rows);
  for (const c of preview.changes) {
    if (c.delta) await addPoints(c.id, c.delta);
  }

  return preview;
}
