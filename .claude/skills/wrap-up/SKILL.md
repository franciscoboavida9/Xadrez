---
name: wrap-up
description: Finish a task - check it, review it, update the docs, push the branch, and merge it if the rules allow.
disable-model-invocation: true
---

Finish the current task. Do only these steps, and add no features or clean-ups on the way.

1. **Look.** `git status`, and the diff against `origin/main`, with what is not committed yet. If there is nothing to
   finish, say so and stop. If the work is on `main`, move it to a new branch first. Leave changes that are not
   from this task out of the commit, and name them.
2. **Check.** Run the four checks from `CLAUDE.md` side by side. If something visible changed and was not looked at in a
   browser yet, do that too. Fix what this task broke; report anything that was already broken.
3. **Review, only if it is worth it.** If the change touches how the app behaves in more than a few lines, start the
   `reviewer` agent once. Fix the real problems and run the checks again, but do not start a second review. For docs,
   texts, or small styling, skip it and say so.
4. **Docs.** Correct what stopped being true in `docs/private/HANDOFF.md` (not in git) and the other docs. Replace old text
   instead of adding to it: the handoff is loaded in every session. Ideas for later go in `docs/private/BACKLOG.md`.
5. **Push.** Commit and push the branch. Merge it only if the rule in `CLAUDE.md` allows that without asking.

Then answer in at most 10 lines:

- what changed, in plain words
- the proof: results of the checks, and what was tried in the browser
- what was skipped or is still open
- whether it is merged, or the branch name and the question to merge it
- that `/clear` is next if the following task is a different one
