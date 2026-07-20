"""Shared team identity mapping between SuperCoach and tryline.com.au."""

# SuperCoach team abbreviation -> tryline.com.au team_id
TEAM_MAP = {
    "BRO": 8, "BUL": 7, "CBR": 15, "DOL": 17, "GCT": 14, "MEL": 6, "MNL": 2,
    "NEW": 12, "NQC": 5, "NZL": 9, "PAR": 10, "PTH": 4, "SHA": 16, "STG": 11,
    "STH": 3, "SYD": 1, "WST": 13,
}
TRYLINE_ID_TO_TEAM = {v: k for k, v in TEAM_MAP.items()}

# tryline.com.au team page slug -> SuperCoach team abbreviation
TRYLINE_SLUG_TO_TEAM = {
    "brisbane-broncos": "BRO",
    "canterbury-bankstown-bulldogs": "BUL",
    "canberra-raiders": "CBR",
    "dolphins": "DOL",
    "gold-coast-titans": "GCT",
    "melbourne-storm": "MEL",
    "manly-warringah-sea-eagles": "MNL",
    "newcastle-knights": "NEW",
    "north-queensland-cowboys": "NQC",
    "new-zealand-warriors": "NZL",
    "parramatta-eels": "PAR",
    "penrith-panthers": "PTH",
    "cronulla-sutherland-sharks": "SHA",
    "st-george-illawarra-dragons": "STG",
    "south-sydney-rabbitohs": "STH",
    "sydney-roosters": "SYD",
    "wests-tigers": "WST",
}

ALL_TEAMS = sorted(TEAM_MAP.keys())
