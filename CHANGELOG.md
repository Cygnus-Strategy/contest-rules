# Changelog

What changed for someone's score, log file or entry checks, release by release. Versions follow [semver](https://semver.org/); each is a tag on main.

## 1.1.0 (2026-12-10)

Callboard now runs this package directly (the browser build below) instead of its own copy. No score, multiplier, dupe or Cabrillo output changed: every fixture's score and Cabrillo file are byte for byte what they were, regenerated from Callboard's page and checked against it with thousands of random logs.

- **Browser build:** `npm run build` writes `dist/callboard-rules.js`, one script with no dependencies that sets `ContestRules`: the engine, every contest compiled from YAML to JSON (no YAML parser in the browser), `shared` and `version`. It is committed and CI checks it is current.
- **Score text** matches Callboard's wording: "1 point", "2 points" and "including 3 you activated" instead of "1 points" and "incl.". Score texts can now say `{points:point}` for a counted word.
- **Labels:** "Multipliers" instead of "Mults" (10-Meter, RTTY Roundup, NAQP); "Points" instead of "km pts" (222 MHz).
- **tally()** also returns `count` (contacts that score), `practiceCount` (every contact outside the operating windows) and `scoreMultipliers` (the multiplier the score uses, an ARRL VHF rover's own grids included).
- **validate()** also returns `sent` (what you would send) and `worked` (the earlier contacts with the same dupe key, which Callboard uses for its "different grid, add /R" hint).
- `ajv` is now a dev dependency only.

## 1.0.0 (2026-12-10, not tagged)

The 16 contests, the engine and the fixtures as first published, then brought up to Callboard's test-pass fixes (pull request #1): practice contacts scored apart, contacts outside the category left out, 10 GHz rework distance, serial numbers counted per period, and the Cabrillo header fixes listed there.
