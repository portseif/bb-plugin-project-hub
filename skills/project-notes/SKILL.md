---
name: project-notes
description: Read and write durable per-project notes, and check the project's folder, branch, repo changes, and latest commit. Use when the user asks what changed in this project, refers to "project notes", asks you to remember something about the project for later, or when you learn a durable project fact worth recording.
---

# Project notes and overview

This project has a Project Hub with durable notes and a workspace overview.
Notes persist across threads and are scoped to the project, so they are the
right place for facts that outlive one conversation.

## Reading the current state

```sh
bb project-hub overview
```

Prints the project folder, current branch, working-tree change counts, and the
latest commit on the branch ahead of its merge base.

```sh
bb project-hub notes
```

Lists every note for the project, newest first, each with a short id.

## Writing a note

```sh
bb project-hub note "Staging deploys run from the release branch, not main."
```

Add a note when you learn a durable project fact: a convention, a constraint, a
gotcha, or a decision and its reasoning. Keep each note to one fact so it can be
superseded on its own.

Do not record things the repository already states (file layout, git history,
content already in CLAUDE.md or a README), transient status, or secrets.

## Scope

All three commands act on the project in context. Outside a project thread,
pass `--project <proj_id>` explicitly.
