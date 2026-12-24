# Contributing to Nag with AI tools

You're welcome to use AI coding tools (Claude Code, Codex, Copilot, Cursor and
others) to work on Nag. This page says what those tools read, what they must
follow, and what we expect in a pull request. Read it once yourself; your tool
reads the files below on its own.

## What your tool reads

| File | Read by | What it is |
|---|---|---|
| [`AGENTS.md`](../AGENTS.md) | Codex, Cursor, Copilot, Gemini and most other agents | Instructions for AI agents: what Nag is, where things are, commands, rules |
| [`CLAUDE.md`](../CLAUDE.md) | Claude Code | One line that loads `AGENTS.md` |
| [`Code Styles.md`](../Code%20Styles.md) | Everyone, people included | The code style guide. `AGENTS.md` summarizes it; this file wins if they differ |

Keep these in the repository root: that's where the tools look for them. If
your tool doesn't load `AGENTS.md` by itself, point it there at the start of a
session.

Your own notes and settings for your tool (for example `CLAUDE.local.md`,
`AGENTS.override.md`, `.claude/`, `.codex/`) stay on your computer. Don't
commit them; list them in `.git/info/exclude` so Git ignores them without
changing the shared `.gitignore`.

## Before you start

- Branch from the latest `development`, one change per branch. If you can't
  push to this repository, fork it and branch there.
- Check that the code you're changing is still used on `development`, and
  that nobody has an open pull request for the same thing.

## While you work

- Follow `Code Styles.md`. Run `npm run lint` before you finish: it checks the
  lines you changed, and the same check runs on every pull request.
- Build and run your branch:
  `npx ng build --configuration=production`, then `npm run start:production`.
  Never add `--base-href ./` to the build.
- Code that runs on every log line (`log-watcher.js`, the shortcodes in
  `string.js`, built-in trigger phrases, the combat parser) must stay fast.
  Measure it with the performance test (`tools/perf/README.md`).
- Changing the shape of saved triggers, overlays, characters or settings
  needs a migration in `src/electron/data/migrations/`.
- Shared triggers, packages and log lines are untrusted input. Sanitize HTML
  from them, as `AGENTS.md` describes.

## Keep players' data out of the repository

Never commit real player or character names, server names, guild names, log
files or log lines, Nag profile or settings files, screenshots with names in
them, or paths from your own computer. In examples, comments and tests, use
made-up names like `Soandso`. Check your diff for these before you push: AI
tools copy whatever they were shown.

## Your pull request

- Target `development`. Pull requests are squash-merged, so the title becomes
  the line in the release notes: write it in plain English for players
  ("Death Recap shows the killing blow", not "fix regex").
- Start the description with a sentence or two saying what changes for
  players, then the technical detail, then how you tested it.
- Test the change in Nag yourself. Passing checks alone don't count as tested.
- Read every line of the diff before you open the pull request. You are the
  author, whatever wrote the code.
- Keep it small and on one topic; small pull requests get reviewed sooner.

See [`RELEASING.md`](../RELEASING.md) for how changes on `development` become a
release.
