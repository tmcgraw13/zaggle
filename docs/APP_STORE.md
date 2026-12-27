# App Store listing: Zaggle

Copy and answers for App Store Connect. Keep the privacy answers in step with
`frontend/ios/App/App/PrivacyInfo.xcprivacy` and the `/privacy` page.

## App information

| Field | Value |
|---|---|
| Name | Zaggle |
| Subtitle (30) | Fast word game with friends |
| Bundle ID | com.tek19.zaggle |
| SKU | zaggle-ios |
| Primary category | Games → Word |
| Secondary category | Games → Puzzle |
| Content rights | Does not use third-party content |
| Privacy policy URL | https://zaggle.io/privacy |
| Support URL | https://zaggle.io/support |
| Marketing URL (optional) | https://zaggle.io |
| Copyright | 2026 Tek19 |

## Description (4000 max)

```
Seven letters. Sixty seconds. How many words can you find?

Zaggle is a fast, colorful word game. Drag tiles to spell words, chain them
quickly for combo bonuses, and squeeze every point out of your rack before the
clock runs out.

DAILY CHALLENGE
• A fresh challenge every morning at 4am Eastern, the same letters for everyone
• One run per day: play whenever it suits you
• See how you stack up against your friends and the whole world

FRIENDS AND LEADERBOARDS
• Add friends by username or phone number
• Daily and weekly leaderboards, plus a friends-only ranking
• Build a streak, rack up daily and weekly wins, and nudge friends who haven't played yet

PLAY LIVE
• Start a room and share the code, and race friends in real time
• Keep score: your win rate and head-to-head record against every rival

COLLECT CHARACTERS
• Pick your character, and unlock limited-edition ones in the store

Your phone number is only used to sign you in and is never shown to other
players.
```

## Promotional text (170, can change without review)

```
Today's challenge is live. Find more words than your friends before the clock runs out.
```

## Keywords (100, comma separated, no spaces)

```
word,game,puzzle,spelling,anagram,daily,challenge,friends,letters,scrabble,vocabulary,brain,multiplayer
```

Apple may object to another product's trademark in keywords. If review flags
it, drop `scrabble`.

## Age rating questionnaire

- Violence, sexual content, profanity, horror, drugs, gambling: **None**
- Contests: **None**
- Unrestricted web access: **No**
- User-generated content: **Yes** (player names). The answer to "can users
  report and block" is **yes**.
- Messaging and chat: **No** (nudges are fixed messages)
- Result: **4+** under the current scheme. If it comes out 9+ or 12+ because
  of the user-generated content, that's fine.

## App privacy ("nutrition label")

Tracking: **No**. Every type below is **linked to the user**, **not used for
tracking**, purpose **App Functionality**. User ID, Gameplay Content and Product Interaction also support **Analytics** for aggregate participation and retention counts.

| Category | Data type | Why |
|---|---|---|
| Contact Info | Phone Number | Sign-in code |
| Identifiers | User ID | Account, username |
| Identifiers | Device ID | Push notification token |
| User Content | Other User Content | Display name shown to other players; custom avatar requests (the description may be sent to OpenAI to draw the avatar) |
| User Content | Gameplay Content | Words, opening tiles, scores, shared streaks, weekly records, wins, results of live duels |
| Usage Data | Product Interaction | App opens and game finishes |
| Purchases | Purchase History | Owned characters |

Not collected: location, contacts, email, health, browsing, ads data or crash data.

## Export compliance

Uses only Apple's standard HTTPS. `ITSAppUsesNonExemptEncryption = false` is
already in Info.plist, so App Store Connect won't ask.

## App Review information

- **Sign-in required:** yes. Give review a test phone number with a fixed code
  (Supabase → Authentication → Phone → Test phone numbers, see DEPLOY.md
  step 3). Don't put real numbers here.
- **Notes for the reviewer:**

```
Zaggle signs in with a phone number and a one-time SMS code. Use the test
number and code above; no SMS is sent for it.

To try the main features:
1. Tap Daily Challenge and play a 60-second run.
2. Open the trophy icon to see daily, weekly and friends leaderboards.
3. Open the friends icon to add a friend by username (try "zaggle_demo").

User-generated content: display names and usernames are filtered on save.
Tap any player who isn't a friend on the Today or This week leaderboard, then
"Report" to report or block them. For friends, tap their name on the Friends page. Reports are reviewed in our admin tools, where we can reset a
name or ban the account. Players accept the Terms (zero tolerance for
objectionable content) at sign-in.

Account deletion: account menu (top right) > Delete account.
```

If you mention a demo friend like `zaggle_demo`, create it on production first
with a clean name and a score, so the reviewer sees populated leaderboards.

## Screenshots

Required: 6.9" iPhone (1320 × 2868 or 1290 × 2796). Apple scales these down
for smaller phones. The app is iPhone-only, so iPad screenshots aren't needed.
Suggested five: home with the daily card, a run in progress, results with
friends, weekly leaderboard, characters.

Grab them from the simulator (iPhone 17 Pro Max): `make ios-local`, then
File → Save Screen (⌘S).
