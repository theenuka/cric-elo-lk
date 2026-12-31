# Cric Elo LK

Batting, bowling, all-round and fielding ratings for Sri Lankan domestic cricket in T20, List A and first-class, worked out ball by ball and kept up to date automatically.

## Run it

```bash
pip install -r requirements.txt
python -m cricelo sample      # made-up players, to see it working
python -m cricelo build --force
node web/build.mjs            # full site in dist/
python -m http.server -d dist
```

With real matches:

```bash
python -m cricelo fetch       # or: python -m cricelo import lpl_json.zip mct_json.zip mcl_json.zip mlt_json.zip
python -m cricelo audit       # count everything again from the raw files and compare
python -m cricelo tune        # try settings; they live in cricelo/config.py
python -m cricelo backtest    # compare the rating with plain averages
python -m cricelo freeze      # lock the 0-1000 scale so 700 means the same next year
python -m cricelo build --force
```

## How a rating is made

1. **Ball.** Runs against what that phase normally brings, minus the price of a wicket at that moment. The price comes from a runs-to-come curve fitted on Sri Lankan innings, so losing a wicket in over 2 costs more than in over 19.
2. **Match impact.** In T20 and List A, part of the value is how far the ball moved the chance of winning.
3. **Conditions.** Ground and match scoring level are taken out, then the opponent's own rating is added back.
4. **Innings.** Balls are added up from a tail-ender's level, which is zero. Good work in a win earns up to 25% more, by the player's share of it. One freak day is capped.
5. **Rating.** Recent form (an innings loses half its weight in a year) blended with the whole career, on the ICC-style 0 to 1000 scale. New players are damped for 20 innings. Missing matches costs nothing.

Overseas LPL players are not ranked, but they count as opponents. Anyone who has played for a Sri Lankan club is ranked, plus the players marked `local` in `people.json`.

Fielding is rated from dismissals only (catches, stumpings, run-outs), weighted by the price of the wicket, with wicketkeepers measured against wicketkeepers. All-rounder rating is batting x bowling / 1000.

All the numbers are in `cricelo/config.py`.

## Automatic updates

`.github/workflows/update.yml` runs every three hours on GitHub's servers:

1. Asks Cricsheet whether any of the four tournaments changed. If not, it stops there.
2. Recalculates every rating, then checks the result. A jump of more than 150 points per new innings, or too many new names in a top 10, holds the update and opens an issue. Look at it, then run the workflow by hand with **force**.
3. Builds the pages and publishes them to GitHub Pages.
4. Pages that are already open pick up the new numbers within about 15 minutes, without a reload.

The first run with real matches also writes `data/scale.json`, which fixes the 0 to 1000 scale. Delete it only if you retune the formula.

### Newer first-class matches

Cricsheet releases club matches some time after they are played. With a free [cricketdata.org](https://cricketdata.org) key in the `CRICKETDATA_KEY` secret (**Settings > Secrets and variables > Actions**), the update also looks there once a day for finished first-class matches and rates them from the scorecard. Each card is checked first (runs, wickets and balls have to add up) and kept in `data/cards`. It gives way to the ball-by-ball match when that arrives. T20 and List A wait for Cricsheet, because there the over matters and a scorecard does not show it.

### Career totals

`python -m cricelo careers` reads whole-career figures for Sri Lanka internationals from the statistics box of their Wikipedia article (CC BY-SA 4.0), once a week, into `data/careers.json`. An article is used only when its highest score or best bowling and its match counts agree with our own count of the player's internationals. If a player's article has a different title, add `"article"` to his entry in `people.json`. The totals are for the player page and never touch a rating.

### Adding a result by hand

Add a line to `results.json` when a match has finished but is not in Cricsheet yet, then push to `main`:

```json
{"d": "2026-12-27", "to": "2026-12-30", "f": "fc", "e": "Major League", "t": ["Colts Cricket Club", "Kurunegala Youth Cricket Club"], "i": [[0, "470"], [1, "292"], [1, "293"], [0, "116/1"]], "won": "Colts Cricket Club", "by": ["wickets", 9], "v": "SSC Ground, Colombo", "src": "https://..."}
```

- `d` and `to` are the first and last day, `f` is `t20`, `od` or `fc`, and `t` uses the club names already in the file.
- `i` lists the innings in order: `0` or `1` for the team in `t`, then the score. `470` is all out, `193/6d` is declared.
- `by` is `["runs", n]`, `["wickets", n]` or `["innings", n]`. Leave out `won` and `by` for a draw, and use `"note": "Match abandoned"` where that fits. Add `"dls": true` for a rain-rule result.
- `src` is the page the score came from. `python -m pytest tests/test_rules.py` checks that every score adds up to the stated result.

### Weekly post

`Actions > Weekly post` draws three pictures (top five batters, bowlers and all-rounders) with a caption and the site address. It uses the format with matches that week; in quiet weeks the formats take turns. It runs on Mondays at 6:41 pm Colombo time and posts to Facebook and Instagram once it is connected. Run it by hand to see the pictures without posting.

To connect it:

1. Create the Facebook Page. Make the Instagram account a professional account and link it to the page.
2. At [developers.facebook.com](https://developers.facebook.com/apps) create an app, and add the page and Instagram use cases. Under **App settings > Basic** use `<site address>/privacy/` as the privacy policy, then switch the app to **Live**. While it is in development mode only you can see what it posts.
3. In the Graph API Explorer create a user token with `pages_show_list`, `pages_manage_posts`, `pages_read_engagement`, `instagram_basic` and `instagram_content_publish`. Extend it in the Access Token Debugger, then open `me/accounts` with the extended token and copy the page's `access_token`.
4. Save that as the repository secret `META_PAGE_TOKEN`, under **Settings > Secrets and variables > Actions**. Never put it in a file.
5. Run **Weekly post** with *Post it* switched on. `data/social/last.json` keeps the week, so nothing goes out twice.

With a domain of your own, set the repository variable `SITE_URL` to it. Add the page addresses under `social` in `site.config.json` to show them in the footer.

### Trying a change

Push to the `lab` branch, or run **Actions > Lab**. It checks the data and tries the formula on the real matches, and never touches the site.

### Setting it up

1. Push this folder to a public GitHub repository, on `main`.
2. **Settings > Pages > Source: GitHub Actions.**
3. **Actions > Update ratings > Run workflow.** The run summary shows how the ratings did against plain averages.

For a custom domain, add it under Settings > Pages and point a CNAME record at `<user>.github.io`. No keys or secrets are needed.

## Before going public

- Career records on the player pages (`cricelo/records.py`) come from the same files plus Sri Lanka's men's internationals. They are shown for information and are not part of the rating.
- `people.json` holds facts Cricsheet does not have, by player id: the name people use (`WIA Fernando` is Avishka Fernando), a club move made before the first match for the new club, `local` for Sri Lankans only seen in the LPL, and `overseas` for guests in club cricket.
- `results.json` lists matches that have been played but whose ball-by-ball data is not out. They show straight away as "Not rated yet" and disappear when the full match arrives. The build stops if the scores do not add up to the stated result.
- `clubs.json` holds colours for the made-up clubs. Real clubs get plain colour tags until you add them there, using the club name exactly as Cricsheet writes it.
- Cricsheet data is [ODC-BY 1.0](https://cricsheet.org/licensing/). The credit in the footer has to stay.
- Photos: see `photos/README.md`.
