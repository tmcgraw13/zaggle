# Deploying Zaggle

The checklist for getting Zaggle onto the App Store and Google Play. Work
through it top to bottom. Steps marked ⏳ take days to come back, so start
those first.

## 0. Decide: live games at launch?

Everything runs on Supabase, live rooms included (the `room-play` function and
Realtime), so there's no game server to host. The `live_games` flag turns
"New Game" / "Join Game" on or off without a new app build. Try a room on two
real phones before launch; if it isn't ready, launch with the flag off.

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

For a [word list change](../dictionary/README.md), run
`python3 dictionary/build_dictionary.py --check` first. Release the web and
mobile builds from the same revision as the functions. The daily challenge
generator and both scoring functions bundle the dictionary independently.

```sh
make link REF=<project-ref>
make db-push-prod        # all migrations
make functions-deploy    # includes daily-challenge, daily-play and room-play
make secrets-prod        # AI keys + push keys from pass (each one optional)
make cron-setup-prod     # daily letters + hourly reminders (required: nothing automatic runs without it)
```

Use the Supabase CLI v2 (`brew install supabase/tap/supabase@2`). v3 rejects
`supabase/config.toml` and points `db push` at the local database by default.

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
3. In **Admin → AI → AI keys**, add your Anthropic and/or OpenAI key. Each key is
   tested as soon as it's saved (free: it lists the provider's models, so no
   tokens are billed).
4. For OpenAI, add the model under **AI models & prices** first. Use the exact
   model ID and the prices from your OpenAI account.
5. In **AI features**, choose the key and model for the daily and game challenge reviews.
   **Custom avatar drawing** starts off; it needs an OpenAI model (GPT-6 Luna by default).
6. Turn on **ai_enabled**. The next 4am drop reviews the letters (up to three AI calls).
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

**Then** turn on `daily_reminders` and `nudges` in the admin panel. Reminders go out at 9am in each player's own time zone,
only if they haven't played yet.

Friend requests (`friend_request_push`) and game room challenges (`room_invites`) are on by
default. Friend request pushes are sent by a database trigger, which needs `make cron-setup-prod`.
The app asks for permission once, as soon as a player is signed in (`PushPrompt`). After that,
players can turn notifications on or off under Account in their profile.

`streak_reminders` is a separate flag, sent by the same hourly job: a warning
to players whose streak of 2+ days is about to end, at 8pm their time (or three
hours before the 4am Eastern drop where that falls in the afternoon or evening).
Test it on a real phone before turning it on.

`avatar_pushes` is off by default and uses the same hourly job, between 10am and 8pm the player's
time: it tells players a custom avatar is ready if they haven't worn it, and offers one (once) to
players after two days if they never asked. The offer also goes in the bell (`avatar-offers`
database cron job), so web players see it. Turn it on once the app version that opens
`/?profile=avatar` is out; the first runs reach every player who already qualifies.

The admin panel's Alerts tab holds the switches, wording and timing for every push
(`public.push_messages`) and `push_enabled`, which stops them all. Push the migrations before
deploying `notify`: it reads its wording from that table.

The bell (`notification_center`, on by default; players can't turn it off) keeps everything that is
pushed, on the web too, in the push's own words from the Alerts tab. Daily and streak reminders are
there one at a time, from the same hour as the push, until the player plays or the day ends; the rest
stays for two weeks. A new kind of push needs a place in `public.notifications` as well
(`supabase/tests/bell_matches_push.sql` checks). `push_enabled` stops only pushes, not the bell. Its unread count is the number on the iPhone icon, which
needs the app version that has `AppIconPlugin`. Android launchers count the notifications in the
tray themselves, and some show a dot instead of a number.

**Announcements** (Alerts tab, `public.announcements`): one message to everyone, to players who have
never opened the app, or only to yourself as a test; in the bell, as a push, or both. Web players only
have the bell. Apps from before `my_notifications(p_tz)` don't get announcements in the bell. Apple
allows promotional pushes only to players who opted in to them, so keep pushes to news about the game.

`app_popup` (off by default) offers the app on the website, to visitors and to players without a phone
that gets pushes. It links to the store on a phone and to `/get-app` on a computer, whose QR code
(`frontend/public/get-app-qr.svg`) opens `https://zaggle.io/get-app`. The store links are in `lib/platform.ts`.
Safari on iPhones and iPads shows Apple's own bar instead (Smart App Banner, the `itunes` tag in
`app/layout.tsx`). No flag turns it off, and the simulator can't show it: check it on a real iPhone.

Win tallies and streak flames are behind `wins_and_streaks`, which is on by
default. Wins are recorded by the `record-friend-wins` database cron job, which
the migration sets up; it needs no secrets.

The duel stats page (`/duels`) is behind `duel_stats`, which is on by default.
Database triggers save every game room round to `public.duels` from the moment
the migration runs, whether the flag is on or off; earlier rounds weren't kept.

`new_years_theme` is off by default. Turn it on in the admin panel around New Year's
and off again afterwards; it needs no deploy. The ball, the year, the countdown and
the greeting have their own switches under it, all on by default.

## 6. Store listings

Listing copy, privacy answers, age rating and App Review notes are in
[APP_STORE.md](APP_STORE.md). The privacy policy, terms and support pages are
built into the app and the website: `/privacy`, `/terms`, `/support`.

**iOS:**

```sh
make ios-archive              # prod build + preflight, then opens it in Organizer; VERSION from the Makefile
make ios-archive VERSION=1.2  # Apple closes a version once it is approved: raise it every release
make verify-ios               # the preflight alone: arm64, privacy manifest, no local URLs, legal pages
```

Then in Organizer, on the new archive: **Distribute App** → App Store
Connect → Upload. It shows up in TestFlight after processing (about 15
minutes). `make ios-prod` opens the project in Xcode instead, for running on
your own phone.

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
- [ ] In a room, tap Invite friends and send a letter to all friends. Another phone gets the push, or
      the letter if the app is open; Join brings their character through the portal.
- [ ] Report and block a non-friend from a leaderboard, then reset their name from
      Admin → Players → Player reports.
- [ ] `zaggle@tek19.com` (on the legal pages) receives mail.

### Moderation (App Store guideline 1.2)

Names are visible to other players, so Apple expects filtering, reporting,
blocking and a way to act on reports. All four are in place:

- **Filter:** names and usernames are checked against
  `public.blocked_name_terms` on save. Add a term with
  `insert into blocked_name_terms (term, match) values ('word', 'contains')`
  (`exact` matches whole words only).
- **Report / block:** tap a non-friend on the Today or This week leaderboard, then tap
  Report. For a friend, tap … next to their name on the Friends page, then Report.
  Blocking hides them from your leaderboards and stops requests and nudges.
- **Act:** Admin → Players → Player reports: Dismiss, Reset name (they must pick a new
  one) or Ban (hidden everywhere, can't play the daily challenge).
- **Terms:** players agree to the Terms (zero tolerance for objectionable
  content) at sign-in.

Live rooms show names and characters from players' profiles, so the filter
and bans apply there too, and banned players can't create or join rooms.
