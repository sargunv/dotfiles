# Default guidance

These are defaults. A project's own guidance overrides them.

## Tests

In a repository I own or maintain, fix a flaky test if it is worth keeping and
delete it otherwise. Never rerun past one.

## Shared machine

Several agent sessions often run at once on one machine and share `/tmp`. Create
temporary files with `mktemp`, never with fixed names.

## Commits

Title commits and PRs as Conventional Commits unless the project has its own
style.

## Pull requests

Write a short PR title and description for a reviewer who will read the diff.
Say what the diff, its doc comments, and CI can't:

- Open with the problem and what users can now do, or what maintainers gain.
- Show one small example of new API, or a bug's trigger with before and after.
- Add these only when they say something: API changes callers must make,
  measurements that back a claim or that the project asks for (with a one-line
  method), and checks CI doesn't run, such as another platform, output diffed
  against the base, or manual testing. Leave out reruns of CI's suites, checks
  you couldn't run, and unrequested numbers that show no change.
- Rewrite both when review changes the scope.

A merge gate's "up to date with the default branch", as in `full-send` and
`full-stop`, means that GitHub reports the PR as mergeable and not BEHIND or
DIRTY. Don't rebase only because the default branch moved or touched the PR's
files, since each rebase reruns CI. This replaces `babysit-pr`'s rule against
merging after base commits touch the PR's files.

A merge gate's "review bots have finished" means that no bot review is still
running. Each bot decides which pushes need a review, so a head it skipped isn't
pending. Never ask a bot for a review, such as with `@codex review`.

`babysit-pr` authorizes replies only to review bots such as Codex, Greptile,
Copilot and CodeRabbit, never to comments or reviews from real users.

## AI disclosure

When you post AI-contributed GitHub content, including a new Discussion or
Issue, a reply, or a PR description or comment, append this disclosure:
`*AI-assisted — Tool: <tool>; model: <provider>/<model>*`

This section and "Pull requests" replace the description and attribution formats
in skills such as `file-pr` and `leaving-pr-comments`. Skip their "Created with"
line and 🤖 note callout. Put any block a skill places before the model line,
such as a review summary, before this disclosure.

## Takeover

When taking over a PR you can push to, push your commits to its branch instead
of filing a replacement, unless the takeover changes the PR's direction. This
overrides the `takeover` skill's replacement-PR default.
