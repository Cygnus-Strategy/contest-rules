# contest-rules

The contest rules behind [Callboard](https://callboard.club), a free ham radio contest logger that runs in your browser.

Each file in `contests/` describes one contest: the exchange, bands and modes, what counts as a dupe, what counts as a multiplier, points per contact, the operating dates, the log deadline, the Cabrillo header and how to send in your log. The small engine in `engine/` turns a log and a contest file into a score, a Cabrillo file and, for Field Day, a dupe sheet.

Contest rules change. When a sponsor changes a rule, a pull request here is how the fix gets into Callboard. Corrections from people who know a contest well are welcome.

## Contests

| File | Contest | Sponsor | Edition | Not confirmed yet |
| --- | --- | --- | --- | --- |
| `arrl-vhf-jan` | ARRL January VHF | ARRL | 2027 | |
| `arrl-vhf-jun` | ARRL June VHF | ARRL | 2027 | |
| `arrl-vhf-sep` | ARRL September VHF | ARRL | 2027 | |
| `cq-vhf` | CQ WW VHF (SSB, CW, FM) | CQ magazine | 2027 | Log deadline, estimated from last year |
| `cq-vhf-dg` | CQ WW VHF (Digital) | CQ magazine | 2027 | Log deadline, estimated from last year |
| `arrl-222` | ARRL 222 MHz and Up Distance | ARRL | 2027 | Cabrillo tag `ARRL-222` |
| `arrl-10g` | ARRL 10 GHz and Up | ARRL | 2027 | |
| `arrl-fd` | ARRL Field Day | ARRL | 2027 | Cabrillo tag `ARRL-FD`; dates follow the usual rule, 2027 rules not out yet |
| `wfd` | Winter Field Day | Winter Field Day Association | 2027 | |
| `arrl-ss-cw` | ARRL Sweepstakes (CW) | ARRL | 2027 | |
| `arrl-ss-ph` | ARRL Sweepstakes (Phone) | ARRL | 2027 | |
| `arrl-10m` | ARRL 10-Meter Contest | ARRL | 2026 | |
| `arrl-rtty` | ARRL RTTY Roundup | ARRL | 2027 | Cabrillo tag `ARRL-RTTY` |
| `naqp-cw` | NAQP (CW) | National Contest Journal (NCJ) | 2027 | Dates follow the usual rule, 2027 rules not out yet |
| `naqp-ssb` | NAQP (SSB) | National Contest Journal (NCJ) | 2027 | Dates follow the usual rule, 2027 rules not out yet |
| `naqp-rtty` | NAQP (RTTY) | National Contest Journal (NCJ) | 2027 | Dates follow the usual rule, 2027 rules not out yet |

Anything not confirmed is marked in the contest file (`unconfirmed` on an edition, `tagConfirmed: false` on a Cabrillo tag), and Callboard shows a note about it on its Submit page.

## How Callboard uses this

These files and this engine are the rules Callboard runs in your browser: Callboard loads `dist/callboard-rules.js`, this package's browser build, from a tagged release. As you log, the engine checks the call and exchange, says whether a contact is a dupe or a new multiplier, and keeps the score. When the contest is over it writes the Cabrillo file (and the Field Day dupe sheet) that you send to the sponsor. Nothing about your log leaves your browser to do this.

A change merged here reaches callboard.club like this:

1. The pull request is reviewed and merged here.
2. A maintainer releases it: the version in `package.json` and a `CHANGELOG.md` entry, `npm run build`, then a tag like `v1.2.0` on main.
3. Callboard moves its pinned version to the new tag, copies the new build into its site, runs its tests (every fixture here is run through the Callboard page too) and deploys.

So a fix usually reaches callboard.club within days of its release, not with some later app update.

The score Callboard shows is a claimed score. The sponsor's log checking decides the final one.

## What's here

```
contests/<id>.yaml     one file per contest
data/shared.yaml       lists (ARRL sections, states, provinces, NAQP prefixes), bands, modes
data/dxcc.json         DXCC entities and their call prefixes, from AD1C's Big CTY (npm run dxcc refreshes it)
schema/                JSON Schemas for the YAML files
engine/                validate, tally, cabrillo, dupeSheet: plain JavaScript, no dependencies
fixtures/<id>/         a made-up log per contest with its exact expected score and Cabrillo file
fixtures/<id>-<name>/  more made-up logs for a contest (a multi-op category, say), naming the contest in log.json
dist/                  callboard-rules.js, the browser build (npm run build; committed, checked in CI)
scripts/               validator, YAML loader, fixture updater, browser build, DXCC table refresh
test/                  node --test suites
```

The engine is pure: no DOM, no storage, no network and no clock. Every time it uses comes from the log you pass in. Rules the YAML can't say on its own (Winter Field Day objectives, an ARRL VHF rover's own grids, a DX serial standing in for a location) are small named functions in `engine/named.js`, and contest files refer to them by name.

## Using the engine

```js
import { loadContest } from 'contest-rules/load';   // Node: reads the YAML
import { tally, cabrillo, validate } from 'contest-rules';

const contest = loadContest('naqp-cw');
const log = {
  cfg: { call: 'N0CALL', cat: 'SO', power: 'LOW', opname: 'SAM', nloc: 'CO', name: 'Sam Example', email: 'n0call@example.com' },
  qsos: [
    { id: 1, t: '2027-01-09T18:01Z', band: '20', mode: 'CW', call: 'N1TEST', x: ['ALEX', 'NY'], s: ['SAM', 'CO'] },
  ],
};
tally(contest, log).score;                // 1
cabrillo(contest, log, { createdBy: 'My logger 1.0' });
validate(contest, log, { call: 'W2DEMO', band: '20', mode: 'CW', x: ['ADA', 'FL'] });
```

`tally()` also gives `count` (contacts that score), `practiceCount`, `outside` and the practice contacts' own score; `validate()` gives the exchange you would send (`sent`) and the contacts it would repeat (`worked`).

DX multipliers in the ARRL 10-Meter Contest and RTTY Roundup count DXCC entities, as their rules say: `dxcc(call, shared.dxcc)` gives a call's entity (`JA1DEMO` and `JA2DEMO` are both Japan, `W1AW/KH6` is Hawaii, `VP2E/N1TEST` is Anguilla). A call no prefix matches counts as its own multiplier, and the contact carries `check: 'dxcc-unknown'` so a logger can ask the operator to look again. `check` is also `'location-expected'` when a W/VE station sent a number instead of its state, and `'itu-region'` when a maritime mobile sent something other than ITU region 1, 2 or 3.

Multi-op categories ask for every operator's call: `operatorsField(contest, log)` says whether a log's category wants them (`'required'`, `'optional'` for a rover or Field Day, `''` for single op), and `cabrillo()` writes `cfg.ops` (calls separated by spaces or commas) to the OPERATORS lines.

In a browser, use the build: one script with no dependencies that holds the engine and every contest, already compiled from YAML to JSON, so no YAML parser ships to the browser.

```html
<script src="callboard-rules.js"></script>
<script>
  const { contests, tally } = ContestRules;   // also ContestRules.version and ContestRules.shared
  tally(contests['naqp-cw'], log).score;
</script>
```

Or resolve each contest yourself with `resolveContest(parsedYaml, parsedShared)` from `engine/index.js`.

## Proposing a change

- **A rule changed, or Callboard has it wrong:** open an issue with the "Contest rule changed" form, or send a pull request. Link the sponsor's rules.
- **A contest you'd like added:** open an issue with the "Add a contest" form.

[CONTRIBUTING.md](CONTRIBUTING.md) explains the file format, the fixtures and how review works. In short: one contest per pull request, cite the sponsor's rules, and add or update the fixture. A person reviews and approves every merge, because a wrong rule can cost someone their score.

## Running the checks

You need Node.js 20 or later.

```
npm ci
npm run validate     # every contest file against the schema
npm test             # schema, fixtures, engine, and the browser build against the fixtures
npm run build        # rewrite dist/callboard-rules.js after changing contests/, data/ or engine/
```

## License

BSD 3-Clause. See [LICENSE](LICENSE).

`data/dxcc.json` is made from the Big CTY country file by Jim Reisert, AD1C ([country-files.com](https://www.country-files.com/big-cty/)), under the MIT License. Its notice is in the file and at the top of `dist/callboard-rules.js`.
