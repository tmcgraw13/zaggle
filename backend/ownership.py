"""Checks that a player owns the limited-edition character they want to use.

The app sends the player's Supabase access token along with their icon. The
database answers through can_use_character(), using that token, so this server
needs no secret of its own. If anything goes wrong the answer is no.
"""
import json
import os
import urllib.request

# Keep in step with LIMITED_ICONS in frontend/src/utils/randomIcon.ts.
LIMITED_ICONS = {
    "starpilot", "lizard", "cargobot", "nebula", "smuggler",
    "archer", "blacksmith", "treant", "dragon", "king",
    "detective", "dj", "kite", "lemonade", "captain",
}

SUPABASE_URL = os.environ.get("SUPABASE_URL", "").rstrip("/")
SUPABASE_ANON_KEY = os.environ.get("SUPABASE_ANON_KEY") or os.environ.get("NEXT_PUBLIC_SUPABASE_ANON_KEY", "")


def can_use_icon(icon, access_token) -> bool:
    if icon not in LIMITED_ICONS:
        return True
    if not (SUPABASE_URL and SUPABASE_ANON_KEY and isinstance(access_token, str) and access_token):
        return False
    try:
        request = urllib.request.Request(
            f"{SUPABASE_URL}/rest/v1/rpc/can_use_character",
            data=json.dumps({"p_character": icon}).encode(),
            headers={
                "apikey": SUPABASE_ANON_KEY,
                "Authorization": f"Bearer {access_token}",
                "Content-Type": "application/json",
            },
        )
        with urllib.request.urlopen(request, timeout=3) as response:
            return json.load(response) is True
    except (OSError, ValueError) as e:
        print(f"Character ownership check failed: {e}")
        return False
