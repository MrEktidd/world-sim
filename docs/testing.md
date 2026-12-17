# Running World Sim checks

Run logic tests with `npm test`. They cover game state and do not require a browser.

For browser tests, serve the repo with `npm start` and run `npm run test:browser -- --list` to see the names. For example, `npm run test:browser -- cultivation` runs only the fresh research-to-porridge campaign. With no name, the command runs every browser suite in separate browser instances. The browser runner requires Playwright and Chrome; CI installs the pinned Playwright version.

GitHub Actions runs logic tests and each browser group independently: rendering, campaign/setup, geography/recovery, production, logistics, and cultivation. The aggregate **validate** status is green only when all groups pass. A failed group does not cancel its siblings; GitHub's **Re-run failed jobs** does not redo successful suites. Check the failed group's name and console output first. A deterministic game assertion or a reproducible UI break still needs a fix; don't substitute a retry for investigation.

Rendering alone uploads its preview, and each group prints its own start and elapsed time. The separate jobs make this faster in wall-clock time at the cost of more parallel runner time.
