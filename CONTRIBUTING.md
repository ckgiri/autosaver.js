# Contributing to autosaver.js

Thanks for helping. Small, focused pull requests are the easiest to review.

## Good first contributions

- **A field that is not saved or restored.** Add the case to [test/autosaver.test.js](test/autosaver.test.js), then fix it.
- **A secret that is saved.** Please report it as described in [SECURITY.md](SECURITY.md).

## How it works

Everything is in [src/index.ts](src/index.ts). It remembers what was in the form at the start and saves only the fields that differ. A restored draft is written with the setter of the browser and real events, because React ignores other changes.

The package must load without a page, for server rendering.

## Setup

```sh
git clone https://github.com/ckgiri/autosaver.js.git
cd autosaver.js
npm install
npm test
```

Node 22 or newer is recommended for development. `npm run demo` serves the demo page.

The demo page is [docs/index.html](docs/index.html). GitHub Pages serves the `docs` folder. After changes in `src`, run `npm run build:site` and commit the copy in `docs`.

## Checks

`npm run check` runs lint, formatting, types, tests with coverage, and package checks. Run `npm run format` to fix formatting.

`npm run test:browser` tests real browsers, with React and Vue. Install them once with `npx playwright-core install chromium firefox webkit`.

## Releasing

1. Update the version in `package.json` and add a section to `CHANGELOG.md`.
2. Commit, then push a tag such as `v1.0.1`. The release workflow publishes to npm and creates the GitHub release.
