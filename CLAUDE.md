# Marketplace Tracker: notes for Claude

- **PUBLIC repo** (`keithsmcorp/marketplace-tracker`). Never commit personal data, saved Facebook pages
  (`*.htm`, `*_files/`), the original handoff note, or any keys. Check `git status` before every commit.
- Plain HTML/JS/CSS, no frameworks, no build step. The owner isn't a developer: keep code plain and commented.
- Local test server port: **8740** (`start-marketplace-tracker.bat`, or `.claude/launch.json`).
- `web/` is what GitHub Pages serves.
- All map/geocoding/routing calls go through `web/geo.js`. All Facebook page selectors go in
  `extension/selectors.js`.
- Never log into Facebook or fetch Facebook pages. The sample pages in this folder (git-ignored)
  are for writing selectors.
- See SPEC.md for decisions and roadmap; README.md for how to run.
