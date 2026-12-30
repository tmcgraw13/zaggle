# Zaggle - Claude Code Instructions

Fast multiplayer word game. Next.js + PixiJS frontend (also shipped as iOS and
Android apps through Capacitor), Supabase for everything server-side: accounts,
the database, Edge Functions that score every word, and Realtime for live rooms.

## Use Make Commands
Always use a `make` target when one exists. Don't run raw `supabase`, `npx cap`,
`xcodebuild` or `docker compose` commands when a target covers it. `make help`
lists everything.

Targets are grouped by environment: **local** targets use Docker Compose and the
Supabase CLI stack on localhost and never read the `pass` store; **production**
targets load credentials from `pass` (`zaggle/prod/...`) and refuse to build
against a localhost URL.

| Category | Command | What it does |
|---|---|---|
| **Setup** | `make setup` | Install deps, start Supabase, write local env files |
| **Local · Run** | `make start` | Supabase + web (http://localhost:3000) |
| | `make stop` | Stop the web app |
| **Local · Supabase** | `make db-start` / `make db-stop` | Start / stop local Supabase (Studio: http://127.0.0.1:55323) |
| | `make migrate` | Apply pending migrations (safe) |
| | `make env-local` | Write `frontend/.env.development.local` from the running stack |
| | `make admin-grant PHONE=+15555550100` | Make a local player admin |
| | `make cron-setup` / `make drop-now` | Wire / trigger the daily-challenge drop (hourly, creates letters at 4am) (and hourly reminders) |
| **Local · Apps** | `make ios-local` / `make android-local` | Run the app in the simulator / emulator against local services |
| **Production** | `make creds-show` | Show what a prod build would use (masked) |
| | `make ios-prod` / `make ios-archive` | Build with prod creds, open Xcode / archive, preflight and open in Organizer |
| | `make verify-ios` | Run the archive's preflight again (`ios-archive` already does) |
| | `make android-prod` | Signed Play Store bundle |
| | `make db-push-prod` | Push migrations to production |
| | `make functions-deploy` | Deploy Edge Functions |
| | `make secrets-prod` / `make cron-setup-prod` | Set function secrets (AI, APNs, FCM) / wire the prod 4am drop |
| **Utilities** | `make icons` | Regenerate app icons + splash from `frontend/assets/*.svg` |

Local test sign-in: phone `(555) 555-0100` (also `-0101`, `-0102`), code `123456`.

## Database Migrations
- Migrations live in `supabase/migrations/`, timestamped, forward-only.
- **Local:** `make migrate`. **Production:** `make db-push-prod`, only after verifying locally.
- Never edit a migration that has been applied; add a new one.
- Supabase grants every table to `authenticated` by default. When you need
  column-level grants, `REVOKE ALL` first (see `..._lock_ai_key_columns.sql`).

## Treat Local Like Production
Write migrations and code that work on an existing database with real data.
`supabase db reset` is a last resort. If something only works after a reset,
the migration is broken: fix it.

## Accounts and Privacy
- Sign-in is phone number + SMS code only (Supabase Auth). The phone number
  stays in `auth.users`; never copy it into public tables or show it to other players.
- Account deletion (required by Apple and Google) is the `delete-account` Edge Function.
- Player names are moderated (App Store guideline 1.2): a trigger checks
  `display_name` and `username` against `public.blocked_name_terms`; players can
  report and block (`report_player`, `block_player`); admins act on reports with
  `admin_moderate`. New lists of players must hide `public._hidden_from(me, user)`
  rows (banned or blocked), as `leaderboard()` does.
- Legal pages live in the app at `/terms`, `/privacy`, `/support`. Update
  `/privacy`, `PrivacyInfo.xcprivacy` and `docs/APP_STORE.md` together when you
  start collecting something new.

## AI (Claude and OpenAI)
- Every AI call goes through an Edge Function, never the app, and is logged
  to `public.ai_usage` with tokens, cost and the key used.
- `public.get_ai_config(feature)` decides whether a call may happen and with which
  provider, key and model: the `ai_enabled` flag, the feature's own switch, and the
  key's switch must all be on, and the model's provider must match the key's.
  Keys live in Supabase Vault; only the service role can read them.
- Models and prices live in `public.ai_models` (admins add OpenAI models there);
  costs are computed from that table, not hardcoded.
- New AI features: add a row to `public.ai_features` in a migration and call
  `get_ai_config` with that feature name.
- The daily challenge makes at most three AI calls per drop: if the review finds no
  letter set good enough, `daily-challenge` draws new ones and reviews again. The drop
  runs hourly but only acts when the day's letters don't exist yet.

- Game rooms use the same review (`_shared/review.ts`, feature `game_room_review`): the host's
  app calls `room-play` `prepare` once a second player is in the room (and between rounds), and the result waits in `public.room_letters`.
  Starting a round never waits for the AI. Calls are capped per host and per day in `room-play`.

- Custom avatars: admins draw them in the dashboard (`avatar-generate`, feature `avatar_generation`).
  The AI writes drawing instructions, never code; `_shared/pixelart.ts` draws them with the same
  shapes as `tools/character-art/draw.py`, and `_shared/character_examples.ts` holds real characters
  it copies the style from. A new avatar starts from the closest of those characters and the AI sends
  only what's different (`applyEdit`), so to improve a kind of avatar, add a good character there. The
  dashboard then calls `check` up to 4 times: a quick look by a call that isn't told what it is, then
  fixes, which are kept only if a side-by-side judge doesn't prefer the old version. The prompts are in
  `avatar-generate/prompt.ts`. Only the description is sent. Drafts stay in `public.avatar_drafts`
  until an admin assigns one.

## Flags and Notifications
- Players read `public.feature_flags`; only admins change them. Gate new
  player-facing features behind a flag (`useFlags()` in the app).
- Push goes through the `notify` Edge Function: APNs directly for iOS, FCM for
  Android. Device tokens live in `public.push_tokens` (service role only).
- Announcements (Alerts tab) go through `notify` `announce` and `claim_announcement`, once per id. Their taps open
  pages listed in `public.announcements`' check. Never link to the stores inside the apps (Apple rejects mentions of
  Google Play): `/get-app` and `AppPopup` check `isNativeApp()`.
- Deployment steps: `docs/DEPLOY.md`.

## Rooms and the App Build
- Browser icons live in `frontend/public/`, not `src/app/`: Next caches `app/favicon.ico` in its build
  and keeps serving the old one. `make icons` writes them; bump `?v=` in `layout.tsx` when they change.
- Live rooms run on Supabase: lobby RPCs (`create_room`, `join_room`,
  `room_state`, ...), the `room-play` Edge Function for starting rounds and
  scoring, and a private Realtime channel `room:ABCD` that says "changed"
  after every write (the app then re-reads `room_state`). Everyone in a round
  draws from the same letter sequence. Scoring rules are shared with the daily
  challenge in `supabase/functions/_shared/game.ts`, and mirrored in
  `frontend/src/lib/gameRules.ts` so words score instantly on screen. The server's answer
  wins, but change both files together or players will see corrections mid-round.
- Friends are invited to rooms through `notify` (`room_invite`, one friend or all), which calls
  `claim_room_invites`; they hear about it from a push and the bell (`public.notifications`, channel `notifications:<user id>`,
  `BellButton`). The channel `invites:<user id>` is only for app versions from before the bell. Flag: `room_invites`.
- Sound effects are lists of notes in `frontend/src/services/soundService.ts`. Browsers and Android play them with
  Web Audio; the iPhone app plays them in `ios/App/App/GameSoundPlugin.swift`, because iOS mutes Web Audio in
  silent mode. A new sound needs only the TypeScript, but change how a note is played in both.
- Every round in every room gets a brand-new letter sequence, made when it starts.
- Wildcards are `_` in hands and lowercase letters in stored words (`CaT`); they score 0.
- Badges are awarded by the database (`public.player_badges`); their names and icons are
  in `frontend/src/lib/badges.ts`.
- The word list is built by `python3 dictionary/build_dictionary.py`, which
  writes the app's and the functions' copies; never edit those by hand.
- Rooms are `/room?code=ABCD` (not `/room/ABCD`) so the app can be a static
  export. The web server redirects old links.
- `NEXT_OUTPUT=export` builds the static app bundle; the Makefile sets it.
- Inside the app the page runs from `capacitor://localhost` (iOS) or
  `https://localhost` (Android), so never derive server URLs from
  `window.location` there. Use the build-time env vars.
