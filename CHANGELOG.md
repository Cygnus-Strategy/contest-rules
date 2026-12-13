# Changelog

What changed for someone's score, log file or entry checks, release by release. Versions follow [semver](https://semver.org/); each is a tag on main.

## Unreleased

- The checks need Node.js 22 or later (`engines`), because Node.js 20 reached its end of life on 2026-04-30. CI runs Node.js 26.14.0. No score, log file or entry check changes.

## 1.2.0 (2026-12-10)

DX multipliers by DXCC entity, and multi-op categories with every operator in the log file.

- **ARRL 10-Meter and RTTY Roundup count DX multipliers by DXCC entity**, as their rules say (10-Meter 5.2.3, RTTY Roundup 5.2.2), instead of by call prefix. JA1 and JA2 are one multiplier now, so a score that counted them twice goes down; the score line no longer says "DX counted by prefix, an estimate".
  - Calls are placed by `data/dxcc.json`, made from AD1C's Big CTY (30 November 2026, MIT License) by `npm run dxcc`: 340 entities, 1,634 prefixes. Portable prefixes count where the station is (`W1AW/KH6` is Hawaii, `VP2E/N1TEST` Anguilla, `KL7FAKE/W4` the US); a call-area digit keeps the country; KG4 plus two letters is Guantanamo Bay and any other KG4 call is US.
  - 10-Meter: a maritime mobile's ITU region (1, 2 or 3) is a multiplier (5.2.4); aeronautical mobiles count for contact credit only. RTTY Roundup: the US and Canada are no DXCC multiplier, Alaska and Hawaii are, and a state of AK or HI counts as that entity, the same multiplier as a KL7 or KH6 sending a number. Maritime and aeronautical mobiles count for contact credit only.
  - A call no prefix matches counts as its own multiplier and is marked `check: 'dxcc-unknown'`; a W/VE station sending a number is marked `'location-expected'`. `tally()` contacts and `validate()` carry `check`.
- **Calls with a prefix in front** (`VP2E/N1TEST`, `F/N1TEST`) are valid calls now (`patterns.call`).
- **Multi-op categories:** ARRL 10-Meter multi-op one transmitter; RTTY Roundup multi-op one transmitter and multi-transmitter (two transmitter isn't offered: its log must say which transmitter made each contact); Sweepstakes multi-op (precedence M) and school club (precedence S); NAQP multi-two; ARRL VHF limited and unlimited multi-op; CQ VHF multi-op. Rovers (ARRL VHF, CQ VHF), Sweepstakes school clubs, Field Day and Winter Field Day may list operators too.
  - Setup's operator list (`cfg.ops`, calls separated by spaces or commas) goes in the Cabrillo OPERATORS lines, wrapped at 75 characters. Single-op logs still write the station's own call. `operatorsField()` says whether a log's category asks for the list; `operatorCalls()` reads it.
  - CATEGORY-OPERATOR is MULTI-OP for the multi-op categories, and for a rover or Field Day station that lists more than one operator. CATEGORY-TRANSMITTER comes from the category (TWO for NAQP multi-two, UNLIMITED for multi-transmitter and CQ VHF multi-op, LIMITED for ARRL VHF limited multi-op).
- **Fixtures:** a contest can have more than one (`fixtures/<id>-<name>/`, naming its contest). New: six multi-op fixtures; 10-Meter and RTTY Roundup gain DX contacts; rovers, Field Day and Winter Field Day list operators.
- The browser build grows from 54,984 to 85,361 bytes (12.5 to 24.6 KB gzipped), most of it the DXCC table.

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
