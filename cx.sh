#!/bin/bash
#================================================================
# LOCAL operations and admin assistant for nq-woolfie — cx.sh
#
#   ./cx.sh                       # interactive menu
#   ./cx.sh 20                    # run an option directly
#   ./cx.sh 43 you@example.com    # ...with a second parameter
#
# ⚠ Runs on your workstation only. Its counterpart ON the server is
#   deploy.sh (pull + deps + migrate + rooms + caches + health check),
#   which this script calls over ssh.
#
# Settings are in the block below. Each can be overridden from the
# environment, e.g.  CX_REMOTE=user@host CX_URL=https://site ./cx.sh 20
#
# Version 1.0
# - routine: deploy (with or without reseeding rooms), rollback, what's
#   live, migrations, caches
# - admin: open /admin, list/search users, grant/revoke admin, delete a
#   user, app health checks, activity report, email the weekly report,
#   reseed rooms, back up the database to this machine, scheduler and
#   queue status
# - diagnose: site health, log tail, recent errors, artisan, config
#   readout, disk and log sizes
# - maintenance: maintenance mode, log truncate, env key diff, APP_KEY,
#   SQLite file
# - every action that changes the live site is logged to ./log/history.log;
#   anything destructive asks you to type 'yes'
#================================================================

cd "$(dirname "$0")" || exit 1

#---------------------------------------------------------------
# Settings (edit here, or override with the CX_* environment variables)
#---------------------------------------------------------------
PROJECT="${CX_PROJECT:-nq-woolfie}"
REMOTE="${CX_REMOTE:-your-ssh-user@your-host.example.com}"   # ssh user@host
REMOTE_PORT="${CX_PORT:-18765}"                                # SiteGround's ssh port; 22 elsewhere
REMOTE_APP="${CX_APP_DIR:-www/woolfie.nikniq.com}"             # app root on the server, relative to ~
APP_URL="${CX_URL:-https://woolfie.nikniq.com}"                # public URL for site checks and /admin
REMOTE_PHP="${CX_PHP:-php}"                                    # PHP binary on the server
LOG_DIR="${CX_LOG_DIR:-./log}"                                 # where cx.sh records what it did
BACKUP_DIR="${CX_BACKUP_DIR:-./backups}"                       # where option 50 saves database copies

REMOTE_HOST="${REMOTE#*@}"
APP_URL="${APP_URL%/}"
APP_SSH="${CX_SSH:-ssh -p $REMOTE_PORT}"
APP_SCP="${CX_SCP:-scp -P $REMOTE_PORT}"

# On the server itself (the app checkout with a production .env) everything runs
# directly instead of over ssh. Force either mode with CX_ON_SERVER=1 or 0.
if [ -n "${CX_ON_SERVER:-}" ]; then
  ON_SERVER="$CX_ON_SERVER"
elif [ -f artisan ] && [ -f deploy.sh ] && grep -qE '^APP_ENV=["'"'"']?production' .env 2>/dev/null; then
  ON_SERVER=1
else
  ON_SERVER=0
fi
if [ "$ON_SERVER" = 1 ]; then
  REMOTE="$(whoami)@$(hostname -s 2>/dev/null) (this server)"
  REMOTE_APP="${PWD#"$HOME"/}"
  ENV_URL=$(grep -E '^APP_URL=' .env 2>/dev/null | tail -1 | cut -d= -f2- | tr -d '"'"'"'')
  [ -z "${CX_URL:-}" ] && [ -n "$ENV_URL" ] && APP_URL="${ENV_URL%/}"
fi

settings_missing() { [ "$ON_SERVER" != 1 ] && [[ "$REMOTE" == *example.com* || "$APP_URL" == *example.com* ]]; }

# Called before anything that reaches the server or the site; the menu itself works without settings.
require_settings() {
  if settings_missing; then
    echo "✗ Server details not set: edit the Settings block at the top of cx.sh,"
    echo "  or set them for this run, e.g.  CX_REMOTE=user@host CX_URL=https://your-site ./cx.sh"
    exit 1
  fi
}

#---------------------------------------------------------------
# Helpers
#---------------------------------------------------------------

log_history() {
  mkdir -p "$LOG_DIR"
  printf '%s  %s\n' "$(date '+%Y-%m-%d %H:%M')" "$1" >> "$LOG_DIR/history.log"
}

# Run a command on the server, in the app directory.
remote() {
  require_settings
  if [ "$ON_SERVER" = 1 ]; then bash -c "$*"; else $APP_SSH "$REMOTE" "cd ~/$REMOTE_APP && $*"; fi
}

# Same, with a terminal attached: for anything interactive or long-running.
remote_tty() {
  require_settings
  if [ "$ON_SERVER" = 1 ]; then bash -c "$*"; else $APP_SSH -t "$REMOTE" "cd ~/$REMOTE_APP && $*"; fi
}

# Artisan on the server.
artisan() {
  remote_tty "$REMOTE_PHP artisan $*"
}

# Quote one argument for the remote shell, so emails and search terms pass through intact.
q() {
  printf '%q' "$1"
}

# Read one value from the server .env (never echoed unless the caller prints it).
remote_env() {
  remote "grep -E '^$1=' .env | tail -1 | cut -d= -f2- | sed -e 's/^[\"'\'']//' -e 's/[\"'\'']\$//'" 2>/dev/null | tr -d '\r'
}

# Ask for PARAM2 only when the chosen option needs it.
need_param() {
  if [ -z "$PARAM2" ]; then
    read -r -p "$1: " PARAM2
  fi
  [ -n "$PARAM2" ] || { echo "Nothing entered; skipped $SELECTION."; exit 0; }
}

banner() {
  echo ===========================================================
  echo "$1"
  echo ===========================================================
}

# Gate for anything that takes the site down or is hard to undo.
confirm() {
  echo "⚠ $1"
  read -r -p "Type 'yes' to continue: " reply
  [ "$reply" = "yes" ] || { echo "Skipped $SELECTION."; exit 0; }
}

# Warn when what is local will not be what deploys.
check_pushed() {
  [ "$ON_SERVER" = 1 ] && return 0   # deploy.sh pulls from origin itself
  if [ -n "$(git status --porcelain 2>/dev/null)" ]; then
    echo "⚠ Uncommitted local changes — these will NOT deploy:"
    git status --short
    echo
  fi
  UNPUSHED=$(git log --oneline '@{u}..' 2>/dev/null)
  if [ -n "$UNPUSHED" ]; then
    echo "⚠ Commits not pushed — these will NOT deploy:"
    echo "$UNPUSHED"
    echo
    read -r -p "Deploy anyway? Type 'yes' to continue: " reply
    [ "$reply" = "yes" ] || { echo "Skipped $SELECTION"; exit 0; }
  fi
  echo "Local HEAD : $(git log --oneline -1)"
  echo
}

open_url() {
  if command -v open >/dev/null; then open "$1"
  elif command -v xdg-open >/dev/null; then xdg-open "$1" >/dev/null 2>&1
  else echo "Open in your browser: $1"; fi
}

run_option() {
case "$SELECTION" in

  #-------------------------------------------------------------
  # ROUTINE
  #-------------------------------------------------------------

  "20" )
  banner "DEPLOY: $PROJECT"
  check_pushed
  remote_tty "./deploy.sh"
  log_history "Deployed $PROJECT"
  ;;


  "21" )
  banner "DEPLOY (rooms not reseeded): $PROJECT"
  check_pushed
  remote_tty "./deploy.sh --skip-seed"
  log_history "Deployed $PROJECT without reseeding rooms"
  ;;


  "22" )
  banner "ROLLBACK: $PROJECT"
  remote "test -f storage/framework/deploy.previous && echo \"Will return to: \$(git log --oneline -1 \$(cat storage/framework/deploy.previous))\"" \
    || { echo "✗ No previous deploy recorded on the server."; exit 1; }
  confirm "The site goes back to that commit. Migrations are NOT rolled back."
  remote_tty "./deploy.sh --rollback"
  log_history "Rolled back $PROJECT"
  ;;


  "23" )
  banner "WHAT'S LIVE on $PROJECT"
  if [ "$ON_SERVER" = 1 ]; then
    git fetch --quiet origin 2>/dev/null
    echo "live    : $(git log --oneline -1)"
    echo "origin  : $(git log --oneline -1 '@{u}' 2>/dev/null)"
    BEHIND=$(git rev-list --count 'HEAD..@{u}' 2>/dev/null || echo '?')
    [ "$BEHIND" = 0 ] && echo "✓ up to date with origin" || { echo "✗ $BEHIND commit(s) not deployed yet (option 20):"; git log --oneline 'HEAD..@{u}' | head -10 | sed 's/^/  /'; }
    [ -n "$(git status --porcelain)" ] && { echo "⚠ files changed on the server (deploy.sh resets them):"; git status --short | head; }
    exit 0
  fi
  echo "--- server ---"
  remote "git log --oneline -3 && git status --short"
  echo
  echo "--- local ---"
  git log --oneline -3
  echo
  LOCAL_HEAD=$(git rev-parse HEAD 2>/dev/null)
  SERVER_HEAD=$(remote "git rev-parse HEAD" 2>/dev/null | tr -d '\r')
  if [ "$LOCAL_HEAD" = "$SERVER_HEAD" ]; then
    echo "✓ server matches local HEAD"
  else
    echo "✗ server is NOT on your local HEAD"
    echo "  local : $LOCAL_HEAD"
    echo "  server: $SERVER_HEAD"
  fi
  ;;


  "24" )
  banner "MIGRATIONS: status on $PROJECT"
  artisan "migrate:status"
  ;;


  "25" )
  banner "CACHES: refresh on $PROJECT"
  artisan "optimize"
  log_history "Refreshed caches on $PROJECT"
  ;;


  "26" )
  banner "CACHES: clear everything on $PROJECT"
  # A stale config cache is why an .env change can appear to be ignored.
  # Run 25 afterwards to rebuild them.
  artisan "optimize:clear"
  log_history "Cleared all caches on $PROJECT"
  ;;


  #-------------------------------------------------------------
  # ADMIN
  #-------------------------------------------------------------

  "40" )
  banner "ADMIN AREA"
  echo "Sign in on the site with an admin account (grant one with option 43)."
  require_settings
  open_url "$APP_URL/admin"
  ;;


  "41" )
  banner "USERS on $PROJECT"
  if [ -n "$PARAM2" ]; then artisan "app:users $(q "$PARAM2")"; else artisan "app:users --limit=30"; fi
  ;;


  "42" )
  banner "ADMINS on $PROJECT"
  artisan "app:users --admins"
  ;;


  "43" )
  banner "ADMINS: grant on $PROJECT"
  need_param "email of the account to make admin"
  artisan "app:make-admin $(q "$PARAM2")"
  log_history "Granted admin to $PARAM2 on $PROJECT"
  ;;


  "44" )
  banner "ADMINS: revoke on $PROJECT"
  need_param "email of the admin to demote"
  confirm "$PARAM2 loses access to /admin and the room editor."
  artisan "app:make-admin $(q "$PARAM2") --revoke"
  log_history "Revoked admin from $PARAM2 on $PROJECT"
  ;;


  "45" )
  banner "USERS: delete on $PROJECT"
  need_param "email of the account to delete"
  artisan "app:users $(q "$PARAM2") --limit=5"
  confirm "Permanently delete $PARAM2? Their runs stay on the leaderboard but are unlinked. Consider option 50 (backup) first."
  artisan "app:delete-user $(q "$PARAM2") --force"
  log_history "Deleted user $PARAM2 on $PROJECT"
  ;;


  "46" )
  banner "HEALTH: app checks on $PROJECT"
  artisan "app:health"
  ;;


  "47" )
  banner "REPORT: $PROJECT"
  DAYS="${PARAM2:-7}"
  [[ "$DAYS" =~ ^[0-9]+$ ]] || { echo "✗ days must be a number"; exit 1; }
  artisan "app:weekly-report --print --days=$DAYS"
  ;;


  "48" )
  banner "REPORT: email to admins on $PROJECT"
  MAILER=$(remote_env MAIL_MAILER)
  [ "$MAILER" = "log" ] && echo "⚠ MAIL_MAILER=log on the server: the report will be written to the log, not sent."
  artisan "app:weekly-report"
  log_history "Emailed the weekly report on $PROJECT"
  ;;


  "49" )
  banner "ROOMS: reseed on $PROJECT"
  confirm "Seeded rooms are reset to the versions in git. Rooms saved in the editor are kept."
  artisan "db:seed --class=LevelSeeder --force"
  artisan "optimize"
  log_history "Reseeded rooms on $PROJECT"
  ;;


  "50" )
  banner "BACKUP: database from $PROJECT"
  mkdir -p "$BACKUP_DIR"
  chmod 700 "$BACKUP_DIR"
  STAMP=$(date +%Y%m%d-%H%M%S)
  DRIVER=$(remote_env DB_CONNECTION)
  case "${DRIVER:-sqlite}" in
    sqlite)
      # VACUUM INTO writes a consistent copy even while the site is serving requests.
      DB=$(remote_env DB_DATABASE); DB="${DB:-database/database.sqlite}"
      TMP="storage/app/backup-$STAMP.sqlite"
      remote "$REMOTE_PHP -r '\$p = new PDO(\"sqlite:\" . \$argv[1]); \$p->exec(\"VACUUM INTO \" . \$p->quote(\$argv[2]));' $(q "$DB") $(q "$TMP")" \
        || { echo "✗ could not snapshot $DB"; exit 1; }
      OUT="$BACKUP_DIR/$PROJECT-$STAMP.sqlite"
      if [ "$ON_SERVER" = 1 ]; then mv "$TMP" "$OUT"; else $APP_SCP "$REMOTE:~/$REMOTE_APP/$TMP" "$OUT" && remote "rm -f $(q "$TMP")"; fi
      gzip -f "$OUT"; OUT="$OUT.gz"
      ;;
    mysql|mariadb)
      OUT="$BACKUP_DIR/$PROJECT-$STAMP.sql.gz"
      # The password is read on the server and never crosses the wire or the screen.
      remote "set -o pipefail; v() { grep -E \"^\$1=\" .env | tail -1 | cut -d= -f2- | sed -e 's/^[\"'\'']//' -e 's/[\"'\'']\$//'; }; \
        MYSQL_PWD=\$(v DB_PASSWORD) mysqldump -h \"\$(v DB_HOST)\" -P \"\$(v DB_PORT | grep . || echo 3306)\" -u \"\$(v DB_USERNAME)\" \
        --single-transaction --quick --no-tablespaces \"\$(v DB_DATABASE)\" | gzip" > "$OUT" \
        || { rm -f "$OUT"; echo "✗ mysqldump failed"; exit 1; }
      ;;
    *) echo "✗ Backups not supported for DB_CONNECTION=$DRIVER"; exit 1 ;;
  esac
  [ -s "$OUT" ] || { rm -f "$OUT"; echo "✗ backup is empty"; exit 1; }
  chmod 600 "$OUT"
  echo "✓ $OUT ($(du -h "$OUT" | cut -f1))"
  echo "  It holds player emails and password hashes: keep it private."
  log_history "Backed up the $PROJECT database to $OUT"
  ;;


  "51" )
  banner "SCHEDULER on $PROJECT"
  artisan "schedule:list"
  echo
  echo "These only run if the server's crontab calls the scheduler every minute:"
  echo "  * * * * * cd ~/$REMOTE_APP && $REMOTE_PHP artisan schedule:run >> /dev/null 2>&1"
  echo
  echo "--- crontab on the server ---"
  remote "crontab -l 2>/dev/null | grep -F 'schedule:run' || echo '✗ no schedule:run entry found'"
  ;;


  "53" )
  banner "SETTINGS on $PROJECT"
  artisan "app:settings"
  ;;


  "54" )
  banner "ANNOUNCEMENT on $PROJECT"
  if [ -z "$PARAM2" ]; then read -r -p "Banner text (type 'clear' to remove it): " PARAM2; fi
  [ -z "$PARAM2" ] && { echo "Nothing changed."; exit 0; }
  if [ "$PARAM2" = "clear" ]; then
    artisan "app:settings --clear-announcement"
    log_history "Cleared the announcement on $PROJECT"
  else
    artisan "app:settings --announce=$(q "$PARAM2")"
    log_history "Announcement on $PROJECT: $PARAM2"
  fi
  ;;


  "55" )
  banner "SIGN-UPS on $PROJECT"
  if [ "$PARAM2" != "open" ] && [ "$PARAM2" != "closed" ]; then read -r -p "New sign-ups: open or closed? " PARAM2; fi
  if [ "$PARAM2" != "open" ] && [ "$PARAM2" != "closed" ]; then echo "Answer 'open' or 'closed'."; exit 1; fi
  artisan "app:settings --signups=$PARAM2"
  log_history "Sign-ups $PARAM2 on $PROJECT"
  ;;


  "52" )
  banner "QUEUE: failed jobs on $PROJECT"
  artisan "queue:failed"
  read -r -p "Retry all failed jobs? [y/N] " reply
  if [ "$reply" = "y" ] || [ "$reply" = "Y" ]; then
    artisan "queue:retry all"
    log_history "Retried failed jobs on $PROJECT"
  fi
  ;;


  #-------------------------------------------------------------
  # DIAGNOSE
  #-------------------------------------------------------------

  "30" )
  require_settings
  banner "SITE: $APP_URL"
  curl -sS -o /dev/null -w 'status   : %{http_code}\ntotal    : %{time_total}s\nttfb     : %{time_starttransfer}s\nredirect : %{redirect_url}\n' \
    --max-time 25 "$APP_URL" || echo "✗ $APP_URL did not respond"
  echo
  echo "--- /up ---"
  curl -sS -o /dev/null -w 'status   : %{http_code}\n' --max-time 25 "$APP_URL/up" || echo "✗ no response"
  echo
  echo "--- /health (every app check) ---"
  TOKEN=$(remote_env HEALTH_TOKEN)
  if [ -n "$TOKEN" ]; then
    # Token goes in a header so it stays out of server access logs and this terminal.
    curl -sS --max-time 25 -H "Authorization: Bearer $TOKEN" "$APP_URL/health" \
      | ${LOCAL_PHP:-php} -r '$j = json_decode(stream_get_contents(STDIN), true); if (!$j) { echo "✗ no JSON\n"; exit; } echo "status   : {$j["status"]}\n"; foreach ($j["checks"] as $c) { printf("  %s %-14s %s\n", $c["ok"] ? "✓" : "✗", $c["name"], $c["detail"]); }' 2>/dev/null \
      || echo "✗ /health did not answer"
  else
    echo "HEALTH_TOKEN not set on the server (option 46 runs the same checks over ssh)."
  fi
  ;;


  "31" )
  banner "LOGS: tail on $PROJECT (Ctrl-C to stop)"
  remote_tty "tail -n 40 -f storage/logs/laravel.log"
  ;;


  "32" )
  banner "LOGS: recent errors on $PROJECT"
  remote "grep -nE '\.(ERROR|CRITICAL|ALERT|EMERGENCY):' storage/logs/laravel*.log | tail -n 25" \
    || echo "No matching lines (or no log file yet)."
  ;;


  "33" )
  banner "ARTISAN on $PROJECT"
  need_param "artisan command (without the word 'artisan')"
  case "$PARAM2" in
    tinker*) echo "⚠ tinker needs an interactive PHP CLI, which shared hosts often lack." ;;
  esac
  artisan "$PARAM2"
  log_history "Ran artisan $PARAM2 on $PROJECT"
  ;;


  "34" )
  banner "CONFIG on $PROJECT"
  # Secret values are never printed; this runs in a terminal that scrolls back.
  echo "--- environment ---"
  remote "grep -E '^(APP_ENV|APP_DEBUG|APP_URL|LOG_LEVEL|SESSION_DRIVER|CACHE_STORE|QUEUE_CONNECTION|MAIL_MAILER|DB_CONNECTION)=' .env | sort"
  echo
  echo "--- keys present (values hidden) ---"
  remote "grep -oE '^[A-Z_]*(KEY|SECRET|TOKEN|PASSWORD)[A-Z_]*=' .env | tr -d '=' | sort | sed 's/^/  /'"
  ;;


  "35" )
  banner "DISK: biggest directories under ~/$REMOTE_APP"
  remote "du -sh . 2>/dev/null; echo; echo 'largest directories:'; du -sh */ 2>/dev/null | sort -rh | head -12"
  ;;


  "36" )
  banner "LOGS: sizes on $PROJECT"
  remote "ls -lh storage/logs/ 2>/dev/null | tail -n +2; echo; echo 'total:'; du -sh storage/logs 2>/dev/null"
  ;;


  #-------------------------------------------------------------
  # MAINTENANCE
  #-------------------------------------------------------------

  "70" )
  banner "MAINTENANCE MODE: ON"
  confirm "$APP_URL will return 503 to everyone until you run 71."
  # --retry sets Retry-After so crawlers come back rather than de-indexing.
  artisan "down --retry=60"
  log_history "Maintenance mode ON for $PROJECT"
  ;;


  "71" )
  banner "MAINTENANCE MODE: OFF"
  artisan "up"
  log_history "Maintenance mode OFF for $PROJECT"
  ;;


  "72" )
  banner "LOGS: truncate the Laravel log"
  confirm "This discards the Laravel log on $PROJECT. Run 32 first if you have not read the recent errors."
  # Truncated in place rather than deleted so the web user keeps the
  # permissions it needs to write to it.
  remote "test -f storage/logs/laravel.log && : > storage/logs/laravel.log && echo 'laravel.log truncated.' || echo 'No laravel.log to truncate.'"
  log_history "Truncated the Laravel log on $PROJECT"
  ;;


  "73" )
  banner "ENV: keys in .env.example missing from the server .env"
  # Catches the deploy that added a new env() call without the matching
  # setting on the server. Compares key names only; values never leave the server.
  SERVER_KEYS=$(remote "grep -oE '^[A-Z_]+=' .env | tr -d '='" | tr -d '\r' | sort)
  LOCAL_KEYS=$(grep -oE '^[A-Z_]+=' .env.example | tr -d '=' | sort)
  MISSING=$(comm -23 <(echo "$LOCAL_KEYS") <(echo "$SERVER_KEYS"))
  if [ -n "$MISSING" ]; then
    echo "✗ missing on server:"; echo "$MISSING" | sed 's/^/  /'
  else
    echo "✓ server .env has every key in .env.example"
  fi
  ;;


  "74" )
  banner "APP_KEY on $PROJECT"
  # Only generates when the key is absent or blank: regenerating an existing
  # key invalidates every session and anything encrypted with the old one.
  if remote "test -f .env"; then
    if remote "grep -qE '^APP_KEY=base64:.+' .env"; then
      echo "✓ APP_KEY already set — nothing to do."
    else
      echo "→ APP_KEY missing or blank — generating"
      remote "$REMOTE_PHP artisan key:generate --force && $REMOTE_PHP artisan optimize"
      log_history "Generated APP_KEY on $PROJECT"
    fi
  else
    echo "✗ No .env on the server. Run 20 (deploy): deploy.sh creates one from .env.example."
  fi
  ;;


  "75" )
  banner "DATABASE on $PROJECT"
  # Creating an empty SQLite file is safe: migrate fills it, and an existing file is left alone.
  remote "DB=\$(grep -E '^DB_DATABASE=' .env | cut -d= -f2-); DB=\${DB:-database/database.sqlite}; \
    if [ -f \"\$DB\" ]; then echo \"✓ \$DB exists (\$(du -h \"\$DB\" | cut -f1))\"; \
    else mkdir -p \"\$(dirname \"\$DB\")\" && touch \"\$DB\" && echo \"→ created \$DB\"; fi"
  artisan "migrate --force"
  log_history "Ensured database and migrated on $PROJECT"
  ;;


  #-------------------------------------------------------------
  # ACCESS
  #-------------------------------------------------------------

  "00" )
  banner "CONNECT: to $REMOTE"
  [ "$ON_SERVER" = 1 ] && { echo "You are already on the server."; exit 0; }
  require_settings
  $APP_SSH -t "$REMOTE" "cd ~/$REMOTE_APP && exec \$SHELL -l"
  log_history "Connected to $REMOTE"
  ;;


  "01" )
  banner "SETUP: deploy.sh on the server"
  # deploy.sh is in the repo, so a pull delivers it; this is for the first
  # deploy, before the server has a checkout, or when the exec bit was lost.
  [ "$ON_SERVER" = 1 ] && { chmod 755 deploy.sh && ls -l deploy.sh; exit 0; }
  require_settings
  $APP_SSH "$REMOTE" "mkdir -p ~/$REMOTE_APP"
  $APP_SCP deploy.sh "$REMOTE:~/$REMOTE_APP/deploy.sh"
  remote "chmod 755 deploy.sh && ls -l deploy.sh"
  log_history "Copied deploy.sh to $PROJECT"
  ;;


  "99" )
  banner "SETTINGS"
  printf '  %-12s %s\n' "PROJECT" "$PROJECT" "REMOTE" "$REMOTE" "PORT" "$REMOTE_PORT" "APP DIR" "~/$REMOTE_APP" \
    "URL" "$APP_URL" "PHP" "$REMOTE_PHP" "LOG DIR" "$LOG_DIR" "BACKUPS" "$BACKUP_DIR"
  echo
  echo "  MODE         $( [ "$ON_SERVER" = 1 ] && echo 'on the server (runs directly)' || echo 'local (runs over ssh)')"
  echo
  if settings_missing; then echo "⚠ REMOTE is still a placeholder."; else echo "✓ Ready."; fi
  echo "Change them in the Settings block at the top of cx.sh, or per run with"
  echo "CX_REMOTE, CX_URL, CX_PORT, CX_APP_DIR, CX_PHP, CX_SSH, CX_LOG_DIR, CX_BACKUP_DIR."
  ;;


  "qq" )
  echo Quit
  exit 0
  ;;


  * )
  echo
  echo "Not a recognized option."
  ;;

esac
}

show_menu() {
clear
echo =============================================================
if [ "$ON_SERVER" = 1 ]; then echo "Hi $USER — on the server, acting on $PROJECT here (~/$REMOTE_APP)"; elif settings_missing; then echo "Hi $USER — ⚠ server not set yet (option 99 shows how)"; else echo "Hi $USER — acting on $PROJECT ($REMOTE:~/$REMOTE_APP)"; fi
echo What do you want to do?
echo -------------------------------------------------------------
echo "ROUTINE"
echo "20 : DEPLOY: pull + deps + migrate + rooms + caches + health check"
echo "21 : DEPLOY without reseeding the rooms"
echo "22 : ROLLBACK to the commit before the last deploy  [confirmed]"
echo "23 : WHAT'S LIVE: compare the server's HEAD with local"
echo "24 : MIGRATIONS: status (what is pending on the server)"
echo "25 : CACHES: refresh config/routes/views"
echo "26 : CACHES: clear everything (when a value looks stale)"
echo ----------------------------------------------
echo "ADMIN"
echo "40 : ADMIN AREA: open $APP_URL/admin in your browser"
echo "41 : USERS: list newest, or search by name/email"
echo "42 : ADMINS: who has admin access"
echo "43 : ADMINS: grant admin access (email)"
echo "44 : ADMINS: revoke admin access (email)  [confirmed]"
echo "45 : USERS: delete an account (email)  [confirmed]"
echo "46 : HEALTH: full app checks on the server (db, cache, disk, queue, errors)"
echo "47 : REPORT: activity summary (days, default 7)"
echo "48 : REPORT: email the weekly report to all admins now"
echo "49 : ROOMS: reseed the castle rooms (editor-made rooms are kept)  [confirmed]"
echo "50 : BACKUP: download a copy of the database to $BACKUP_DIR"
echo "51 : SCHEDULER: scheduled tasks and when they next run"
echo "52 : QUEUE: failed jobs (and retry them)"
echo "53 : SETTINGS: announcement banner and sign-ups"
echo "54 : ANNOUNCEMENT: set the site banner (text, or 'clear')"
echo "55 : SIGN-UPS: open or closed (existing players can still sign in)"
echo ----------------------------------------------
echo DIAGNOSE
echo "30 : SITE: $APP_URL, /up and /health"
echo "31 : LOGS: tail the Laravel log"
echo "32 : LOGS: last errors"
echo "33 : ARTISAN: run a command (e.g. 'migrate:status')"
echo "34 : CONFIG: key settings on the server (secrets hidden)"
echo "35 : DISK: what is using space"
echo "36 : LOGS: file sizes"
echo ----------------------------------------------
echo MAINTENANCE
echo "70 : MAINTENANCE MODE: on  [site goes down]"
echo "71 : MAINTENANCE MODE: off"
echo "72 : LOGS: truncate the Laravel log  [discards log history]"
echo "73 : ENV: diff server .env keys against .env.example"
echo "74 : APP_KEY: generate on the server if missing (fixes MissingAppKeyException)"
echo "75 : DATABASE: create the SQLite file if missing, then migrate"
echo ----------------------------------------------
echo ACCESS
echo "00 : CONNECT: ssh shell on $REMOTE"
echo "01 : SETUP: copy deploy.sh to the server and make it executable"
echo "99 : SETTINGS: show what cx.sh is configured to use"
echo "qq : Exit [Quit]"
echo Enter [Selection] to continue
echo =============================================================
}

# Each option runs in a subshell, so an option that stops early (a declined
# confirmation, a failed check) returns to the menu instead of quitting cx.sh.
if [ -n "$1" ]; then
  SELECTION=$1
  PARAM2="${2:-}"
  echo "Your selection is : $SELECTION."
  ( run_option )
  exit $?
fi

while true; do
  show_menu
  read -r -n 2 SELECTION
  echo
  [ "$SELECTION" = "qq" ] && { echo Quit; exit 0; }
  PARAM2=""
  echo "Your selection is : $SELECTION."
  ( run_option )
  echo
  read -r -p "Press Enter to return to the menu (q to quit) " again
  [ "$again" = "q" ] && exit 0
done
