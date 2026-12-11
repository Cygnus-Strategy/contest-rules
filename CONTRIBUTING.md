# Contributing

Thank you for helping keep these rules right. A wrong rule can cost someone their score, so every change is checked against the sponsor's own rules and approved by a person before it merges.

## The short version

1. **One contest per pull request.** If a sponsor changed two contests, send two pull requests.
2. **Cite the sponsor's rules.** Link the rules page or PDF and name the section, like "2027 rules, section 5.2". A rule from memory or from another logger isn't enough.
3. **Add or update the fixture.** Every contest has a made-up log in `fixtures/<id>/` with its exact expected score and Cabrillo file. Change it so it shows your rule working.
4. **Run the checks:** `npm ci`, `npm run build`, `npm run validate` and `npm test`. Commit `dist/` with your change.
5. **A person approves every merge.** CODEOWNERS asks for a review automatically. Nothing merges on a green check alone.

## Making a change

1. Edit `contests/<id>.yaml`.
2. If the rule changes the score or the Cabrillo file, add contacts to `fixtures/<id>/log.json` that show it. For example, if 2 m now counts 3 points, make sure the log has a 2 m contact.
3. Run `npm run fixture -- <id>`. It rewrites the expected outputs from your change.
4. Read the diff of `fixtures/<id>/` line by line and check it against the sponsor's rules. That diff is what your reviewer checks too, so say in the pull request why each changed number is right.
5. Run `npm run build` (it rewrites `dist/callboard-rules.js`, the copy browsers load), then `npm run validate` and `npm test`.

### A new year

Add an entry to `editions` with the new dates and log deadline. Keep the old ones. If the sponsor hasn't published the new rules yet, add `unconfirmed` with a short note saying what is guessed, like `Dates follow the usual rule; 2028 rules not out yet`. Callboard shows that note. Remove it once the rules are out.

### A new contest

Open an "Add a contest" issue first so we can agree it fits. Then copy the contest file most like it, give it a new `id` (lower case, words joined with hyphens, the same as the file name), and write a fixture: copy another `log.json`, change it to fit, run `npm run fixture -- <id>`, and check every expected number by hand against the rules.

If the rule can't be said with the fields below, it needs a small named function in `engine/named.js`. Keep it short and pure, add its name to `schema/contest.schema.json`, and explain it in the pull request.

### The DXCC table

`data/dxcc.json` is made by `npm run dxcc` from the newest [Big CTY](https://www.country-files.com/big-cty/) release (or `npm run dxcc -- <bigcty-YYYYMMDD.zip>` for one you downloaded). It keeps every DXCC entity and its prefixes, and leaves out the file's exact-call exceptions except the international organizations' 4U stations. Refresh it when a new entity or prefix matters for a contest, read the diff, run the tests and say in the pull request which release it is.

### More than one fixture for a contest

A contest's own fixture is `fixtures/<id>/`. To show a second category working (a multi-op entry, say), add `fixtures/<id>-<name>/` with `"contest": "<id>"` in its `log.json`. The tests, `npm run fixture -- <id>-<name>` and Callboard's page test treat it like any other fixture.

## Test data

Fixtures must not contain real people. Use calls that can't be issued, like `N0CALL`, `N1TEST`, `W2DEMO`, `K3FAKE` or `JA1DEMO` (four-letter suffixes after a single-letter US prefix are never issued). Use `example.com` for email and made-up names like Sam, Alex and Ada. Don't use your own call, a friend's call or anyone's address.

## The contest file

The schema in `schema/contest.schema.json` is the full reference. Field by field:

| Field | What it is |
| --- | --- |
| `id` | Stays the same forever. Callboard stores it in saved logs. |
| `name`, `group`, `sponsor` | Shown in Callboard's contest list. |
| `source` | Link to the sponsor's rules. |
| `vhf`, `sixCharGrid` | Grid contests. Turns on Callboard's distance hints and GPS grid. `sixCharGrid` asks for a 6 character grid of your own. |
| `bands`, `defaultBands`, `modes` | Band ids come from `data/shared.yaml`. Modes are `PH`, `FM`, `CW`, `DG` and `RY`. |
| `setup` | Questions Callboard asks in Setup. Each is a key in the log's `cfg`, like `sec` or `chk`. |
| `setupChoices` | Choices for a setup question, as a list or as named lists. |
| `categories` | Entry categories. `cabrillo` holds the CATEGORY-* values (`transmitter` is CATEGORY-TRANSMITTER, ONE when left out). `rover`, `fmOnly`, `bands` and `modes` change what the category may do; `powers` lists the power levels it allows; `operators: required` (multi-op) or `optional` (a rover with a co-operator) asks for every operator's call. |
| `powers` | Power levels offered in Setup. |
| `exchange.received` | What the other station sends, in order. Each field has a `pattern` (a JavaScript regular expression), or `lists` and `values` of allowed entries, or both. `orNumber` also accepts a serial. `default` fills an empty field by mode, like RST. |
| `exchange.sent` | What you send: `grid`, `serial`, `{config: <setup key>}`, `{fixed: '599'}`, `{byMode: ...}` or the Sweepstakes `precedence`. |
| `dupe` | Parts that make up a contact's dupe key. Two contacts with the same key are dupes. |
| `multiplier` | `label` for the score panel, `key` parts for a multiplier, and `skip` for contacts that are never multipliers. |
| `points` | Points per contact: `fixed`, `byBand`, `byMode`, `byModeGroup` (FM counts as phone) or `distance` (kilometers times a band factor). |
| `score` | `method` names how points and multipliers combine. `text` is the line under the score. |
| `objectives` | Winter Field Day objectives. `auto` ones are counted from the log. |
| `editions` | Per year: operating `windows` in UTC (the `end` minute is included) and the `logDeadline`. |
| `cabrillo` | The CONTEST tag, header style and QSO line details. `tagConfirmed: false` while the tag isn't in the sponsor's own rules. |
| `submission` | Where and how to send the log. `steps` are plain sentences with `[text](url)` links. |
| `maintainers` | GitHub handles of people who look after this contest. Empty is fine. |

Key parts (`dupe` and `multiplier.key`) are `band`, `mode`, `modeGroup`, `call`, `baseCall` (the call without anything after a slash), or `{exchange: n}` and `{sent: n}` for a field, counted from 0. A part can add `chars: 4` (first 4 characters), `when: their-call-is-rover` or `when: my-log-is-rover` (left out otherwise), `whenNumber` (a number in place of a location becomes something from the call: `dx-prefix` is DX plus the call's prefix, `arrl-10m-dx` and `arrl-rtty-dx` the call's DXCC entity as those contests count them) or `callRule` (`naqp-hi`, `arrl-rtty-ak-hi`).

## Releases and how a fix reaches Callboard

Callboard runs a tagged release of this repo, not main. After a change merges, a maintainer releases it:

1. Bump `version` in `package.json` (semver: a fix or a rule change for a new year is a patch or minor; a change to the engine's API that breaks callers is major) and add a `CHANGELOG.md` entry saying what changes for someone's score or log file.
2. `npm run build`, `npm run validate`, `npm test`. The build writes the version into `dist/callboard-rules.js`.
3. Merge that to main, then tag it: `git tag v1.2.0 && git push origin v1.2.0`. Never move or reuse a tag.

Callboard then moves its pin to the new tag, copies the build into its site, runs every fixture here through its page, and deploys to callboard.club.

## Becoming a maintainer

If you know a contest well and want to look after it, say so in an issue. A maintainer is listed in the contest's `maintainers` and gets a line in `.github/CODEOWNERS`, so their review is requested on changes to that contest. The default owner still approves merges.

## Conduct

Be kind and assume good faith. Contest rules are fiddly, and everyone here is trying to get them right.
