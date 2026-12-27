# Papercut

Read [CLAUDE.md](CLAUDE.md) for the shared module map and coding rules. [README.md](README.md) covers setup, recovery and testing. Keep one map for both tools.

- Start with `git status -sb`, `git log -3 --oneline` and `python3 -B server/doctor.py`. Check the current branch before work or a push. Never push local setup changes with an unrelated PR.
- Keep production data, models, build outputs and local notes out of commits. Use the demo for tests. Never run a second service on production data.
- Run `npm run lint` and `npm test` before handoff. Report failures and skips separately. The doctor checks availability, the tests exercise behavior.
- When switching tools, record the branch, commit, test results and outstanding work. Rebuild the editor after changing its source. Restart the service after Python changes. Rebuild the Mac wrapper only for native or logo changes.
