import LegalPage, { SUPPORT_EMAIL } from "@/components/legal/LegalPage";

export const metadata = { title: "Privacy Policy · Zaggle" };

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy Policy" updated="December 28, 2026">
      <p>
        Zaggle collects only what it needs to run the game. We don&apos;t sell your data, show ads, or track you
        across other apps and websites.
      </p>

      <h2>What we collect</h2>
      <ul>
        <li>
          <b>Phone number</b>: to sign you in with a one-time text code. It is never shown to other players. If a
          friend adds you by phone number, they aren&apos;t told whether the number has an account.
        </li>
        <li><b>Display name, username and character</b>: shown to other players on leaderboards, in games, to friends and when someone searches for a player to add.</li>
        <li><b>Custom avatar requests</b>: what you ask us to make. Only our team, and the AI service that may draw it, sees the request; the finished avatar is shown to other players when you use it.</li>
        <li><b>Game activity</b>: words played, tiles before and after your first daily word, scores, streaks, wins, badges, daily challenge results and the results of live duels in game rooms, used for scoring, leaderboards and stats. Players you duel can see the scores from the games you played together. Friends can see your streaks and how many days and weeks you&apos;ve won, and your badges are shown on leaderboards and in game rooms.</li>
        <li><b>Daily challenges</b>: after you and a friend both finish, you can see each other’s words and opening hands for that day, your shared streak and your weekly record. Challenge links let signed-in players see your username and send a friend request. Sharing a link doesn’t make someone a friend.</li>
        <li><b>Usage</b>: we use account creation dates, game activity and events such as app opens and game finishes to measure how many players finish a round and come back.</li>
        <li><b>Friends</b>: who you&apos;ve added, plus friend requests, nudges, game room invitations, reports and blocks. The list behind the bell in the app is kept for two weeks.</li>
        <li><b>Purchases</b>: which items you own. Payments are processed by Apple, Google or Stripe; we never see your card details.</li>
        <li><b>Push notification token</b>: if you turn on notifications, so we can send daily challenge reminders, streak warnings, news about custom avatars, friend requests, and nudges and game room invitations from friends.</li>
      </ul>

      <h2>Who we share it with</h2>
      <p>We use service providers to run Zaggle, and they only process data for us:</p>
      <ul>
        <li>Supabase (accounts and database) and Twilio (sending sign-in codes).</li>
        <li>Apple and Google (push notifications and in-app purchases), and Stripe (web purchases).</li>
        <li>
          OpenAI or Anthropic: we ask an AI model to review the letters for the daily challenge and for game rooms. Only the
          letters are sent, never anything about players. We may also use them to draw a custom avatar you ask for. Only your
          description is sent, not your name, phone number or account, so please leave personal details out of it.
        </li>
      </ul>
      <p>We may disclose information if the law requires it.</p>

      <h2>Your choices</h2>
      <ul>
        <li>Change your name and character from the account menu at any time.</li>
        <li>Turn reminders off in your phone&apos;s settings.</li>
        <li>
          Delete your account from the account menu (Delete account). This permanently deletes your profile, scores,
          custom avatar and requests, friends and push tokens. We keep a record of past purchases, no longer linked to your account, to handle refunds
          and restores.
        </li>
      </ul>

      <h2>Children</h2>
      <p>Zaggle isn&apos;t directed to children under 13, and we don&apos;t knowingly collect their data.</p>

      <h2>Contact</h2>
      <p>
        Privacy questions or requests: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
      </p>
    </LegalPage>
  );
}
