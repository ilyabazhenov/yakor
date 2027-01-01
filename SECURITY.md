# Security

English · [Русский](SECURITY.ru.md)

Yakor changes who your computer trusts, so its bugs matter.

**Found a vulnerability?** Please do not open a public issue. Send a [private report on GitHub](https://github.com/ilyabazhenov/yakor/security/advisories/new). Do not attach certificates, keys or addresses of your company: a description and a throwaway certificate are enough.

**This repository never holds certificates or keys**, not even test ones: the tests create their own and delete them. `scripts/kit/leaks.mjs` enforces this before every commit and push.

Before your first commit, run `npm ci && npm run setup` to turn these checks on. Sign in with `gh auth login` first, or set a GitHub noreply address in `user.email`: a personal address will not go through. List the names that must not be published in `~/.config/product-kit/private-words`, one per line. A list in `.git/info/private-words` replaces it for this repository. Without a list the commit will not go through, and `npm run leaks`, which checks the whole history, needs the first one.

Run `npm run setup` again whenever `scripts/kit` changes: Git runs a copy of the check from `.git/hooks`. If the command says that hooks are already in `.githooks`, run `git config --unset core.hooksPath` first. With the old setting Git checks nothing on branches without that folder and does not tell you; `npm run setup` on an old branch brings the setting back.
