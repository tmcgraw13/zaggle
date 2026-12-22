# Deploying Zaggle

The checklist for getting Zaggle onto the App Store and Google Play. Work
through it top to bottom. Steps marked ⏳ take days to come back, so start
those first.

## 0. Decide: live games at launch?

The daily challenge, friends, leaderboards, push and the admin panel all run
on Supabase. **Live rooms ("New Game" / "Join Game") also need the Flask game
server, hosted over HTTPS.** Release apps refuse plain `http://`.

- **Simplest launch:** turn the `live_games` flag off in the admin panel. The
  app is then Supabase-only and there's no game server to host.
- **With live games:** host `backend/` behind HTTPS (and WSS for Socket.IO),
  then build with `make ios-prod PROD_SERVER_URL=https://...`.

## 1. Accounts to open ⏳

| What | Why | Notes |
|---|---|---|
| Apple Developer | App Store, push | Team `T654YTLX6K` already set up |
| Google Play Console | Play Store | One-time fee. New personal accounts must run a **closed test (12+ testers, 14 days)** before going to production. Start early. |
| Supabase project | Database, sign-in, functions | Free projects pause when idle; use Pro for production. |
| Twilio | Sign-in texts | ⏳ US texting needs A2P 10DLC or toll-free verification. This can take 1–3 weeks. |
| Firebase project | Android push | Free |

## 2. Credentials in `pass`

Production targets read everything from `pass` (`zaggle/prod/...`):

```sh
pass insert zaggle/prod/supabase-url            # https://<ref>.supabase.co
pass insert zaggle/prod/supabase-anon-key       # publishable key
pass insert zaggle/prod/supabase-db-password
pass generate -n zaggle/prod/cron-secret 32
pass insert zaggle/prod/android-keystore-password
pass insert zaggle/prod/android-key-password
# optional: AI keys can be added in the admin panel instead
pass insert zaggle/prod/anthropic-api-key
pass insert zaggle/prod/openai-api-key
# push (step 5)
pass insert -m zaggle/prod/apns-key-p8          # paste the whole .p8 file
pass insert zaggle/prod/apns-key-id             # the key's 10-character ID
pass insert -m zaggle/prod/fcm-service-account  # paste the service account JSON
```

Check what a build would use with `make creds-show`.

## 3. Supabase (production)

```sh
make link REF=<project-ref>
make db-push-prod        # all migrations
make functions-deploy    # delete-account, daily-challenge, ai-keys, daily-play, notify
make secrets-prod        # AI keys + push keys from pass (each one optional)
make cron-setup-prod     # 4am drop + hourly reminders
```

In the Supabase dashboard:

- **Authentication → Providers → Phone:** turn it on, choose Twilio and paste
  the Account SID, Messaging Service SID and Auth Token. Leave email sign-up off.
- **Authentication → Providers → Phone → Test numbers:** add one number with
  a fixed code for **App Review** (Apple and Google reviewers can't receive
  your texts). Put it in the review notes for each store.
- **Authentication → Rate limits:** keep SMS limits low (cost control).

## 4. First admin + AI

1. Sign in once in the app (or on the web) with your real number.
2. `make admin-grant-prod PHONE=+1...`
3. In **Admin → AI keys**, add your Anthropic and/or OpenAI key. Each key is
   tested as soon as it's saved (free: it lists the provider's models, so no
   tokens are billed).
4. For OpenAI, add the model under **AI models & prices** first. Use the exact
   model ID and the prices from your OpenAI account.
5. In **AI features**, choose the key and model for the daily challenge review.
6. Turn on **ai_enabled**. The next 4am drop makes the day's single AI call.
   Check **Daily challenge** in the panel the next morning.

## 5. Push notifications

**iOS (APNs, no Firebase needed):**

1. Apple Developer → Certificates, IDs & Profiles → **Keys** → create a key
   with *Apple Push Notifications service*. Download the `.p8` (you can only
   download it once) and note the Key ID.
2. Save both in `pass` (step 2), then run `make secrets-prod`.
3. The app already has the Push entitlement (`App.entitlements`). Xcode's
   automatic signing adds Push to the App ID on the next build.

**Android (FCM):**

1. Firebase console → add an Android app with package `com.tek19.zaggle` and
   download `google-services.json` to `frontend/android/app/`. The Gradle
   build applies it automatically when the file is there.
2. Project settings → Service accounts → **Generate new private key**. Save the
   JSON in `pass` (step 2), then run `make secrets-prod`.

**Then** turn on `daily_reminders` and `nudges` in the admin panel. Players
are asked for permission right after their first daily run ("Remind me when
new letters drop"). Reminders go out at 9am in each player's own time zone,
only if they haven't played yet.

## 6. Store listings

Both stores need:

- **A privacy policy URL** (required) and a support URL.
- **Privacy answers:** phone number (sign-in, linked to the account), name and
  username (shown to friends and on leaderboards), gameplay scores, device push
  token. No tracking or ads.
- **Account deletion:** already in the app (Account → Delete account).
- **Review sign-in:** the test number from step 3.

**iOS:**

```sh
make ios-prod       # build with prod creds, opens Xcode
make verify-ios     # preflight
make ios-archive    # archive → upload to App Store Connect → TestFlight
```

**Android:**

```sh
# one time: create the upload keystore
keytool -genkey -v -keystore ~/.zaggle/upload-keystore.jks -alias upload \
  -keyalg RSA -keysize 2048 -validity 10000
make android-prod   # signed .aab → upload to Play Console (closed test first)
```

## 7. Before you submit

- [ ] Sign up on a real phone with a real number (real SMS through Twilio).
- [ ] Play a daily run on iOS and Android, and check the leaderboards.
- [ ] Add a friend by username and by phone, accept, nudge, and receive the push.
- [ ] Get a 9am reminder (or temporarily test with a reminder hour near now).
- [ ] Delete a test account from the app.
- [ ] `live_games` is set the way you decided in step 0.
- [ ] Names and usernames are moderated (see below).

### Known gap: user-generated names

Display names and usernames are visible to other players (friends lists and
the global leaderboards). Apple's guideline 1.2 expects apps with
user-generated content to filter objectionable content and to let players
report and block others. That isn't built yet: plan a name filter, a report
button and an admin "rename / ban" action before submitting.
