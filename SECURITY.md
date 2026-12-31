# Security

English · [Русский](SECURITY.ru.md)

Yakor changes who your computer trusts, so its bugs matter.

**Found a vulnerability?** Please do not open a public issue. Send a [private report on GitHub](https://github.com/ilyabazhenov/yakor/security/advisories/new). Do not attach certificates, keys or addresses of your company: a description and a throwaway certificate are enough.

**This repository never holds certificates or keys**, not even test ones: the tests create their own and delete them. `scripts/leaks.mjs` enforces this before every commit and push.

Before your first commit, run `npm ci && npm run setup` to turn these checks on. List the names that must not be published in `.git/info/private-words`, one per line. Without that list the commit will not go through.
