"""
Joins Tryline's granular per-match positions with SuperCoach's per-round
points/minutes. Produces two things from that one join:

1. For every team, the average SuperCoach points per minute conceded to
   each granular position (defense_by_position.json).
2. The granular position each SuperCoach player_id played in each round,
   for reuse by the Compare game log and Scenario Explorer
   (player_round_positions.json).

Usage:
    python build_defense.py

Reads (relative to this script):
    ../site/data/rounds.json             SuperCoach per-player-per-round stats
    ../site/data/tryline_positions.json  Tryline per-player-per-match granular positions

Writes:
    ../site/data/defense_by_position.json
    ../site/data/player_round_positions.json
"""
import json
import re
import unicodedata
from collections import defaultdict
from pathlib import Path

OUT_DIR = Path(__file__).resolve().parent.parent / "site" / "data"

GRANULAR_POSITIONS = ["FB", "RW", "RC", "LC", "LW", "FE", "HLF", "PR", "HK", "L2R", "R2R", "LK"]


def normalize_name(name: str) -> str:
    name = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z]", "", name.lower())


def main():
    with open(OUT_DIR / "rounds.json") as f:
        rounds = json.load(f)
    with open(OUT_DIR / "tryline_positions.json") as f:
        tryline = json.load(f)

    # Index SuperCoach rows by (team, round, normalized last name) for the join.
    sc_by_key = defaultdict(list)
    for row in rounds:
        key = (row["team"], row["round"], normalize_name(row["last_name"]))
        sc_by_key[key].append(row)

    matched = 0
    unmatched = []
    conceded = defaultdict(lambda: {"points": 0.0, "minutes": 0.0, "records": 0})
    player_positions = []

    for t_row in tryline["rows"]:
        key = (t_row["team"], t_row["round"], normalize_name(t_row["last_name"]))
        candidates = sc_by_key.get(key, [])

        if len(candidates) > 1:
            # Disambiguate same-last-name teammates by first-initial.
            initial = normalize_name(t_row["first_name"])[:1]
            narrowed = [c for c in candidates if normalize_name(c["first_name"])[:1] == initial]
            if narrowed:
                candidates = narrowed

        if not candidates:
            unmatched.append(t_row)
            continue

        sc_row = candidates[0]
        matched += 1
        player_positions.append({
            "player_id": sc_row["player_id"],
            "round": t_row["round"],
            "position": t_row["position"],
        })

        opp_team = sc_row.get("opp_team")
        minutes = sc_row.get("minutes_played") or 0
        points = sc_row.get("points") or 0
        if not opp_team or minutes <= 0:
            continue

        bucket = conceded[(opp_team, t_row["position"])]
        bucket["points"] += points
        bucket["minutes"] += minutes
        bucket["records"] += 1

    print(f"Matched {matched} / {len(tryline['rows'])} Tryline rows to SuperCoach rounds")
    if unmatched:
        sample = ", ".join(f"{r['first_name']} {r['last_name']} ({r['team']} R{r['round']})" for r in unmatched[:10])
        print(f"  {len(unmatched)} unmatched, e.g.: {sample}")

    teams = sorted({team for team, _ in conceded})
    table = []
    for team in teams:
        for pos in GRANULAR_POSITIONS:
            bucket = conceded.get((team, pos))
            if not bucket or bucket["minutes"] <= 0:
                continue
            table.append({
                "team": team,
                "position": pos,
                "points_per_min": bucket["points"] / bucket["minutes"],
                "total_points": bucket["points"],
                "total_minutes": bucket["minutes"],
                "sample_size": bucket["records"],
            })

    with open(OUT_DIR / "defense_by_position.json", "w") as f:
        json.dump({
            "current_round": tryline["current_round"],
            "positions": GRANULAR_POSITIONS,
            "table": table,
        }, f)

    print(f"Wrote {len(table)} team/position rows to {OUT_DIR / 'defense_by_position.json'}")

    with open(OUT_DIR / "player_round_positions.json", "w") as f:
        json.dump({"current_round": tryline["current_round"], "rows": player_positions}, f)

    print(f"Wrote {len(player_positions)} player/round positions to {OUT_DIR / 'player_round_positions.json'}")


if __name__ == "__main__":
    main()
