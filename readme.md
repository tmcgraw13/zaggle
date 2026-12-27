# Zaggle

Fast multiplayer word game: spell words from seven tiles before the clock runs
out. Runs on the web and as iOS and Android apps.

- **Frontend:** Next.js + PixiJS in `frontend/`, shipped to the stores through Capacitor.
- **Backend:** Supabase (`supabase/`): accounts, the database, and Edge Functions
  that score every word (`daily-play` for the daily challenge, `room-play` for
  live rooms). Live rooms update over Supabase Realtime.
- **Dictionary:** [SCOWLv2](dictionary/README.md), copyright 2000–2026 by Kevin
  Atkinson. See the [word list license](dictionary/SCOWL-LICENSE.txt).
  Rebuild with `python3 dictionary/build_dictionary.py`.

## Getting started

```bash
make setup   # install dependencies, start Supabase, write local env files
make start   # Supabase + the web app at http://localhost:3000
make help    # everything else
```

Sign in locally with `(555) 555-0100` and code `123456`.

More: [CLAUDE.md](CLAUDE.md) (how the project fits together),
[docs/DEPLOY.md](docs/DEPLOY.md) (going to production).

Project tracking: [Google Sheets](https://docs.google.com/spreadsheets/d/1deUNmX3e9dHAxLaaXDsRY5MYcDtu5b-gI8qKmDXvWy0/edit?usp=sharing)
