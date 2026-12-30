# ============================================================
# Zaggle - Development Makefile
# ============================================================
#
# Targets are grouped by the environment they touch (same layout as va-vino):
#
#   SETUP        - one-time, environment independent
#   LOCAL        - Docker Compose (the web app) and the Supabase CLI stack on
#                  localhost. Never reads the pass store.
#   PRODUCTION   - the cloud Supabase project and release app builds.
#                  Credentials come from pass (zaggle/prod/...) or the command line.
#   UTILITIES    - icons, cleanup.
#
#   make help         - Show all commands
#   make setup        - First-time setup
#   make start        - Supabase + web (http://localhost:3000)
#   make ios-local    - Run the iOS app in the simulator against local services
#
# ============================================================

.DEFAULT_GOAL := help

COMPOSE  := docker compose
FRONTEND := frontend
NPX      := cd $(FRONTEND) && npx

.PHONY: help setup \
        start stop restart logs ps \
        db-start db-stop db-status db-logs migrate env-local admin-grant cron-setup drop-now \
        ios-local android-local android-emulator \
        check-android check-creds creds-show app-prod ios-prod ios-archive verify-ios android-prod android-keystore-restore \
        link db-push-prod functions-deploy secrets-prod store-secrets-prod admin-grant-prod review-account-prod cron-setup-prod \
        icons characters clean

# ============================================================
# CREDENTIALS  (production only)
# ============================================================
# Release builds embed the Supabase URL and anon (publishable) key at build
# time. Production targets load them from the pass store; nothing is typed on
# the command line and no plaintext prod file exists on disk.
#
# One-time setup:
#   pass insert zaggle/prod/supabase-url          # https://<ref>.supabase.co
#   pass insert zaggle/prod/supabase-anon-key     # publishable key
#   pass insert zaggle/prod/supabase-db-password  # for db-push-prod
#   pass insert zaggle/prod/anthropic-api-key     # optional, for secrets-prod
#   pass insert zaggle/prod/openai-api-key        # optional, for secrets-prod
#   pass insert -m zaggle/prod/apns-key-p8        # iOS push: paste the .p8 file
#   pass insert zaggle/prod/apns-key-id           # iOS push: the key's 10-char ID
#   pass insert -m zaggle/prod/fcm-service-account  # Android push: paste the JSON
#   pass generate -n zaggle/prod/cron-secret 32   # for cron-setup-prod
#   pass insert zaggle/prod/android-keystore-password
#   pass insert zaggle/prod/android-key-password
#   base64 -i ~/.zaggle/upload-keystore.jks | pass insert -m zaggle/prod/android-keystore-b64  # backup
#
# Local targets never touch pass: local Supabase keys are read from the running
# stack (`supabase status`), so `make start` never prompts for a GPG passphrase.
#
# To build against another project, override on the command line:
#   make app-prod SUPABASE_URL=https://<ref>.supabase.co SUPABASE_ANON_KEY=...

PASS_PREFIX ?= zaggle/prod
from_pass = $(shell pass show $(PASS_PREFIX)/$(1) 2>/dev/null | head -1)

PROD_TARGETS = app-prod ios-prod ios-archive android-prod creds-show
$(PROD_TARGETS): SUPABASE_URL ?= $(call from_pass,supabase-url)
$(PROD_TARGETS): SUPABASE_ANON_KEY ?= $(call from_pass,supabase-anon-key)

# Local values, read from the running Supabase stack.
local_env = $(shell cd $(CURDIR) && supabase status -o env 2>/dev/null | grep -E '^$(1)=' | cut -d= -f2- | tr -d '"')

LOCAL_NOTE = @echo "═══ LOCAL services in use - Supabase at http://127.0.0.1:55321 ═══"
PROD_NOTE  = @echo "═══ PRODUCTION credentials in use - from pass ($(PASS_PREFIX)) → $(SUPABASE_URL) ═══"

# Fail early with a readable message rather than shipping a broken build.
check-creds:
	@missing=""; \
	[ -n "$(SUPABASE_URL)" ]      || missing="$$missing SUPABASE_URL"; \
	[ -n "$(SUPABASE_ANON_KEY)" ] || missing="$$missing SUPABASE_ANON_KEY"; \
	if [ -n "$$missing" ]; then \
		echo "Missing credentials:$$missing"; \
		echo ""; \
		echo "Production targets read these from pass:"; \
		echo "  pass insert $(PASS_PREFIX)/supabase-url"; \
		echo "  pass insert $(PASS_PREFIX)/supabase-anon-key"; \
		echo "Run 'make creds-show' to see what a prod build would use."; \
		exit 1; \
	fi; \
	case "$(SUPABASE_URL)" in \
	  *localhost*|*127.0.0.1*|*10.0.2.2*) \
		echo "Refusing to build a release against a local URL: $(SUPABASE_URL)"; \
		exit 1;; \
	esac; \
	case "$(SUPABASE_URL)" in \
	  https://*) ;; \
	  *) echo "SUPABASE_URL must be https:// (release apps block plain http): $(SUPABASE_URL)"; exit 1;; \
	esac

# ============================================================
# HELP
# ============================================================

help:
	@echo ""
	@echo "Zaggle - make targets"
	@echo ""
	@echo "SETUP"
	@echo "  setup             Install deps, create local env files"
	@echo ""
	@echo "LOCAL · Run"
	@echo "  start             Supabase + web (http://localhost:3000)"
	@echo "  stop              Stop the web app (Supabase keeps running; db-stop for that)"
	@echo "  restart / logs / ps"
	@echo ""
	@echo "LOCAL · Supabase"
	@echo "  db-start          Start local Supabase (Studio: http://127.0.0.1:55323)"
	@echo "  db-stop           Stop local Supabase"
	@echo "  db-status         Show local URLs and keys"
	@echo "  db-logs           Tail logs (SVC=auth for one service)"
	@echo "  migrate           Apply pending migrations (safe, keeps data)"
	@echo "  env-local         Write frontend/.env.development.local from the running stack"
	@echo "  admin-grant       Make a local player admin: PHONE=+15555550100"
	@echo "  cron-setup        Wire the 4am drop to the local functions (run once)"
	@echo "  drop-now          Trigger today's 4am drop by hand (idempotent)"
	@echo ""
	@echo "LOCAL · Apps (test phone (555) 555-0100, code 123456)"
	@echo "  ios-local         Build + run in the iOS simulator against local services"
	@echo "  android-local     Build + run in the Android emulator against local services"
	@echo ""
	@echo "PRODUCTION"
	@echo "  creds-show        Show where each build credential resolved from (masked)"
	@echo "  app-prod          Build the web bundle with prod creds and sync into iOS + Android"
	@echo "  ios-prod          app-prod, then open Xcode (Product > Archive to upload)"
	@echo "  ios-archive       app-prod, then archive, preflight and open it in Xcode Organizer"
	@echo "  verify-ios        Preflight the archive before App Store upload"
	@echo "  android-prod      app-prod, then build a signed Play Store bundle (.aab)"
	@echo "  android-keystore-restore  Recover the Android upload key from pass"
	@echo "  link              Link the cloud project: REF=<project-ref>"
	@echo "  db-push-prod      Push migrations to the production database"
	@echo "  functions-deploy  Deploy Edge Functions to production"
	@echo "  store-secrets-prod  Set Stripe, Apple and Google store keys from pass"
	@echo "  secrets-prod      Set Edge Function secrets (AI keys, APNs, FCM) from pass"
	@echo "  admin-grant-prod  Make a production player admin: PHONE=+1..."
	@echo "  review-account-prod  Set the App Review test number: PHONE=+1555555..."
	@echo "  cron-setup-prod   Wire the 4am drop on production (run once)"
	@echo ""
	@echo "UTILITIES"
	@echo "  icons             Regenerate app icons + splash from frontend/assets/*.svg"
	@echo "  characters        Rebuild the character GIFs from tools/character-art"
	@echo "  clean             Stop containers, remove build output"
	@echo ""

# ============================================================
# SETUP
# ============================================================

setup:
	cd $(FRONTEND) && npm install
	@[ -f supabase/.env ] || cp supabase/.env.example supabase/.env
	@[ -f supabase/functions/.env ] || cp supabase/functions/.env.example supabase/functions/.env
	$(MAKE) db-start env-local
	@echo ""
	@echo "Done. Next: make start"

# ============================================================
# LOCAL · RUN  (Docker Compose: the Next.js web app)
# ============================================================

start: db-start env-local
	$(LOCAL_NOTE)
	$(COMPOSE) up --build

stop:
	$(COMPOSE) down

restart: stop start

logs:
	$(COMPOSE) logs -f

ps:
	$(COMPOSE) ps

# ============================================================
# LOCAL · SUPABASE
# ============================================================

db-start:
	@[ -f supabase/.env ] || cp supabase/.env.example supabase/.env
	@[ -f supabase/functions/.env ] || cp supabase/functions/.env.example supabase/functions/.env
	@supabase status >/dev/null 2>&1 || supabase start

db-stop:
	supabase stop

db-status:
	supabase status

SVC ?=
db-logs:
	@if [ -n "$(SVC)" ]; then docker logs -f --tail 100 supabase_$(SVC)_zaggle; \
	else docker ps --filter name=_zaggle --format '{{.Names}}'; echo "Pick one: make db-logs SVC=auth"; fi

# Forward-only and safe on a database with data. Prefer this over a reset.
migrate:
	supabase migration up

# Next.js reads NEXT_PUBLIC_* from this file in dev (it's gitignored).
env-local:
	@url="$(call local_env,API_URL)"; key="$(call local_env,ANON_KEY)"; \
	if [ -z "$$url" ] || [ -z "$$key" ]; then echo "Local Supabase isn't running. Run: make db-start"; exit 1; fi; \
	printf 'NEXT_PUBLIC_SUPABASE_URL=%s\nNEXT_PUBLIC_SUPABASE_ANON_KEY=%s\n' "$$url" "$$key" > $(FRONTEND)/.env.development.local; \
	echo "Wrote $(FRONTEND)/.env.development.local → $$url"

PHONE ?=
admin-grant:
	@[ -n "$(PHONE)" ] || { echo "Usage: make admin-grant PHONE=+15555550100 (sign in with that number first)"; exit 1; }
	@digits=$$(echo "$(PHONE)" | tr -cd '0-9'); \
	docker exec supabase_db_zaggle psql -U postgres -v ON_ERROR_STOP=1 -tAc \
	  "insert into public.admins (user_id) select id from auth.users where phone = '$$digits' on conflict do nothing returning user_id;" \
	  | grep -q . && echo "Admin granted to $(PHONE)" || echo "No local account for $(PHONE) yet (or already admin). Sign in once, then re-run."

# 4am drop wiring. The cron job (migration ..._daily_challenge_cron.sql)
# reads the functions URL and a shared secret from Vault; the function checks
# the same secret. From inside the db container, functions are at kong:8000.
LOCAL_FUNCTIONS_URL := http://supabase_kong_zaggle:8000/functions/v1
vault_upsert = DELETE FROM vault.secrets WHERE name = '$(1)'; SELECT vault.create_secret('$(2)', '$(1)');

cron-setup: db-start
	@secret=$$(grep -E '^CRON_SECRET=.' supabase/functions/.env | cut -d= -f2-); 	if [ -z "$$secret" ]; then 		secret=$$(openssl rand -hex 24); 		grep -v '^CRON_SECRET=' supabase/functions/.env > supabase/functions/.env.tmp || true; 		echo "CRON_SECRET=$$secret" >> supabase/functions/.env.tmp; mv supabase/functions/.env.tmp supabase/functions/.env; 		echo "Generated CRON_SECRET in supabase/functions/.env (restart Supabase to load it: make db-stop db-start)"; 	fi; 	docker exec supabase_db_zaggle psql -U postgres -qtA -v ON_ERROR_STOP=1 	  -c "$(call vault_upsert,zaggle_functions_url,$(LOCAL_FUNCTIONS_URL))" 	  -c "$(call vault_upsert,zaggle_cron_secret,$$secret)" >/dev/null && 	echo "Local 4am drop wired → $(LOCAL_FUNCTIONS_URL)/daily-challenge"

# Same call the cron job makes. Safe to repeat: once today's challenge exists it's a no-op.
drop-now:
	@secret=$$(grep -E '^CRON_SECRET=.' supabase/functions/.env | cut -d= -f2-); 	[ -n "$$secret" ] || { echo "Run 'make cron-setup' first."; exit 1; }; 	curl -s -X POST "$(call local_env,API_URL)/functions/v1/daily-challenge" 	  -H "Content-Type: application/json" -H "x-cron-secret: $$secret" -d '{"action":"drop"}'; echo

# ============================================================
# LOCAL · APPS
# ============================================================
# The simulator reaches the Mac at 127.0.0.1; the Android emulator reaches it
# at 10.0.2.2. CAP_ENV=local lets these debug builds use plain http.

local_build = cd $(FRONTEND) && CAP_ENV=local NEXT_OUTPUT=export \
	NEXT_PUBLIC_SUPABASE_URL=$(1) NEXT_PUBLIC_SUPABASE_ANON_KEY=$(call local_env,ANON_KEY) \
	NEXT_PUBLIC_APNS_ENV=sandbox npx next build

ios-local: db-start
	$(LOCAL_NOTE)
	$(call local_build,http://127.0.0.1:55321)
	$(NPX) cap sync ios
	cd $(FRONTEND) && CAP_ENV=local npx cap run ios

# Android builds use the SDK and the Java that come with Android Studio, so
# nothing has to be set in your shell. Override: make android-prod ANDROID_HOME=...
ANDROID_HOME ?= $(HOME)/Library/Android/sdk
ANDROID_JAVA_HOME ?= /Applications/Android Studio.app/Contents/jbr/Contents/Home
android-local android-prod: export ANDROID_HOME := $(ANDROID_HOME)
android-local android-prod: export JAVA_HOME := $(ANDROID_JAVA_HOME)

check-android:
	@[ -d "$(ANDROID_HOME)" ] || { echo "No Android SDK at $(ANDROID_HOME). Install Android Studio and finish its setup."; exit 1; }
	@[ -x "$(ANDROID_JAVA_HOME)/bin/java" ] || { echo "No Java at $(ANDROID_JAVA_HOME). Install Android Studio."; exit 1; }

# Start an emulator if no device is connected, then wait until it has finished
# booting (installing earlier fails with "ADBs is unresponsive").
android-emulator: check-android
	@adb="$(ANDROID_HOME)/platform-tools/adb"; emu="$(ANDROID_HOME)/emulator/emulator"; \
	"$$adb" start-server >/dev/null 2>&1; \
	if ! "$$adb" devices | grep -qE '[[:space:]](device|offline)$$'; then \
		avd="$$("$$emu" -list-avds | grep -v '^INFO' | head -1)"; \
		[ -n "$$avd" ] || { echo "No emulator found. Create one in Android Studio > Device Manager."; exit 1; }; \
		echo "Starting emulator $$avd..."; \
		nohup "$$emu" -avd "$$avd" >/dev/null 2>&1 & \
	fi; \
	echo "Waiting for Android to finish starting..."; \
	i=0; while [ $$i -lt 90 ]; do \
		for d in $$("$$adb" devices | awk '$$2 == "device" {print $$1}'); do \
			[ "$$("$$adb" -s "$$d" shell getprop sys.boot_completed </dev/null 2>/dev/null | tr -d '\r')" = "1" ] && { echo "$$d is ready."; exit 0; }; \
		done; \
		i=$$((i+1)); sleep 2; \
	done; \
	echo "Android didn't finish starting within 3 minutes. Check the emulator window, then try again."; exit 1

# The app reaches local Supabase through an adb tunnel to 127.0.0.1. Android 17
# silently blocks 10.0.2.2 (the emulator's usual address for the Mac) unless the
# app asks for local network access, which players should never be asked for.
android-local: check-android db-start
	$(LOCAL_NOTE)
	$(call local_build,http://127.0.0.1:55321)
	cd $(FRONTEND) && CAP_ENV=local npx cap sync android
	@$(MAKE) --no-print-directory android-emulator
	@adb="$(ANDROID_HOME)/platform-tools/adb"; \
	d="$$("$$adb" devices | awk '$$2 == "device" {print $$1; exit}')"; \
	"$$adb" -s "$$d" reverse tcp:55321 tcp:55321 >/dev/null || exit 1; \
	cd $(FRONTEND) && { CAP_ENV=local npx cap run android --target "$$d"; status=$$?; \
	npx cap sync android >/dev/null || echo "Couldn't undo the local http setting: run 'cd $(FRONTEND) && npx cap sync android' before committing."; \
	exit $$status; }  # the second sync takes the local-only http permission back out of the source files

# ============================================================
# PRODUCTION · CREDENTIALS
# ============================================================

creds-show:
	@mask() { v="$$1"; n=$${#v}; \
		if [ "$$n" -eq 0 ]; then echo "(empty)"; \
		elif [ "$$n" -le 8 ]; then echo "******** [$$n chars]"; \
		else echo "$$(printf '%s' "$$v" | cut -c1-6)…$$(printf '%s' "$$v" | rev | cut -c1-4 | rev) [$$n chars]"; fi; }; \
	echo ""; \
	echo "  What a prod build would use (pass prefix: $(PASS_PREFIX))"; \
	echo "  ------------------------------------------------------------"; \
	printf '  %-20s %s\n' "SUPABASE_URL" "$$(test -n '$(SUPABASE_URL)' && echo '$(SUPABASE_URL)' || echo '(empty)')"; \
	printf '  %-20s %s\n' "SUPABASE_ANON_KEY" "$$(mask '$(SUPABASE_ANON_KEY)')"; \
	echo ""

# ============================================================
# PRODUCTION · APP BUILDS
# ============================================================

app-prod: check-creds
	$(PROD_NOTE)
	cd $(FRONTEND) && NEXT_OUTPUT=export \
		NEXT_PUBLIC_SUPABASE_URL=$(SUPABASE_URL) NEXT_PUBLIC_SUPABASE_ANON_KEY=$(SUPABASE_ANON_KEY) \
		npx next build
	$(NPX) cap sync

ios-prod: app-prod
	$(NPX) cap open ios

IOS_ARCHIVE := $(FRONTEND)/build/Zaggle.xcarchive
# Every upload to App Store Connect needs a higher build number, so it's the
# build time (yyyymmddHHMM). VERSION is what players see; bump it per release:
#   make ios-archive VERSION=1.2
VERSION ?= 1.1
BUILD_NUMBER ?= $(shell date +%Y%m%d%H%M)
ios-archive: app-prod
	@rm -rf $(IOS_ARCHIVE)
	cd $(FRONTEND)/ios/App && xcodebuild -project App.xcodeproj -scheme App -configuration Release \
		-destination 'generic/platform=iOS' -archivePath ../../build/Zaggle.xcarchive \
		MARKETING_VERSION=$(VERSION) CURRENT_PROJECT_VERSION=$(BUILD_NUMBER) \
		-allowProvisioningUpdates archive
	@$(MAKE) --no-print-directory verify-ios
	@open $(IOS_ARCHIVE)
	@echo "Archive: $(IOS_ARCHIVE)  →  in Xcode Organizer: Distribute App → App Store Connect → Upload"

# Preflight before uploading to App Store Connect (from va-vino): no simulator
# (x86_64) slices in embedded frameworks, and the export compliance key set.
# Zaggle uses only the OS's HTTPS, so ITSAppUsesNonExemptEncryption=false is
# the truthful declaration. If you ever add your own encryption, change it.
verify-ios:
	@python3 dictionary/build_dictionary.py --check
	@app_path="$(IOS_ARCHIVE)/Products/Applications/App.app"; \
	if [ ! -d "$$app_path" ]; then echo "No archive at $$app_path. Run 'make ios-archive' first."; exit 1; fi; \
	fail=0; \
	echo "Checking binaries for non-arm64 slices..."; \
	for bin in "$$app_path/App" "$$app_path"/Frameworks/*.framework/*; do \
		[ -f "$$bin" ] || continue; file "$$bin" | grep -q "Mach-O" || continue; \
		archs=$$(lipo -archs "$$bin" 2>/dev/null); \
		case "$$archs" in *x86_64*|*i386*) echo "  REJECT  $$(basename $$bin) -> $$archs"; fail=1;; \
		*) echo "  ok      $$(basename $$bin) -> $$archs";; esac; \
	done; \
	plist="$$app_path/Info.plist"; \
	enc=$$(/usr/libexec/PlistBuddy -c "Print :ITSAppUsesNonExemptEncryption" "$$plist" 2>/dev/null); \
	bid=$$(/usr/libexec/PlistBuddy -c "Print :CFBundleIdentifier" "$$plist" 2>/dev/null); \
	echo ""; echo "Bundle id: $$bid"; \
	if [ "$$enc" = "false" ]; then echo "  ok      export compliance: exempt (standard HTTPS only)"; \
	else echo "  REJECT  ITSAppUsesNonExemptEncryption missing or not false"; fail=1; fi; \
	grep -q "capacitor://localhost\|NEXT_PUBLIC" "$$app_path/public/index.html" 2>/dev/null || true; \
	if grep -rqs "127.0.0.1:55321\|10.0.2.2" "$$app_path/public"; then \
		echo "  REJECT  bundle contains a local Supabase URL - rebuild with 'make ios-archive'"; fail=1; \
	else echo "  ok      no local URLs in the bundled web app"; fi; \
	if [ -f "$$app_path/PrivacyInfo.xcprivacy" ]; then echo "  ok      privacy manifest included"; \
	else echo "  REJECT  PrivacyInfo.xcprivacy missing from the app"; fail=1; fi; \
	for asset in curated_dictionary.json SCOWL-LICENSE.txt; do \
		if cmp -s "dictionary/$$asset" "$$app_path/public/$$asset"; then echo "  ok      $$asset matches"; \
		else echo "  REJECT  $$asset missing or outdated - rebuild with 'make ios-archive'"; fail=1; fi; \
	done; \
	cap=$$(/usr/libexec/PlistBuddy -c "Print :UIRequiredDeviceCapabilities:0" "$$plist" 2>/dev/null); \
	if [ "$$cap" = "arm64" ]; then echo "  ok      requires arm64"; \
	else echo "  REJECT  UIRequiredDeviceCapabilities should be arm64 (is: $$cap)"; fail=1; fi; \
	ver=$$(/usr/libexec/PlistBuddy -c "Print :CFBundleShortVersionString" "$$plist" 2>/dev/null); \
	build=$$(/usr/libexec/PlistBuddy -c "Print :CFBundleVersion" "$$plist" 2>/dev/null); \
	echo "  info    version $$ver (build $$build)"; \
	for p in terms privacy support; do \
		if [ -e "$$app_path/public/$$p.html" ] || [ -e "$$app_path/public/$$p/index.html" ]; then echo "  ok      /$$p page bundled"; \
		else echo "  REJECT  /$$p page missing from the bundle"; fail=1; fi; \
	done; \
	echo ""; \
	if [ "$$fail" = "1" ]; then echo "FAILED - do not upload."; exit 1; fi; \
	echo "Preflight passed."

# Signed Play Store bundle. The upload keystore lives outside the repo:
#   keytool -genkey -v -keystore ~/.zaggle/upload-keystore.jks -alias upload -keyalg RSA -keysize 2048 -validity 10000
ANDROID_KEYSTORE ?= $(HOME)/.zaggle/upload-keystore.jks
android-prod: check-android app-prod
	@[ -f "$(ANDROID_KEYSTORE)" ] || { echo "No upload keystore at $(ANDROID_KEYSTORE). Recover it: make android-keystore-restore (first time: see the comment above android-prod)."; exit 1; }
	cd $(FRONTEND)/android && \
		ZAGGLE_KEYSTORE_FILE="$(ANDROID_KEYSTORE)" ZAGGLE_KEY_ALIAS=upload \
		ZAGGLE_KEYSTORE_PASSWORD="$$(pass show $(PASS_PREFIX)/android-keystore-password | head -1)" \
		ZAGGLE_KEY_PASSWORD="$$(pass show $(PASS_PREFIX)/android-key-password | head -1)" \
		./gradlew bundleRelease
	@echo "Bundle: $(FRONTEND)/android/app/build/outputs/bundle/release/app-release.aab"

# Recover the upload keystore from its copy in pass. Never overwrites an existing one.
android-keystore-restore:
	@ks="$(ANDROID_KEYSTORE)"; \
	[ ! -e "$$ks" ] || { echo "Keystore already exists at $$ks - nothing to restore."; exit 0; }; \
	umask 077; mkdir -p "$$(dirname "$$ks")"; \
	data="$$(pass show $(PASS_PREFIX)/android-keystore-b64)" && [ -n "$$data" ] || { echo "Could not read $(PASS_PREFIX)/android-keystore-b64 from pass."; exit 1; }; \
	printf '%s\n' "$$data" | base64 -d > "$$ks.tmp" && [ -s "$$ks.tmp" ] && mv "$$ks.tmp" "$$ks" || { rm -f "$$ks.tmp"; echo "The copy in pass is not a valid keystore."; exit 1; }; \
	chmod 600 "$$ks"; echo "Restored $$ks"

# ============================================================
# PRODUCTION · SUPABASE
# ============================================================

REF ?=
link:
	@[ -n "$(REF)" ] || { echo "Usage: make link REF=<project-ref>  (from the Supabase dashboard URL)"; exit 1; }
	supabase link --project-ref $(REF)

# The CLI's session login can fail with "permission denied to alter role";
# passing the database password directly sidesteps that (from va-vino).
db-push-prod:
	@db_pass="$$(pass show $(PASS_PREFIX)/supabase-db-password 2>/dev/null | head -1)"; \
	[ -n "$$db_pass" ] || { echo "Missing $(PASS_PREFIX)/supabase-db-password in pass."; exit 1; }; \
	echo "Pushing migrations to production..."; \
	SUPABASE_DB_PASSWORD="$$db_pass" supabase db push

# Each function checks the caller's token itself (or the cron secret), so the gateway check is off.
functions-deploy:
	supabase functions deploy delete-account --no-verify-jwt
	supabase functions deploy daily-challenge --no-verify-jwt
	supabase functions deploy ai-keys --no-verify-jwt
	supabase functions deploy daily-play --no-verify-jwt
	supabase functions deploy room-play --no-verify-jwt
	supabase functions deploy store --no-verify-jwt
	supabase functions deploy notify --no-verify-jwt
	supabase functions deploy avatar-generate --no-verify-jwt
	@echo "Done. Check secrets with: supabase secrets list"

secrets-prod:
	@# Every entry is optional: AI keys can live in the admin panel instead, and
	@# push for a platform stays off until its keys are set.
	@set_from_pass() { v="$$(pass show $(PASS_PREFIX)/$$2 2>/dev/null)"; \
	  if [ -n "$$v" ]; then supabase secrets set "$$1=$$v" >/dev/null && echo "  set $$1"; \
	  else echo "  skip $$1 (no $(PASS_PREFIX)/$$2)"; fi; }; \
	echo "Setting Edge Function secrets on the linked project:"; \
	set_from_pass ANTHROPIC_API_KEY anthropic-api-key; \
	set_from_pass OPENAI_API_KEY openai-api-key; \
	set_from_pass APNS_KEY apns-key-p8; \
	set_from_pass APNS_KEY_ID apns-key-id; \
	set_from_pass FCM_SERVICE_ACCOUNT fcm-service-account; \
	supabase secrets set APNS_TEAM_ID=T654YTLX6K APNS_BUNDLE_ID=com.tek19.zaggle >/dev/null && echo "  set APNS_TEAM_ID, APNS_BUNDLE_ID"

# Character store. Each entry is optional; a store without its keys can't sell.
#   pass insert zaggle/prod/stripe-secret-key             # sk_live_... or rk_live_...
#   pass insert -m zaggle/prod/apple-iap-key-p8           # App Store Connect > Integrations > In-App Purchase
#   pass insert zaggle/prod/apple-iap-key-id
#   pass insert zaggle/prod/apple-iap-issuer-id
#   pass insert -m zaggle/prod/google-play-service-account  # JSON with Play Console order access
PROD_SITE_URL ?= https://zaggle.io
store-secrets-prod:
	@put() { v="$$(pass show $(PASS_PREFIX)/$$2 2>/dev/null)"; \
	  if [ -n "$$v" ]; then supabase secrets set "$$1=$$v" >/dev/null && echo "  set $$1"; \
	  else echo "  skip $$1 (no $(PASS_PREFIX)/$$2)"; fi; }; \
	echo "Setting character store secrets on the linked project:"; \
	put STRIPE_SECRET_KEY stripe-secret-key; \
	put APPLE_IAP_KEY apple-iap-key-p8; \
	put APPLE_IAP_KEY_ID apple-iap-key-id; \
	put APPLE_IAP_ISSUER_ID apple-iap-issuer-id; \
	put GOOGLE_PLAY_SERVICE_ACCOUNT google-play-service-account; \
	supabase secrets set SITE_URL=$(PROD_SITE_URL) >/dev/null && echo "  set SITE_URL=$(PROD_SITE_URL)"

admin-grant-prod:
	@[ -n "$(PHONE)" ] || { echo "Usage: make admin-grant-prod PHONE=+1... (sign in with that number in the app first)"; exit 1; }
	@db_pass="$$(pass show $(PASS_PREFIX)/supabase-db-password 2>/dev/null | head -1)"; \
	[ -n "$$db_pass" ] || { echo "Missing $(PASS_PREFIX)/supabase-db-password in pass."; exit 1; }; \
	digits=$$(echo "$(PHONE)" | tr -cd '0-9'); \
	SUPABASE_DB_PASSWORD="$$db_pass" supabase db query --linked \
	  "insert into public.admins (user_id) select id from auth.users where phone = '$$digits' on conflict do nothing;" \
	  && echo "Admin granted to $(PHONE) (if that number has signed in)."

# The number reviewers sign in with. It must match a test number (with a fixed
# code) in Supabase → Authentication → Phone. The app_review_account flag then
# turns that account on and off from the admin panel.
review-account-prod:
	@digits=$$(echo "$(PHONE)" | tr -cd '0-9'); \
	case "$$digits" in 1555555????) ;; *) echo "Usage: make review-account-prod PHONE=+1555555XXXX (a made-up 555 number, never a real one)"; exit 1;; esac; \
	db_pass="$$(pass show $(PASS_PREFIX)/supabase-db-password 2>/dev/null | head -1)"; \
	[ -n "$$db_pass" ] || { echo "Missing $(PASS_PREFIX)/supabase-db-password in pass."; exit 1; }; \
	SUPABASE_DB_PASSWORD="$$db_pass" supabase db query --linked \
	  "DELETE FROM vault.secrets WHERE name = 'zaggle_review_phone'; \
	   SELECT vault.create_secret('$$digits', 'zaggle_review_phone'); \
	   SELECT public._sync_review_account();" >/dev/null \
	  && echo "Review number set. Turn on app_review_account in the admin panel before you submit."

# Production 4am drop: shared secret in pass, set on the function and in Vault.
#   pass generate -n zaggle/prod/cron-secret 32    (one time)
cron-setup-prod:
	@secret="$$(pass show $(PASS_PREFIX)/cron-secret 2>/dev/null | head -1)"; 	url="$$(pass show $(PASS_PREFIX)/supabase-url 2>/dev/null | head -1)"; 	db_pass="$$(pass show $(PASS_PREFIX)/supabase-db-password 2>/dev/null | head -1)"; 	[ -n "$$secret" ] || { echo "Missing $(PASS_PREFIX)/cron-secret. Create it: pass generate -n $(PASS_PREFIX)/cron-secret 32"; exit 1; }; 	[ -n "$$url" ] && [ -n "$$db_pass" ] || { echo "Missing supabase-url or supabase-db-password in pass."; exit 1; }; 	supabase secrets set CRON_SECRET="$$secret" >/dev/null && 	SUPABASE_DB_PASSWORD="$$db_pass" supabase db query --linked 	  "DELETE FROM vault.secrets WHERE name IN ('zaggle_functions_url','zaggle_cron_secret'); 	   SELECT vault.create_secret('$$url/functions/v1', 'zaggle_functions_url'); 	   SELECT vault.create_secret('$$secret', 'zaggle_cron_secret');" >/dev/null && 	echo "Production 4am drop wired → $$url/functions/v1/daily-challenge"

# ============================================================
# UTILITIES
# ============================================================

# Edit frontend/assets/icon.svg or splash.svg, then run this.
icons:
	@command -v rsvg-convert >/dev/null 2>&1 || { echo "Install librsvg: brew install librsvg"; exit 1; }
	rsvg-convert -w 1024 -h 1024 $(FRONTEND)/assets/icon.svg -o $(FRONTEND)/assets/icon-only.png
	rsvg-convert -w 2732 -h 2732 $(FRONTEND)/assets/splash.svg -o $(FRONTEND)/assets/splash.png
	cp $(FRONTEND)/assets/splash.png $(FRONTEND)/assets/splash-dark.png
	python3 tools/build_favicon.py $(FRONTEND)/assets/favicon.svg $(FRONTEND)/public/favicon.ico
	cp $(FRONTEND)/assets/favicon.svg $(FRONTEND)/public/favicon.svg
	for s in 180 192 512; do rsvg-convert -w $$s -h $$s $(FRONTEND)/assets/icon.svg -o $(FRONTEND)/public/icon-$$s.png; done
	$(NPX) capacitor-assets generate --ios --android --iconBackgroundColor '#0B0B12' --iconBackgroundColorDark '#0B0B12' \
		--splashBackgroundColor '#0B0B12' --splashBackgroundColorDark '#0B0B12'

characters:
	PYTHONDONTWRITEBYTECODE=1 python3 -W ignore tools/character-art/build.py

clean:
	$(COMPOSE) down --rmi local --volumes
	rm -rf $(FRONTEND)/.next $(FRONTEND)/out $(FRONTEND)/build
