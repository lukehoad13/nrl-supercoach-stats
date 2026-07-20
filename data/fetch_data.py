"""
Fetches NRL SuperCoach player/round stats and writes JSON for the static site.

Usage:
    python fetch_data.py [current_round]

If current_round is omitted, it is auto-detected as the highest round that
has at least one player with minutes_played > 0.

Outputs (relative to this script):
    ../site/data/rounds.json   full per-player-per-round rows (for trend charts)
    ../site/data/players.json  one row per player: latest snapshot + season averages
"""
import json
import sys
import time
from pathlib import Path

import pandas as pd
import requests

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                  "(KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "application/json, text/plain, */*",
    "Referer": "https://www.supercoach.com.au/nrl/classic/players",
    "Origin": "https://www.supercoach.com.au",
}

API_URL = "https://www.supercoach.com.au/2026/api/nrl/classic/v1/players-cf"

ATTACKING_STATS_COLS = [
    "tries", "try_assists", "try_contributions", "goals", "missed_goals",
    "field_goals", "missed_field_goals", "line_breaks", "line_break_assists",
    "intercepts_taken", "forced_drop_outs", "holdups_in_goal", "40_20",
]
BASE_POWER_COLS = [
    "tackles", "missed_tackles", "tackle_busts", "hitups_over_8m",
    "hitups_under_8m", "errors", "effective_offloads", "ineffective_offloads",
    "penalties", "sendoffs",
]

STAT_FIELDS = [
    "round", "points", "price", "price_change", "minutes_played",
    "tries", "try_assists", "try_contributions", "goals", "missed_goals",
    "field_goals", "missed_field_goals", "tackles", "missed_tackles",
    "tackle_busts", "line_breaks", "line_break_assists", "hitups_over_8m",
    "hitups_under_8m", "errors", "effective_offloads", "ineffective_offloads",
    "intercepts_taken", "penalties", "forced_drop_outs", "holdups_in_goal",
    "sendoffs", "40_20", "total_points", "total_games", "avg", "avg3", "avg5",
]


def fetch_round(rnd: int) -> list[dict]:
    r = requests.get(
        API_URL,
        params={"embed": "notes,odds,player_stats,positions", "round": rnd, "xredir": 1},
        headers=HEADERS,
        timeout=30,
    )
    r.raise_for_status()
    return r.json()


def rows_for_round(players: list[dict]) -> list[dict]:
    rows = []
    for p in players:
        base = {
            "player_id": p["id"],
            "first_name": p["first_name"],
            "last_name": p["last_name"],
            "team": p["team"]["abbrev"],
            "position_one": p["positions"][0]["position"] if len(p["positions"]) > 0 else None,
            "position_two": p["positions"][1]["position"] if len(p["positions"]) > 1 else None,
        }
        for s in p.get("player_stats", []):
            rows.append(base | {field: s.get(field) for field in STAT_FIELDS})
    return rows


def add_rolling_last3(group: pd.DataFrame) -> pd.DataFrame:
    group = group.sort_values("round").copy()
    avg_att_last3, avg_bp_last3 = [], []
    for _, row in group.iterrows():
        past_played = group.loc[(group["round"] <= row["round"]) & (group["minutes_played"] > 0)]
        last3 = past_played.tail(3)
        if len(last3) == 0:
            avg_att_last3.append(None)
            avg_bp_last3.append(None)
        else:
            avg_att_last3.append(last3["attacking_stats"].mean())
            avg_bp_last3.append(last3["base_power"].mean())
    group["avg_attacking_stats_last3"] = avg_att_last3
    group["avg_base_power_last3"] = avg_bp_last3
    return group


def fetch_all_rows(max_round: int, stop_at_unplayed: bool) -> tuple[list[dict], int]:
    """Fetch rounds 1..max_round, stopping early once a round has no played
    minutes anywhere (i.e. hasn't happened yet) when stop_at_unplayed is set.
    Returns (rows, last_round_with_data).
    """
    all_rows = []
    last_round_with_data = 0
    for rnd in range(1, max_round + 1):
        print(f"Fetching round {rnd}...")
        try:
            players = fetch_round(rnd)
        except requests.HTTPError as exc:
            print(f"  stopping: round {rnd} request failed ({exc})")
            break

        round_rows = rows_for_round(players)
        played_this_round = any(
            row["round"] == rnd and (row.get("minutes_played") or 0) > 0
            for row in round_rows
        )
        if stop_at_unplayed and not played_this_round and rnd > 1:
            print(f"  stopping: round {rnd} has no played minutes yet")
            break

        all_rows.extend(round_rows)
        last_round_with_data = rnd
        time.sleep(0.5)

    return all_rows, last_round_with_data


def build_dataframe(all_rows: list[dict]) -> pd.DataFrame:
    df = pd.DataFrame(all_rows)
    df = df.drop_duplicates(subset=["player_id", "round"])
    df = df.sort_values(["player_id", "round"]).reset_index(drop=True)

    df["attacking_stats"] = df[ATTACKING_STATS_COLS].sum(axis=1)
    df["base_power"] = df[BASE_POWER_COLS].sum(axis=1)

    played = df[df["minutes_played"] > 0].copy()
    avg_overall = played.groupby("player_id")[["attacking_stats", "base_power", "minutes_played"]].mean().rename(
        columns={
            "attacking_stats": "avg_attacking_stats",
            "base_power": "avg_base_power",
            "minutes_played": "avg_minutes_played",
        }
    )
    df = df.merge(avg_overall, on="player_id", how="left")

    df = pd.concat(
        [add_rolling_last3(group) for _, group in df.groupby("player_id")],
        ignore_index=True,
    )
    return df


def main():
    if len(sys.argv) > 1:
        max_round = int(sys.argv[1])
        rows, current_round = fetch_all_rows(max_round, stop_at_unplayed=False)
    else:
        rows, current_round = fetch_all_rows(max_round=27, stop_at_unplayed=True)
    print(f"Current round: {current_round}")

    df = build_dataframe(rows)

    out_dir = Path(__file__).resolve().parent.parent / "site" / "data"
    out_dir.mkdir(parents=True, exist_ok=True)

    rounds_records = json.loads(df.to_json(orient="records"))
    with open(out_dir / "rounds.json", "w") as f:
        json.dump(rounds_records, f)

    latest = (
        df.sort_values("round")
        .groupby("player_id")
        .last()
        .reset_index()
    )
    players_records = json.loads(latest.to_json(orient="records"))
    with open(out_dir / "players.json", "w") as f:
        json.dump({"current_round": current_round, "players": players_records}, f)

    print(f"Wrote {len(rounds_records)} round rows and {len(players_records)} players to {out_dir}")


if __name__ == "__main__":
    main()
