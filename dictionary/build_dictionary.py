"""Build Zaggle's offline dictionary from the pinned SCOWLv2 extract. See README.md."""

import argparse
import hashlib
import json
import re
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
SOURCE = HERE / "scowl-2026.02.25.txt"
SOURCE_SHA256 = "43e7ab5d7191daf262f5982f3a61223dca9963dbee9bb411ba4bb892011ead0b"
NOTICE = HERE / "SCOWL-LICENSE.txt"
NOTICE_SHA256 = "2f4e959749bb16da6e62264e33f620b1738a06290a940039eb83968a446b6460"
APP = ROOT / "frontend/public"
SERVER = ROOT / "supabase/functions/_shared"


def playable_words():
    data = SOURCE.read_bytes()
    if hashlib.sha256(data).hexdigest() != SOURCE_SHA256:
        raise ValueError(f"Unexpected SCOWL extract. Check {SOURCE} against dictionary/README.md")

    words = set(data.decode("ascii").splitlines())
    excluded = set()
    for line in (HERE / "excluded.txt").read_text(encoding="utf-8").splitlines():
        excluded.update(line.partition("#")[0].split())

    if excluded - words:
        raise ValueError(f"Unknown exclusions: {sorted(excluded - words)}")
    playable = sorted(word.upper() for word in words - excluded)
    if not playable or not all(re.fullmatch("[A-Z]{3,7}", word) for word in playable):
        raise ValueError("Expected playable words of 3 to 7 letters")
    return playable


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Check generated copies without writing")
    args = parser.parse_args()

    words = playable_words()
    encoded = json.dumps(words).encode("ascii")
    notice = NOTICE.read_bytes()
    if hashlib.sha256(notice).hexdigest() != NOTICE_SHA256:
        raise ValueError("Check SCOWL-LICENSE.txt against the pinned release's Copyright file")
    outputs = {
        HERE / "curated_dictionary.txt": ("\n".join(words) + "\n").encode("ascii"),
        HERE / "curated_dictionary.json": encoded,
        APP / "curated_dictionary.json": encoded,
        SERVER / "words.json": encoded,
        APP / NOTICE.name: notice,
        SERVER / NOTICE.name: notice,
    }
    for path, content in outputs.items():
        if args.check:
            if not path.is_file() or path.read_bytes() != content:
                raise SystemExit(f"Missing or stale {path.relative_to(ROOT)}. Run python3 dictionary/build_dictionary.py")
        else:
            path.write_bytes(content)
    print(f"{len(words):,} playable words. Dictionary and license copies {'verified' if args.check else 'written'}.")


if __name__ == "__main__":
    main()
