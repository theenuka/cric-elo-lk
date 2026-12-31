"""The corners of the Cricsheet format that made-up matches never hit."""
import json
from cricelo import parse


def test_odd_corners(tmp_path):
    P = {"X": ["A", "B", "C"], "Y": ["Z", "K"]}
    d = lambda bat=0, ex=0, **k: dict(batter="A", bowler="Z", non_striker="B", runs=dict(batter=bat, extras=ex, total=bat + ex), **k)
    raw = {"meta": {"data_version": "1.1.0"}, "info": {
        "dates": ["2024-07-01", "2024-07-02"], "gender": "male", "season": 2024, "teams": ["X", "Y"], "players": P,
        "outcome": {"result": "tie", "eliminator": "Y"}, "registry": {"people": {n: n * 8 for t in P.values() for n in t}}},
        "innings": [
            {"team": "X", "penalty_runs": {"post": 5}, "overs": [{"over": 0, "deliveries": [
                d(1, 1, extras=dict(noballs=1)), d(0, 4, extras=dict(byes=4)), d(0, 1, extras=dict(legbyes=1)),
                d(wickets=[dict(kind="caught", player_out="A", fielders=[dict(name="Sub", substitute=True)])]),
                d(wickets=[dict(kind="run out", player_out="B", fielders=[dict(name="K"), dict(name="Z")])]),
                d(wickets=[dict(kind="caught and bowled", player_out="C")])]}]},
            {"team": "Y", "forfeited": True},
            {"team": "Y", "super_over": True, "overs": [{"over": 0, "deliveries": [d(6)]}]}]}
    (tmp_path / "lpl").mkdir()
    (tmp_path / "lpl" / "1.json").write_text(json.dumps(raw))
    m = parse.load(tmp_path)[0][0]
    assert len(m.balls) == 6 and m.scores[0][:3] == ("X", 12, 3)          # five penalty runs count for the side
    assert [b.charged for b in m.balls[:3]] == [2, 0, 0]          # byes and leg byes are not the bowler's
    assert [b.hands for b in m.balls[3:]] == [(), ("KKKKKKKK", "ZZZZZZZZ"), ("ZZZZZZZZ",)]
    assert m.winner == "Y" and m.result.startswith("Match tied")
