# History rewrite (066, stage C)

Before Bosun's source is published, its history is rewritten into a
new repository: the owner's name and personal addresses, an earlier
project's name, real marketplace sellers and the owner's game ids are
taken out of every commit, and tags and pull-request refs are left
behind. The old repository stays private, as the archive.

This folder is the whole of that operation, so that anyone can read
what was done:

- `run.sh` — makes a throw-away copy of the three branches, scans it,
  rewrites it, scans it again and compares the tips.
- `rewrite.py` — the rewrite itself (git-filter-repo as a library).
- `scan.py` — reads every object of a repository and counts what is
  still there. It prints kinds and counts, never a value.
- `Dockerfile` — git and git-filter-repo; the container runs with no
  network.

What is NOT here is the list of values (`values.local.json`, ignored by
git): a list of what was removed would put it all back. `rewrite.py`
describes its shape.

## Rehearsing

```
tools/history-rewrite/run.sh <a clone of the repository> <an empty folder> --relicense
```

It can be run any number of times; it writes only into the folder it
is given, pushes nowhere, and the copy has no remote.

A rehearsal is good when the second scan says `clean`, the identities
are the project's and GitHub's only, no commit is without the tip's
`LICENSE`, the commit counts are the same, and `dev` says `tree identical` —
the files at the tip are the same, byte for byte, before and after.
A tip whose tree changed still holds a listed value: fix the tip, not
the list.

## What changes, and what a reader should know

- Every commit gets a new id. Ids quoted in documents and specs are
  the old ones; they resolve only in the archive. Ids quoted in commit
  messages are rewritten by the tool.
- GitHub's signatures on its merge commits do not survive (a signature
  covers the commit it was made for).
- With `--relicense` the licence at the tip is the licence of every
  commit, from the first one on (the owner's decision, 2026-12-19).
  The first commit gets the `LICENSE` file; the earlier licence file —
  it stood in the tree from 2026-11-07 — is replaced by it; the
  package field and the release-text sentence that named the earlier
  licence name the new one. No version of this code was ever published
  under the earlier terms; the history does not offer what was never
  offered. Three commit messages still speak of the earlier intent,
  and are left as they were written.
- Nothing else is altered: no commit is dropped, reordered or squashed.
