"""
Scrapes tryline.com.au match pages for granular lineup positions (left/right
wing, centre, 2nd row) that SuperCoach itself doesn't distinguish.

Tryline's Next.js pages embed their data as JSON inside the initial HTML
(a React Server Components payload), so a plain HTTP GET + regex extraction
is enough — no headless browser needed.

Usage:
    python fetch_tryline.py [max_round]

If max_round is omitted, it's read from site/data/players.json's
current_round (i.e. matches whatever fetch_data.py last fetched).

Output:
    ../site/data/tryline_positions.json — one row per player per match where
    tryline could resolve a specific on-field position (starters, and bench
    players who filled a specific vacated spot). Generic interchange/reserve
    minutes without a resolvable position are dropped — tryline doesn't
    record which specific slot a rotating bench forward covered.
"""
import json
import re
import sys
import time
from pathlib import Path

import requests

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                  "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
}

SITEMAP_URL = "https://tryline.com.au/sitemap.xml"

# SuperCoach team abbreviation -> tryline.com.au team_id
TEAM_MAP = {
    "BRO": 8, "BUL": 7, "CBR": 15, "DOL": 17, "GCT": 14, "MEL": 6, "MNL": 2,
    "NEW": 12, "NQC": 5, "NZL": 9, "PAR": 10, "PTH": 4, "SHA": 16, "STG": 11,
    "STH": 3, "SYD": 1, "WST": 13,
}
TRYLINE_ID_TO_TEAM = {v: k for k, v in TEAM_MAP.items()}

# Position codes tryline can resolve to a specific on-field slot. Anything
# else (INT / RES / REM) means "on the bench, no specific position known".
SPECIFIC_CODES = {"FB", "RW", "RC", "LC", "LW", "FE", "HLF", "PR", "HK", "L2R", "R2R", "LK"}


def get_match_urls(max_round: int, season: int = 2026) -> list[tuple[int, int, str]]:
    r = requests.get(SITEMAP_URL, headers=HEADERS, timeout=30)
    r.raise_for_status()
    pattern = rf"(https://tryline\.com\.au/match/(\d+)/{season}-round-(\d+)-[^<]+)"
    matches = []
    for url, match_id, rnd in re.findall(pattern, r.text):
        rnd = int(rnd)
        if rnd <= max_round:
            matches.append((int(match_id), rnd, url))
    return sorted(matches, key=lambda m: (m[1], m[0]))


def _extract_json_object(text: str, key: str) -> dict | None:
    marker = f'"{key}":'
    start = text.find(marker)
    if start == -1:
        return None
    start += len(marker)
    depth = 0
    for i in range(start, len(text)):
        if text[i] == "{":
            depth += 1
        elif text[i] == "}":
            depth -= 1
            if depth == 0:
                return json.loads(text[start:i + 1])
    return None


def fetch_lineup_data(url: str) -> dict | None:
    r = requests.get(url, headers=HEADERS, timeout=30)
    r.raise_for_status()

    chunks = re.findall(r"self\.__next_f\.push\((\[.*?\])\)</script>", r.text, re.DOTALL)
    full = ""
    for chunk in chunks:
        try:
            arr = json.loads(chunk)
        except json.JSONDecodeError:
            continue
        if len(arr) > 1 and isinstance(arr[1], str):
            full += arr[1]

    return _extract_json_object(full, "lineupData")


def rows_for_match(match_id: int, round_num: int, lineup: dict) -> list[dict]:
    posmap = {p["position_id"]: p["short_adjusted_position_name"] for p in lineup["positions"]}
    players = lineup.get("players", {})

    rows = []
    for team in lineup.get("teams", []):
        team_abbrev = TRYLINE_ID_TO_TEAM.get(team["team_id"])
        if team_abbrev is None:
            continue
        for entry in team.get("entries", []):
            code = posmap.get(entry["updated_position_id"])
            if code not in SPECIFIC_CODES:
                continue
            player = players.get(str(entry["player_id"]))
            if not player:
                continue
            rows.append({
                "match_id": match_id,
                "round": round_num,
                "team": team_abbrev,
                "tryline_player_id": entry["player_id"],
                "first_name": player["first_name"],
                "last_name": player["last_name"],
                "position": code,
            })
    return rows


def main():
    out_dir = Path(__file__).resolve().parent.parent / "site" / "data"

    if len(sys.argv) > 1:
        max_round = int(sys.argv[1])
    else:
        with open(out_dir / "players.json") as f:
            max_round = json.load(f)["current_round"]

    print(f"Fetching Tryline lineups through round {max_round}...")
    match_urls = get_match_urls(max_round)
    print(f"Found {len(match_urls)} matches")

    all_rows = []
    for i, (match_id, rnd, url) in enumerate(match_urls, 1):
        try:
            lineup = fetch_lineup_data(url)
        except requests.HTTPError as exc:
            print(f"  [{i}/{len(match_urls)}] round {rnd} match {match_id}: request failed ({exc})")
            continue

        if not lineup or not lineup.get("teams"):
            print(f"  [{i}/{len(match_urls)}] round {rnd} match {match_id}: no lineup data, skipping")
            continue

        rows = rows_for_match(match_id, rnd, lineup)
        all_rows.extend(rows)
        print(f"  [{i}/{len(match_urls)}] round {rnd} match {match_id}: {len(rows)} positioned players")
        time.sleep(0.3)

    out_dir.mkdir(parents=True, exist_ok=True)
    with open(out_dir / "tryline_positions.json", "w") as f:
        json.dump({"current_round": max_round, "rows": all_rows}, f)

    print(f"Wrote {len(all_rows)} positioned player-match rows to {out_dir / 'tryline_positions.json'}")


if __name__ == "__main__":
    main()
