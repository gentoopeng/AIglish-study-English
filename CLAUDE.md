# CLAUDE.md

## Roles: Sonnet builds, Haiku explores, Opus reviews

- **The session (Sonnet 5.5) leads.** It plans the work, writes the code, runs the tests and ships.
- **Haiku explores.** Send file and documentation searches to subagents started with `model: "haiku"` (the `Explore` type where it fits). Run independent searches in parallel, and ask each for a short answer with `file:line` references, not file dumps.
- **Opus is the advisor.** Start a subagent with `model: "opus"` only for these:
  1. reviewing a plan before a large or risky change (data formats, money or points, security, deleting data);
  2. the same error or test failure coming back after two fixes;
  3. a final check before finishing a large change: what was missed, which tests are missing, what the docs left out.

  Give it only what it needs: the goal, the diff or plan, and the error. Do not use it for searching, small edits or routine work, so its context is kept for decisions.

## Shipping a change

1. **Bump the version.**
   - Replace the version (for example `10.22.61.00`) with the next one in `index.html`, `startup-diagnostics.html` and `tests/flashcard-settings.smoke.cjs`, using `sed -i 's/OLD/NEW/g'` on all three.
   - Step the third number by one (`10.22.61.00` → `10.22.62.00`).
2. **Update the docs.**
   - Add an entry at the end of `docs/site-stability.md`: what the user saw, the cause, the fix, and the tests.
   - Update `usage-guide-content.js` when a player can see the change.
   - Add an entry at the top of `release-notes.js` (shown in the お知らせ 🔔): the version, the release time (the real time of shipping, never later), and what changed for the player in one or two very short plain Japanese sentences. Keep at most 20 entries.
3. **Test.**
   - Start the local server if it is not running: `(setsid nohup python3 -m http.server 8000 >/dev/null 2>&1 < /dev/null &)`.
   - Run every smoke test (`tests/*.smoke.cjs`, about 6 at a time) and `node --test tests/*.test.cjs`.
   - Run any test that fails again on its own. A few are known to fail only under load.
   - Do not push until everything passes.
4. **Commit, open a pull request into `main`, and merge it.** The owner has said merges need no confirmation.
5. **Reset the working branch to `main`:**
   `git fetch -q origin main && git checkout -q -B <branch> origin/main && git push -q -f origin <branch>`.
6. **Check the Codex review.** About 20 minutes after merging, look for its comments on the pull request and fix any that are valid.

## Talking to the owner

Reply in Japanese, in plain words a beginner can follow, without sounding like an AI. Do not read production Firestore data: that was refused, and only the owner can allow it.

## Working with ぺん (the owner's other agent)

This repo is worked on by two agents: Claude (you) and ぺん, the owner's Muse agent, who takes requests from the owner in chat and ships through the GitHub API. To avoid stepping on each other:

- **One change, one owner.** Whoever starts a change implements, tests and ships it end to end. Do not take over or redo the other side's in-flight change.
- **Check open pull requests before starting.** If an open PR touches the same files or feature, stay out of that area until it is merged or closed.
- **Version numbers come from `main` at shipping time.** Read the version currently on `main` (for example `10.243.00.00`) and ship the next one by stepping the second number (`10.244.00.00`). Never reuse a version that is already on `main` or used by an open PR.
- **Handing off.** If you want ぺん to verify or ship your change, write so in the PR body (「ぺんへ：検証と出荷をお願い」) and leave the PR unmerged. Requests from ぺん arrive as PR review comments.
- ぺん follows the same rules in reverse: your open PRs are left alone, except for review comments when the owner asks.
