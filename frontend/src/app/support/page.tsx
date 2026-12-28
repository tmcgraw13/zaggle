import Link from "next/link";
import LegalPage, { SUPPORT_EMAIL } from "@/components/legal/LegalPage";

export const metadata = { title: "Support · Zaggle" };

export default function SupportPage() {
  return (
    <LegalPage title="Support">
      <p>
        Need help, found a bug, or want to report a player? Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>{" "}
        and we&apos;ll get back to you.
      </p>
      <h2>Common questions</h2>
      <ul>
        <li><b>I didn&apos;t get a sign-in code.</b> Check the number, wait a minute, and request a new code.</li>
        <li><b>How do I report or block someone?</b> For a friend, tap the … button next to their name on the Friends page, then tap Report. For anyone else, tap their name on a leaderboard, or open their details in your duel stats, then tap Report.</li>
        <li><b>When does the daily challenge change?</b> Every day at 4am Eastern.</li>
        <li><b>How do I delete my account?</b> Open the account menu and choose Delete account.</li>
      </ul>
      <p>
        <Link href="/terms">Terms of Use</Link> · <Link href="/privacy">Privacy Policy</Link>
      </p>
    </LegalPage>
  );
}
