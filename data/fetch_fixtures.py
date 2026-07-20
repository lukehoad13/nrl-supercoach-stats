"""
Parses tryline.com.au's sitemap for the full 2026 NRL draw (every round,
played or not) so upcoming opponents are known for projections.

Match URLs encode the fixture directly in their slug
(".../match/2766/2026-round-21-parramatta-eels-vs-penrith-panthers"), so no
per-match page fetch is needed — just the one sitemap request.

Usage:
    python fetch_fixtures.py

Output:
    ../site/data/fixtures.json — {"rounds": {"21": [{"home": "PAR", "away": "PTH"}, ...], ...}}
"""
import json
import re
from collections import defaultdict
from pathlib import Path

import requests

from teams import ALL_TEAMS, TRYLINE_SLUG_TO_TEAM

HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36"}
SITEMAP_URL = "https://tryline.com.au/sitemap.xml"
SEASON = 2026


def fetch_fixtures() -> dict[int, list[dict]]:
    r = requests.get(SITEMAP_URL, headers=HEADERS, timeout=30)
    r.raise_for_status()

    pattern = rf"tryline\.com\.au/match/\d+/{SEASON}-round-(\d+)-([a-z0-9\-]+)-vs-([a-z0-9\-]+)</loc>"
    rounds = defaultdict(list)
    for rnd, home_slug, away_slug in re.findall(pattern, r.text):
        home = TRYLINE_SLUG_TO_TEAM.get(home_slug)
        away = TRYLINE_SLUG_TO_TEAM.get(away_slug)
        if home is None or away is None:
            continue  # representative/rep-team fixtures etc, not a club match
        rounds[int(rnd)].append({"home": home, "away": away})

    return dict(rounds)


def main():
    rounds = fetch_fixtures()

    out_dir = Path(__file__).resolve().parent.parent / "site" / "data"
    out_dir.mkdir(parents=True, exist_ok=True)
    with open(out_dir / "fixtures.json", "w") as f:
        json.dump({"rounds": {str(k): v for k, v in sorted(rounds.items())}}, f)

    total_matches = sum(len(v) for v in rounds.values())
    print(f"Wrote {total_matches} matches across {len(rounds)} rounds to {out_dir / 'fixtures.json'}")

    for rnd in sorted(rounds):
        playing = {t for m in rounds[rnd] for t in (m["home"], m["away"])}
        byes = set(ALL_TEAMS) - playing
        if byes:
            print(f"  round {rnd} bye: {', '.join(sorted(byes))}")


if __name__ == "__main__":
    main()
