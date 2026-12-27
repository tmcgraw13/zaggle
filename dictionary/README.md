# Zaggle word list

Zaggle uses SCOWLv2 (now called ESDB), copyright 2000–2026 by Kevin Atkinson.
The [license and source credits](SCOWL-LICENSE.txt) apply to the extract
and all generated word lists. Keep that notice with each copy.

## Rebuild offline

Run from the repository root with Python 3.

```sh
python3 dictionary/build_dictionary.py
python3 dictionary/build_dictionary.py --check
```

The only word source is `scowl-2026.02.25.txt`. It contains 51,903 lowercase
American and British spellings, including both -ise and -ize forms. Size 80
includes more short words for seven-tile hands than size 70. Variant level 5
keeps alternatives such as *airhole* and *bandana*. Accents are folded for
the game's A–Z tiles. We exclude capitalized entries, abbreviations, special
categories, and spellings marked offensive or vulgar. A name with an ordinary
lowercase meaning can still be playable, e.g. *may*.

Upstream tags are incomplete. Use [excluded.txt](excluded.txt) to remove
additional spellings. Entries match whole words, so list inflections separately.
Review exclusions when updating the source. Never add words from the old list.

The builder checks the pinned files, removes exclusions, and writes sorted,
unique uppercase words to `curated_dictionary.txt` and `curated_dictionary.json`
here. It copies the JSON and license to `frontend/public/` and
`supabase/functions/_shared/` (server JSON name `words.json`). The Terms page
embeds the notice for offline reading. Commit the generated files together.

## Reproduce the pinned extract

Use the [2026.02.25 release](https://github.com/en-wl/wordlist/releases/tag/rel-2026.02.25)
and its [Copyright file](https://github.com/en-wl/wordlist/blob/rel-2026.02.25/Copyright).
This is a generated word list at size 80 without Australian spellings. The
notice comes from the section before the first separator. Review the license
again before changing upstream versions, dialects or size.

Run in Bash from the Zaggle repository root. This builds in a temporary
directory and compares the results without overwriting the pinned inputs.

```bash
set -euo pipefail
repo="$PWD"
work=$(mktemp -d)
cd "$work"
curl -fsSL https://codeload.github.com/en-wl/wordlist/tar.gz/refs/tags/rel-2026.02.25 -o release.tar.gz
echo "74e7cc3e9e03e609c1c74bb7e8862fcd988cdd64768dcbee4611581b7e633852  release.tar.gz" | shasum -a 256 -c -
tar -xzf release.tar.gz
cd wordlist-rel-2026.02.25
make
export LC_ALL=C PYTHONUTF8=1
./scowl word-list 80 A,B,Z 5 --categories= --pos-categories= \
  --pos-classes=number,ordinal --wo-poses=abbr --dot=False --deaccent \
  --nosuggest=vulgar-1,vulgar-2,vulgar-3,offensive-1,offensive-2,offensive-3 |
  grep -E '^[a-z]{3,7}$' | sort -u > ../words.txt
sed -n '1,/^===/p' Copyright | sed '/^===/d' | sed '$d' > ../notice.txt
cmp ../words.txt "$repo/dictionary/scowl-2026.02.25.txt"
cmp ../notice.txt "$repo/dictionary/SCOWL-LICENSE.txt"
cd "$repo"
```

The lowercase filter also drops entries marked with SCOWL's `/!` suffix.

## Release

Run the offline check, rebuild the web and mobile clients and deploy
`daily-challenge`, `daily-play` and `room-play` together with the new list
(see [deployment checklist](../docs/DEPLOY.md)). Old app versions still
predict using their bundled lists. The server decides which words score.
Run `make verify-ios` on the rebuilt archive before submitting it.
