# Security

autosaver.js has no dependencies and makes no network requests. It stores drafts in the browser of the user, by default in `localStorage`, where every script of the same site can read them. Passwords, card numbers, one-time codes, hidden fields and files are never stored. A field of this kind that is stored is a security problem, so please report it.

## Reporting a vulnerability

Please report security problems privately through [GitHub's private vulnerability reporting](https://github.com/ckgiri/autosaver.js/security/advisories/new), not in a public issue.

## Supported versions

| Version | Supported |
| ------- | --------- |
| 1.x     | ✅        |
