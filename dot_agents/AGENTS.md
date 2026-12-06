# Default guidance

These are defaults. A project's own guidance overrides them.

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

## AI disclosure

When you post AI-contributed GitHub content, including a new Discussion or
Issue, a reply, or a PR description or comment, include this disclosure:
`*AI-assisted — Tool: <tool>; model: <provider>/<model>*`
