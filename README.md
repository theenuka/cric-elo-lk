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
python -m cricelo tune        # pick wicket share and decay, then set them in cricelo/config.py
python -m cricelo backtest    # compare the rating with plain averages
python -m cricelo freeze      # lock the 0-1000 scale so 700 means the same next year
python -m cricelo build --force
```

## How a rating is made

1. **Ball.** Runs against what that phase normally brings, minus the price of a wicket at that moment. The price comes from a runs-to-come curve fitted on Sri Lankan innings, so losing a wicket in over 2 costs more than in over 19.
2. **Conditions.** Ground and match scoring level are taken out, then the opponent's own rating is added back.
3. **Innings.** Balls are added up from a tail-ender's level, which is zero. A good innings in a win counts 10% more. One freak day is capped.
4. **Rating.** A moving average, older innings fading 3% each, put on the ICC-style 0 to 1000 scale. New players are damped for 14 innings (20 in first class). Missing your club's matches costs 2% (T20), 0.5% (List A) or 1% (first class).

Fielding is rated from dismissals only (catches, stumpings, run-outs), weighted by the price of the wicket, with wicketkeepers measured against wicketkeepers. All-rounder rating is batting x bowling / 1000.

All the numbers are in `cricelo/config.py`.

## Automatic updates

`.github/workflows/update.yml` runs every three hours on GitHub's servers:

1. Asks Cricsheet whether any of the four tournaments changed. If not, it stops there.
2. Recalculates every rating, then checks the result. A jump of more than 150 points per new innings, or too many new names in a top 10, holds the update and opens an issue. Look at it, then run the workflow by hand with **force**.
3. Builds the pages and publishes them to GitHub Pages.
4. Pages that are already open pick up the new numbers within about 15 minutes, without a reload.

The first run with real matches also writes `data/scale.json`, which fixes the 0 to 1000 scale. Delete it only if you retune the formula.

### Setting it up

1. Push this folder to a public GitHub repository, on `main`.
2. **Settings > Pages > Source: GitHub Actions.**
3. **Actions > Update ratings > Run workflow.** The run summary shows how the ratings did against plain averages.

For a custom domain, add it under Settings > Pages and point a CNAME record at `<user>.github.io`. No keys or secrets are needed.

## Before going public

- `names.json` maps Cricsheet player ids to the names people use (`WIA Fernando` is Avishka Fernando). Players not listed keep their scorecard initials. Search finds both.
- `clubs.json` holds colours for the made-up clubs. Real clubs get plain colour tags until you add them there, using the club name exactly as Cricsheet writes it.
- Cricsheet data is [ODC-BY 1.0](https://cricsheet.org/licensing/). The credit in the footer has to stay.
- Photos: see `photos/README.md`.
