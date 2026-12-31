"""Every number a person might want to argue about lives here."""

FORMATS = {
    "t20": dict(
        label="T20", overs=20, phases=(6, 15),
        decay=0.97,            # weight of each older innings
        half_life=365,         # days for an old innings to lose half its weight
        impact=0.25,           # how much of a ball's value is its effect on the chance of winning
        damp=(0.40, 20),       # share of points shown after innings 1, innings needed for 100%
        career=6.0,            # weight of the whole career, in innings, next to recent form
        settle=8.0,            # ordinary innings mixed into recent form, so one day moves it less
        window_days=365,       # must have played inside this window to be ranked
        min_innings=8,
        # cap: one freak day cannot rewrite a rating (runs, batting and bowling)
        # prior: ordinary innings mixed in, so ratings move slowly at first
        skill_balls=90, prior=12.0, cap=(26, 9)),
    "od": dict(
        label="List A", overs=50, phases=(10, 40),
        decay=0.97, half_life=365, impact=0.20, damp=(0.40, 20), career=6.0, settle=8.0, window_days=365,
        min_innings=8, skill_balls=150, prior=12.0, cap=(42, 18)),
    "fc": dict(
        label="First-class", overs=None, phases=(),
        decay=0.97, half_life=365, damp=(0.40, 20), career=6.0, settle=8.0, window_days=455,
        min_innings=8, skill_balls=300, prior=12.0, cap=(65, 30)),
}

# Fielding: share of the wicket's price that goes to the fielder. Cricsheet records who took
# part in a dismissal, not dropped catches or runs saved, so this is a rating of dismissals.
FIELD_SHARE = {"caught": 0.35, "caught and bowled": 0.35, "stumped": 0.45, "run out": 0.70}
FIELD_PRIOR, FIELD_MIN = 20.0, 15      # dismissals are rare, so it takes longer to earn a rating

# Cricsheet download -> (tournament, format). Files live in data/raw/<key>/.
LPL = "Lanka Premier League"
TOURNAMENTS = {
    "lpl": (LPL, "t20"),
    "mct": ("Major Clubs T20", "t20"),
    "mcl": ("Major Clubs Limited Over", "od"),
    "mlt": ("Major League", "fc"),
}

WICKET_SHARE = 0.5        # share of a wicket's price charged to the ball; retune with `python -m cricelo tune`
WIN_BONUS = 0.25          # most a match-winning performance can gain
WIN_SHARE = 0.30          # share of the side's good work that earns the whole bonus
TOP_ANCHOR = 0.85         # the 99th percentile player lands on 850
BOWLER_WICKETS = {"bowled", "caught", "caught and bowled", "lbw", "stumped", "hit wicket"}
NOT_OUT_KINDS = {"retired hurt", "retired not out"}

# An update is held when any of these is crossed.
MAX_JUMP = 150            # rating points per new innings
MAX_TOP10_CHANGES = 5
