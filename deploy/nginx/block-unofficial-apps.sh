#!/usr/bin/env bash
# חסימת אפליקציה לא רשמית ב-nginx (כולל דפים שמורים ו-/api). רץ בשרת עם sudo.
# ביטול: למחוק את שורת ה-include מקובץ האתר ולבצע reload.
set -euo pipefail
SITE=/etc/nginx/sites-enabled/ogen-play
MAP=/etc/nginx/conf.d/06-ogen-blocked-apps.conf
SNIP=/etc/nginx/snippets/ogen-blocked-apps.conf
BACKUP=/root/ogen-site-before-app-block-$(date +%Y%m%d-%H%M%S)

[ "$(grep -c 'include snippets/ogen-waf.conf;' "$SITE")" -ge 1 ] || { echo "anchor not found"; exit 1; }
cp -L "$SITE" "$BACKUP"

cat > "$MAP" <<'EOF'
# אפליקציות לא רשמיות שנחסמות, לפי שם החבילה שהן שולחות
map $http_x_requested_with $ogen_blocked_app {
    default 0;
    "com.ayala.ogenplay" 1;
}
EOF

cat > "$SNIP" <<'EOF'
error_page 418 = @ogen_blocked_app;
if ($ogen_blocked_app) {
    return 418;
}
location @ogen_blocked_app {
    default_type "text/html; charset=utf-8";
    add_header Cache-Control "no-store" always;
    return 403 '<!doctype html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>אפליקציה לא רשמית</title></head><body style="margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:24px;box-sizing:border-box;text-align:center;background:#0a0b10;color:#f3f4f6;font-family:sans-serif"><h1>האפליקציה הזו אינה רשמית</h1><p>היא לא שייכת לעוגן פליי והפסיקה לעבוד.</p><p>להורדת האפליקציה הרשמית, הקלידו בדפדפן:</p><p dir="ltr" style="font-size:20px;font-weight:bold">ogenplay.com/app/ogenplay.apk</p></body></html>';
}
EOF

grep -q 'snippets/ogen-blocked-apps.conf' "$SITE" || \
  sed -i --follow-symlinks '0,/include snippets\/ogen-waf.conf;/s##&\n    include snippets/ogen-blocked-apps.conf;#' "$SITE"

if nginx -t; then
  systemctl reload nginx
  echo "APPLIED, backup: $BACKUP"
else
  cp "$BACKUP" "$(readlink -f "$SITE")"
  rm -f "$MAP" "$SNIP"
  nginx -t
  echo "FAILED - reverted"
  exit 1
fi
