# Working on TsubuNova

## Changes

- Start a topic branch from the current `main`. Open a pull request for every change. Never push directly to `main`. All changes require CI.
- Follow [CONTRIBUTING.md](CONTRIBUTING.md). Review the final diff and wait for the required checks and resolved conversations before merging. The repository removes merged branches automatically.
- Only merge owner-authored PRs without a separate human review. The owner-only PR exception to the code owner rule applies to those PRs. For any other author (including bots), verify that @HarukiExplorer personally approved the current head on GitHub before merging. Never approve on the owner's behalf or bypass checks.
- Update the English, Japanese, Simplified Chinese and Korean READMEs with each update in the same PR. Describe what changes for users, how to try it and any new limits. Keep promotional videos and their production files out of Git and release archives.
- Keep local credentials, caches, exports and personal projects out of commits. Check the public inventory with `npm run check:release`.

## Defensive reviews

Before merging a change, use a read-only Daybreak Blue subagent for a defensive review of the branch diff when the account has access. Repeat after material changes, and at least weekly during ongoing development. Check input validation, file boundaries, credentials, dependency changes, and workflow permissions. Send only the relevant project sources. Keep sensitive findings private.

If the model is unavailable, tell the maintainer which check could not run. Review the changes locally and inspect the GitHub security checks. Report what actually ran. This guidance applies during active work and does not schedule background jobs.
