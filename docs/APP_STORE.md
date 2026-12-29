# App Store listing: Zaggle

Copy and answers for App Store Connect. Keep the privacy answers in step with
`frontend/ios/App/App/PrivacyInfo.xcprivacy` and the `/privacy` page.

## App information

| Field | Value |
|---|---|
| Name | Zaggle: Daily Word Battle |
| Subtitle (30) | Fast word game with friends |
| Bundle ID | com.tek19.zaggle |
| SKU | zaggle-ios |
| Primary category | Games → Word |
| Secondary category | Games → Puzzle |
| Content rights | Yes, with the necessary rights. The artwork is our own; see the [SCOWLv2 license](../dictionary/SCOWL-LICENSE.txt) for the word list. |
| Privacy policy URL | https://zaggle.io/privacy |
| Support URL | https://zaggle.io/support |
| Marketing URL (optional) | https://zaggle.io |
| Copyright | 2026 TEK 19, LLC |
| Price | Free |
| Availability | Everywhere except mainland China, which needs AI and security filings |

Before submitting, verify the [dictionary and license](../dictionary/README.md)
in the new build. Rebuild any archives made with the previous word list.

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
• Start a room, invite friends or share the code, and race in real time
• Keep score: your win rate and head-to-head record against every rival

COLLECT CHARACTERS
• Pick the character other players see on leaderboards and in live games

Your phone number is only used to sign you in and is never shown to other
players.
```

Mention limited-edition characters only once `character_store` is on and the
in-app purchases are submitted with the version (see CHARACTER_STORE.md). Likewise,
drop the PLAY LIVE section if `live_games` is off at launch.

## Promotional text (170, can change without review)

```
Today's challenge is live. Find more words than your friends before the clock runs out.
```

## Keywords (100, comma separated, no spaces)

```
word,game,puzzle,spelling,anagram,daily,challenge,friends,letters,vocabulary,brain,multiplayer
```

Don't add `scrabble`: Apple rejects other products' trademarks in keywords
(guideline 2.3.7), and it would put the list over 100 characters.

## Age rating questionnaire

Apple's tiers are now 4+, 9+, 13+, 16+ and 18+. Suggested answers:

- Parental controls, age assurance: **No**
- Unrestricted web access: **No**
- User-generated content: **Yes** (player names, shown to other players)
- Messaging and chat: **No** (nudges and room invitations are fixed messages)
- Social media: **No** (friends and leaderboards, no feed or posts). Read
  Apple's definition on the page before answering; a yes means at least 13+.
- Advertising: **No**
- Shared location, dating and relationships: **No**
- Profanity, horror, drugs, medical, sexual content, violence: **None**
- Weapons: **Infrequent** (the archer and ninja characters)
- Contests: **Frequent** (Apple counts competing for rankings)
- Gambling, simulated gambling, loot boxes: **None / No**
- Result: **13+**, which matches our Terms and privacy policy. Apple won't sell it in
  Afghanistan or Morocco with these answers.

## App privacy ("nutrition label")

Tracking: **No**. Every type below is **linked to the user**, **not used for
tracking**, purpose **App Functionality**. User ID, Gameplay Content and Product Interaction also support **Analytics** for aggregate participation and retention counts.

| Category | Data type | Why |
|---|---|---|
| Contact Info | Phone Number | Sign-in code |
| Contacts | Contacts | Friends list inside Zaggle (Apple counts a social graph here). We never read the phone's address book |
| Identifiers | User ID | Account, username |
| Identifiers | Device ID | Push notification token |
| User Content | Other User Content | Display name shown to other players; custom avatar requests (the description may be sent to OpenAI to draw the avatar) |
| User Content | Gameplay Content | Words, opening tiles, scores, shared streaks, weekly records, wins, results of live duels |
| Usage Data | Product Interaction | App opens and game finishes |
| Purchases | Purchase History | Owned characters |

Not collected: location, the phone's address book, email, health, browsing, ads data or crash data.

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
3. Tap Play with friends to create a live room. It needs a second player to join
   with the room code.
4. Tap Practice round for an untimed walkthrough you can repeat. The daily
   challenge allows one run per day. "How to play" is at the top left.

User-generated content: display names and usernames are filtered on save.
Tap any player who isn't a friend on the Today or This week leaderboard, then
"Report" to report or block them. For friends, tap "…" next to their name on the Friends page, then "Report". Reports are reviewed in our admin tools, where we can reset a
name or ban the account. Players accept the Terms (zero tolerance for
objectionable content) at sign-in.

Account deletion: account menu (top right) > Delete account.

Zaggle uses a filtered SCOWLv2 English word list under a license that allows
commercial use, modification and redistribution. The notice appears in
Terms of Use under Word list license.
```

The review account:

1. Supabase → Authentication → Phone → Test phone numbers: add a made-up
   `1555555XXXX` number with a 6-digit code only you and the reviewers know. Ours
   are in `pass`: `zaggle/prod/review-phone` and `zaggle/prod/review-code`.
2. `make review-account-prod PHONE=$(pass show zaggle/prod/review-phone)`
3. Admin → Flags → turn on `app_review_account`, then sign in once with the number and
   give it a clean name and username (names containing "zaggle" are blocked).
4. After approval, turn the flag off. That signs the account out, blocks its
   sign-in and hides it from players. Turn it back on for the next review.

## Screenshots

Required: 6.9" iPhone (1320 × 2868 or 1290 × 2796). Apple scales these down
for smaller phones. The app is iPhone-only, so iPad screenshots aren't needed.
Suggested five: home with the daily card, a run in progress, results with
friends, weekly leaderboard, characters.

Grab them from the simulator (iPhone 17 Pro Max): `make ios-local`, then
File → Save Screen (⌘S).
