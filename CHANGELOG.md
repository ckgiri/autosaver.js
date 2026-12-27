# Changelog

## 1.0.0 (2026-12-27)

First release.

- `autosave(form)` saves what the user types and restores it after a crash, a reload or a closed tab.
- Never saves passwords, card numbers, one-time codes, hidden fields and files.
- Deletes the draft when the form is sent or reset, and after 30 days.
- `restore: false` lets you ask the user first. `warn: true` asks before the page is closed with changes.
- Restored fields send events, so React, Vue and other frameworks follow. Fields that are added later are filled in too.
