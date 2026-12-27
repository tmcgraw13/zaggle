import { readFileSync } from "node:fs";
import { join } from "node:path";
import LegalPage, { SUPPORT_EMAIL } from "@/components/legal/LegalPage";

export const metadata = { title: "Terms of Use · Zaggle" };

export default function TermsPage() {
  // Embed the same notice in the static mobile export so it works offline.
  const notice = readFileSync(join(process.cwd(), "public/SCOWL-LICENSE.txt"), "utf8");
  return (
    <LegalPage title="Terms of Use" updated="December 27, 2026">
      <p>
        These terms cover your use of Zaggle, on the web and in the iOS and Android apps. By creating an account or
        playing, you agree to them. If you don&apos;t agree, please don&apos;t use Zaggle.
      </p>

      <h2>Your account</h2>
      <ul>
        <li>You sign in with your phone number. Keep your phone secure: anyone who can read your texts can sign in as you.</li>
        <li>You must be old enough to use apps like Zaggle where you live (13 or older in the US).</li>
        <li>You can delete your account at any time from the account menu. That permanently removes your profile, scores and friends.</li>
      </ul>

      <h2>No tolerance for objectionable content or abuse</h2>
      <p>
        Your display name, username and anything else you share must not be offensive, hateful, sexual, threatening,
        or impersonate someone else (including Zaggle staff). We filter names, and players can report or block anyone.
        We review reports and may reset names, remove scores, or ban accounts that break these rules, without notice.
        Harassing other players, cheating, or tampering with the game or its servers is also not allowed.
      </p>

      <h2>Purchases</h2>
      <p>
        Characters and other items you buy are a license to use them in Zaggle, not property with real-world value.
        Purchases in the apps are handled by Apple or Google under their terms, including refunds.
      </p>

      <h2>The game</h2>
      <p>
        Zaggle is provided as is. We work to keep it running and fair, but we can&apos;t promise it will always be
        available or error-free, and we may change or discontinue features. To the extent the law allows, Zaggle
        isn&apos;t liable for indirect or consequential losses from using it.
      </p>

      <h2>Word list license</h2>
      <p>Zaggle uses a filtered list of American and British English words from SCOWLv2 (2026.02.25).</p>
      <details>
        <summary className="cursor-pointer text-zap">Copyright and permission notice</summary>
        <p className="mt-3 whitespace-pre-line break-words text-sm">{notice}</p>
      </details>

      <h2>Changes</h2>
      <p>We may update these terms. If the changes are significant we&apos;ll tell you in the app. Continuing to play means you accept them.</p>

      <h2>Contact</h2>
      <p>
        Questions or reports: <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a>.
      </p>
    </LegalPage>
  );
}
