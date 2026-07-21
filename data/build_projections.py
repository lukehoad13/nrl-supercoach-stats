"""
Fits a linear regression predicting a player's SuperCoach points-per-minute
(PPM) from three inputs:
  - their own season-to-date PPM (scoring rate coming into the round)
  - their SuperCoach avg5 (last-5-round rolling average score — form skew)
  - the opponent's PPM conceded to their granular on-field position (matchup
    difficulty, from defense_by_position.json)

Then projects PPM/points for every remaining round in fixtures.json, per
player, using their full-season PPM, current avg5, and each round's actual
opponent.

Usage:
    python build_projections.py

Reads (relative to this script):
    ../site/data/rounds.json
    ../site/data/players.json
    ../site/data/defense_by_position.json
    ../site/data/player_round_positions.json
    ../site/data/fixtures.json

Writes:
    ../site/data/projections.json
"""
import json
from collections import Counter, defaultdict
from pathlib import Path

import numpy as np

OUT_DIR = Path(__file__).resolve().parent.parent / "site" / "data"

# SuperCoach's coarse position -> tryline granular position, for players
# Tryline never resolved a specific side for (e.g. a bench-only player).
# Single-sided coarse positions map directly; split ones average both sides.
COARSE_TO_SINGLE = {"HOK": "HK", "FRF": "PR", "HFB": "HLF", "5/8": "FE", "FLB": "FB"}
COARSE_TO_SPLIT = {"2RF": ["L2R", "R2R"], "CTW": ["LC", "RC", "LW", "RW"]}


def load(name):
    with open(OUT_DIR / name) as f:
        return json.load(f)


def build_defense_lookup(defense):
    return {(row["team"], row["position"]): row["points_per_min"] for row in defense["table"]}


def opp_conceded(defense_lookup, opponent, granular_pos, coarse_pos):
    if granular_pos and (opponent, granular_pos) in defense_lookup:
        return defense_lookup[(opponent, granular_pos)]
    if coarse_pos in COARSE_TO_SINGLE:
        return defense_lookup.get((opponent, COARSE_TO_SINGLE[coarse_pos]))
    if coarse_pos in COARSE_TO_SPLIT:
        vals = [defense_lookup[(opponent, p)] for p in COARSE_TO_SPLIT[coarse_pos] if (opponent, p) in defense_lookup]
        return sum(vals) / len(vals) if vals else None
    return None


def main():
    rounds = load("rounds.json")
    players_data = load("players.json")
    defense = load("defense_by_position.json")
    position_rows = load("player_round_positions.json")["rows"]
    fixtures = load("fixtures.json")["rounds"]

    current_round = players_data["current_round"]
    defense_lookup = build_defense_lookup(defense)

    # Per-player primary granular position: the mode across their matches
    # this season. Ties broken alphabetically for determinism.
    position_counts = defaultdict(Counter)
    for row in position_rows:
        position_counts[row["player_id"]][row["position"]] += 1
    primary_position = {
        pid: sorted(counts.items(), key=lambda kv: (-kv[1], kv[0]))[0][0]
        for pid, counts in position_counts.items()
    }

    # Exact per-round granular position, when tryline resolved one.
    round_position = {(row["player_id"], row["round"]): row["position"] for row in position_rows}

    # Per-player most recent granular position: the one from their most
    # recent tryline-resolved round. This is the default position used for
    # projections (falls back to the season mode, computed above, for
    # players tryline never resolved a specific round for) — a recent
    # lineup shuffle (injury, positional swap) should outweigh a season's
    # worth of history for "what position are they projected to play next".
    most_recent_round = {}
    most_recent_position = {}
    for row in position_rows:
        pid = row["player_id"]
        if pid not in most_recent_round or row["round"] > most_recent_round[pid]:
            most_recent_round[pid] = row["round"]
            most_recent_position[pid] = row["position"]

    coarse_position = {p["player_id"]: p["position_one"] for p in players_data["players"]}

    # --- Build training set (leakage-safe: own PPM only from prior rounds) ---
    by_player = defaultdict(list)
    for row in rounds:
        by_player[row["player_id"]].append(row)

    X_rows, y_rows = [], []
    for pid, prows in by_player.items():
        prows = sorted(prows, key=lambda r: r["round"])
        pts_so_far, mins_so_far = 0.0, 0.0
        for row in prows:
            minutes = row.get("minutes_played") or 0
            points = row.get("points") or 0

            if minutes > 0 and mins_so_far > 0 and row.get("avg5") is not None and row.get("opp_team"):
                own_ppm = pts_so_far / mins_so_far
                gran = round_position.get((pid, row["round"])) or primary_position.get(pid)
                conceded = opp_conceded(defense_lookup, row["opp_team"], gran, coarse_position.get(pid))
                if conceded is not None:
                    X_rows.append([1.0, own_ppm, row["avg5"], conceded])
                    y_rows.append(points / minutes)

            if minutes > 0:
                pts_so_far += points
                mins_so_far += minutes

    X = np.array(X_rows)
    y = np.array(y_rows)

    # Plain OLS puts ~3.6x more weight on opponent-conceded-rate than on the
    # player's own scoring rate (0.876 vs 0.241), which overweights a signal
    # estimated from a single season of fairly small per-team/position
    # samples (defense_by_position.json) relative to a player's own scoring
    # history. A ridge penalty on just the opponent-conceded coefficient
    # (RIDGE_OPP_PENALTY, tuned by hand against the 2026 data so far) shrinks
    # it back down and lets the player's own PPM dominate instead, trading a
    # modest amount of R^2 for a more sensible feature balance. Intercept and
    # own_ppm are left unpenalized.
    RIDGE_OPP_PENALTY = 120.0
    penalty = np.diag([0.0, 0.0, 0.0, RIDGE_OPP_PENALTY])
    coeffs = np.linalg.solve(X.T @ X + penalty, X.T @ y)
    intercept, b_own, b_avg5, b_opp = coeffs

    y_pred = X @ coeffs
    ss_res = np.sum((y - y_pred) ** 2)
    ss_tot = np.sum((y - y.mean()) ** 2)
    r_squared = 1 - ss_res / ss_tot

    print(f"Trained on {len(y)} player-rounds. R^2 = {r_squared:.3f} (ridge penalty on opp_conceded = {RIDGE_OPP_PENALTY})")
    print(f"  intercept={intercept:.4f} own_ppm={b_own:.4f} avg5={b_avg5:.4f} opp_conceded={b_opp:.4f}")

    # --- Project remaining rounds ---
    future_rounds = sorted(r for r in (int(k) for k in fixtures) if r > current_round)

    projections = []
    for player in players_data["players"]:
        pid = player["player_id"]
        prows = sorted(by_player.get(pid, []), key=lambda r: r["round"])
        played = [r for r in prows if (r.get("minutes_played") or 0) > 0]
        if not played:
            continue

        total_points = sum(r["points"] for r in played)
        total_minutes = sum(r["minutes_played"] for r in played)
        own_ppm_full = total_points / total_minutes
        avg5_current = played[-1].get("avg5")
        if avg5_current is None:
            continue

        gran = most_recent_position.get(pid) or primary_position.get(pid)
        team = player["team"]
        avg_minutes_default = player.get("avg_minutes_played") or 0

        fixture_rows = []
        for rnd in future_rounds:
            matches = fixtures.get(str(rnd), [])
            match = next((m for m in matches if m["home"] == team or m["away"] == team), None)
            if match is None:
                fixture_rows.append({
                    "round": rnd, "opponent": None, "bye": True,
                    "predicted_ppm": None, "opp_conceded_ppm": None,
                })
                continue

            opponent = match["away"] if match["home"] == team else match["home"]
            conceded = opp_conceded(defense_lookup, opponent, gran, player.get("position_one"))
            if conceded is None:
                fixture_rows.append({
                    "round": rnd, "opponent": opponent, "bye": False,
                    "predicted_ppm": None, "opp_conceded_ppm": None,
                })
                continue

            predicted_ppm = max(0.0, intercept + b_own * own_ppm_full + b_avg5 * avg5_current + b_opp * conceded)
            fixture_rows.append({
                "round": rnd,
                "opponent": opponent,
                "bye": False,
                "predicted_ppm": predicted_ppm,
                "opp_conceded_ppm": conceded,
            })

        projections.append({
            "player_id": pid,
            "first_name": player["first_name"],
            "last_name": player["last_name"],
            "team": team,
            "price": player.get("price"),
            "position_one": player.get("position_one"),
            "position_two": player.get("position_two"),
            "granular_position": gran,
            "own_ppm": own_ppm_full,
            "avg5_current": avg5_current,
            "avg_minutes_default": avg_minutes_default,
            "fixtures": fixture_rows,
        })

    with open(OUT_DIR / "projections.json", "w") as f:
        json.dump({
            "current_round": current_round,
            "rounds_available": future_rounds,
            "model": {
                "intercept": intercept, "own_ppm": b_own, "avg5": b_avg5, "opp_conceded": b_opp,
                "r_squared": r_squared, "n_train": len(y),
            },
            "players": projections,
        }, f)

    print(f"Wrote {len(projections)} player projections across rounds {future_rounds} to {OUT_DIR / 'projections.json'}")


if __name__ == "__main__":
    main()
