## Contest

<!-- One contest per pull request. Which file? -->
`contests/<id>.yaml`

## What changed

<!-- In plain words, what the rule is now and what Callboard did before. -->

## Sponsor's rules

<!-- Link and section, like "2027 rules, section 5.2". -->

## Fixture

<!-- Which contacts in fixtures/<id>/log.json show the change, and why each changed number in the expected files is right. -->

## Checklist

- [ ] One contest only
- [ ] Rules linked and section named
- [ ] Fixture added or updated, and `npm run fixture -- <id>` run
- [ ] I read the fixture diff line by line against the rules
- [ ] `npm run validate` and `npm test` pass
- [ ] Test data uses made-up calls and names only (see CONTRIBUTING.md)
