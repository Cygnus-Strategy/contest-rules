# AGENTS.md

## Sadr

### Build and test
- Run `npm ci --ignore-scripts`, then `npm run validate`, `npm run build -- --check` and `npm test`, as CI does. Passing is 0 failures. 3 rover fixtures skip the sent-exchange test on purpose.

### Toolchain
- npm with `min-release-age=7` and `save-exact=true` in .npmrc. CI pins Node in .github/workflows/test.yml `node-version`, and the floor is `engines.node` in package.json.
