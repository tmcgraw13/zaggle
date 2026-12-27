# Zaggle in 2027

**Same seven letters. Where did you go next?**

Start with pairs of friends, siblings and partners who already text each other puzzle results. Each plays for a minute whenever convenient. Make the payoff something they discover together. Keep the daily challenge, comparisons, practice, live rooms and ordinary friend play free. Keep the entire product ad-free. No paid retries, hints, scoring boosts or streak repairs.

## What the evidence supports

| Evidence | Implication for Zaggle |
|---|---|
| [Microsoft Wordament](https://apps.apple.com/us/app/microsoft-wordament/id580935508) has simultaneous same-board tournaments. [Puzzmo](https://blog.puzzmo.com/posts/2024/07/24/groups-to-clubs/) offers a free first club and club leaderboards. | Speed and friend rankings are familiar. Lead with the way choosing a word changes your next hand. |
| [Duolingo](https://blog.duolingo.com/friends-social-features/) reports learners with a shared streak are 22% more likely to finish a daily lesson. | Test a shared goal. More engaged people may self-select into streaks, and language learning differs from gaming. Don't assume that lift. |
| [Knotwords](https://apps.apple.com/us/app/knotwords/id1598756238) lists a $11.99 full unlock. [Puzzmo](https://apps.apple.com/us/app/puzzmo-solve-smile-share/id6714482734) lists $3.99 monthly and a $39.99 Plus option. | US price anchors only. Neither listing reveals profit or how many people buy. |
| [RevenueCat's 2026 study](https://www.revenuecat.com/state-of-subscription-apps) puts median day-35 download-to-paid conversion for gaming subscription apps at 1.0%, with the upper quartile above 2.3%. | A subscription needs proof. This benchmark covers mobile downloads, not active players, hosts, web visitors or one-time purchases. |
| [Jackbox](https://www.jackboxgames.com/how-to-play) lets one owner host for everyone. | Test whether the organizer will pay for a group experience while guests join free. |

These are precedents and testable bets for 2027. No Zaggle cohort data or verified competitor earnings went into the estimates.

## First release — The Split

1. Keep the current daily run. After time expires show the opening seven tiles, your first play and the tiles left behind. For solo players show one alternate valid opener and what it leaves. Never imply it would have earned a better final score.
2. Replace the default share text that gives away the best word. Try “I used 5 of the first 7 letters. What would you play?” Link to the same daily with a private comparison invitation. Preserve it through SMS sign-in. If the challenge has expired, offer today's round and explain the switch.
3. After both players finish and accept, reveal the comparison. Example with A E L P R S T and next draws O N I D …

   | Player | Opening | Kept | Next hand |
   |---|---|---|---|
   | You | PEAR | L S T | L S T O N I D |
   | Jo | STAR | E L P | E L P O N I D |

   “You both found 3 words in common. You alone found SOLID. Jo alone found OPINE.” Here “alone” means within this pair. If both open identically, celebrate the match. If someone shuffled first, show that or skip the hand comparison. Never show a friend's words before the viewer finishes.
4. Give the first finisher one optional “Jo finished. See your split” alert. Suppress redundant reminders. Let either player opt out. After three shared days in a week, award a two-character pixel postcard featuring their best finds. Missed days erase nothing. Give solo players a weekly personal card too.
5. Test a playable twist later. After the daily closes, let each friend take over the other's second hand for a 20-second unranked sprint. Offer yesterday's sprint after today's run. Measure whether it improves tomorrow's return.

**Implementation scope.** Start with the two word lists already saved by daily-play. Compare distinct uppercase spellings so wildcard casing doesn't create false differences. The saved list alone cannot prove every intermediate hand. Capture the actual opening move and resulting hand on the server for the richer version, accounting for shuffles and automatic swaps. Gate with a feature flag. Restrict comparisons to consenting friends, honor blocks and bans via _hidden_from, filter featured words for share cards and keep words out of analytics. Update privacy disclosures together if new data is collected.

## Selling the occasion

- **First paid test — $9.99 once for Game Night.** One host buys a permanent set of three live formats. Try a relay where teammates inherit the previous hand, a round where only words unique to one team count, and a final where everyone starts from the same awkward leftover tiles. Give the group automatic standings and a printable or shareable podium. Pilot the relay free before building all three. Guests never pay. Keep normal rooms free.
- **Small purchase — $3.99 per themed pack.** Three pixel characters, matching tile backs and a postcard background with unlimited copies. Show a preview on the weekly card. Preserve existing one-of-one promises. The [store plan](CHARACTER_STORE.md) lists 15 single-copy characters at $1, or $15 total at sellout.
- **Only after repeat demand — $24.99/year club pilot.** Scheduled seasons, rotating events, persistent team records and monthly highlight books for organizers. Keep purchased formats permanently available. Don't offer a recurring plan until organizers repeatedly run events and request ongoing administration.

### What scale would pay for the work?

Illustrative gross US sales per 10,000 new players who finish a first game, measured over their first 30 days. Each buyer buys one of the indicated item. A player can buy both. Rates are assumptions, independent of the subscription benchmark.

| Case | Game Night buyers | Pack buyers | Gross |
|---|---:|---:|---:|
| Low | 25 | 50 | $449.25 |
| Middle | 100 | 100 | $1,398.00 |
| High | 200 | 300 | $3,195.00 |

The middle case needs 1,000 hosts per 10,000 activated players if 10% of hosts buy. It generates about 14 cents per activated player before fees, refunds, taxes, SMS, infrastructure, art and support. At that mix, 36,000 new activated players a month would produce roughly $5,033 in monthly gross sales once cohorts mature. Existing owners do not buy the same unlock again. Measure actual contribution per activated player before buying traffic.

## First 90 days

| Window | Test | Decision |
|---|---|---|
| Days 1–14 | Baseline first visit → SMS verified → first finish → next-day and day-seven return. Watch 10 pairs try an invite on mobile web. | If sign-in loses most invitees, test a no-login sample round with separate letters before requiring SMS for ranked play. |
| Days 15–42 | Randomize friend groups together between current results and free comparisons. Track all assigned players, including people whose friend never finishes. | Primary measure is the share playing on at least three distinct days in week two. Aim for a 5 percentage point lift with no material fall in first finishes. Track solo players separately. |
| Days 43–65 | Run the relay with 20 independent groups. Observe who organizes another night within 14 days without prompting. | If fewer than five return, interview hosts and revise before building more formats. |
| Days 66–90 | Offer a working paid pack to returning hosts. Test cosmetic packs separately on the recap. | Measure actual purchases per eligible host, host share of all players, refunds and 30-day gross per activated player. If hosts are rare, prioritize cosmetics. |

Decision thresholds are proposed product goals. Small pilots identify friction. Size a quantitative test using observed baseline rates and group sizes before declaring a winner. If traffic is thin, extend the test. Track SMS cost per first finish and notification opt-outs throughout.
