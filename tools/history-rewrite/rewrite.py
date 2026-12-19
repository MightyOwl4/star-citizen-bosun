#!/usr/bin/env python3
"""066, stage C: rewrite the history of a throw-away copy of the
repository so that it can be published.

What it does, to every commit of every branch in the copy:

  * authors and committers that are the owner's go under the project's
    identity (others — GitHub's merge committer, the dependency bot —
    stay as they are);
  * a list of values is replaced in every text file and every commit
    message (the owner's name and addresses, an earlier project's name,
    real marketplace sellers and listing ids, the owner's game ids, a
    Windows account name);
  * with --relicense, the licence at the tip is the licence of every
    commit, from the first one on: the first commit gets the tip's
    LICENSE file, the old licence file is replaced by it wherever it
    was, and the two places that named the old licence (a package's
    licence field, a sentence in the desktop release text) say the new
    one. No version of this code was ever published under the old
    terms; the history does not offer what was never offered.

The values are NOT in this file and not in the repository: they come
from a JSON file kept beside it and ignored by git (values.local.json),
because a list of what was removed would put it all back. Its shape:

  { "identity": {"name": "...", "email": "..."},
    "names":  ["an author name to map", ...],
    "emails": ["an address to map", ...],
    "text":   [ {"label": "what kind of value", "find": "a literal"
                 | "regex": "a pattern", "flags": "i", "to": "..."}, ... ],
    "probes": [ {"label": "...", "regex": "..."} ] }   # scan.py only

Run by run.sh, inside the container, with the copy as the working
directory. It refuses to run anywhere that has a remote.
"""
import argparse
import json
import re
import subprocess
import sys

import git_filter_repo as fr


def compile_rules(values):
    """(label, compiled bytes pattern, replacement) in the order given:
    addresses first, then names, then the text list."""
    ident = values["identity"]
    rules = []
    for e in values.get("emails", []):
        rules.append(("address", re.compile(re.escape(e.encode()), re.I), ident["email"].encode(), True))
    for n in values.get("names", []):
        rules.append(("name", re.compile(re.escape(n.encode()), re.I), ident["name"].encode(), True))
    for t in values.get("text", []):
        flags = re.I if "i" in t.get("flags", "") else 0
        if "find" in t:
            rules.append((t["label"], re.compile(re.escape(t["find"].encode()), flags), t["to"].encode(), True))
        else:
            rules.append((t["label"], re.compile(t["regex"].encode(), flags | re.M), t["to"].encode(), False))
    return rules


# --relicense: what named the old licence, beside the LICENSE file.
# Nothing here is private, so it lives in the script. The first rule is
# the project's own package only — a lock file names the licences of
# hundreds of other people's packages, and those stay as they are.
RELICENSE = [
    (re.compile(rb'("name": "@bosun/[a-z-]+",(?:(?!node_modules).){0,400}?"license": )"MIT"', re.S),
     rb'\1"AGPL-3.0-or-later"'),
    (re.compile(rb"Bosun is intended to be open source under the MIT license\. The(\r?\n)"
                rb"([ \t]*)source repository is private only during active development and\r?\n"
                rb"[ \t]*will open up once the current pace settles\."),
     rb"Bosun is free software under the GNU Affero General Public\1"
     rb"\2License, version 3 or later; its source opens with the 1.0\1"
     rb"\2release."),
]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--values", required=True)
    ap.add_argument("--relicense", action="store_true",
                    help="the tip's licence from the first commit on")
    ap.add_argument("--tip", default="dev", help="the branch whose LICENSE is the new one")
    opts = ap.parse_args()

    if subprocess.run(["git", "remote"], capture_output=True, text=True).stdout.strip():
        sys.exit("this repository has a remote: the rewrite only runs on a throw-away copy")

    values = json.load(open(opts.values, encoding="utf-8"))
    ident = values["identity"]
    rules = compile_rules(values)
    names = {n.encode() for n in values.get("names", [])}
    emails = {e.lower().encode() for e in values.get("emails", [])}
    new_licence = subprocess.run(["git", "show", f"{opts.tip}:LICENSE"], capture_output=True, check=True).stdout
    licence_id = subprocess.run(["git", "rev-parse", f"{opts.tip}:LICENSE"], capture_output=True, check=True).stdout.strip()
    count = {"blobs": 0, "messages": 0, "licences": 0, "licence added to first commit": 0,
             "licence named": 0, "names": 0, "emails": 0}
    by_label = {}

    def scrub(data):
        for label, rx, to, literal in rules:
            data, n = rx.subn((lambda m: to) if literal else to, data)
            if n:
                by_label[label] = by_label.get(label, 0) + n
        return data

    def blob(b, _meta):
        data = b.data
        if b"\0" in data[:8000]:
            return  # an image, a font: not text
        if opts.relicense and data.startswith(b"MIT License"):
            b.data = new_licence
            count["licences"] += 1
            return
        new = scrub(data)
        if opts.relicense:
            for rx, to in RELICENSE:
                new, n = rx.subn(to, new)
                count["licence named"] += n
        if new != data:
            b.data = new
            count["blobs"] += 1

    def message(msg):
        new = scrub(msg)
        count["messages"] += new != msg
        return new

    def name(n):
        if n in names:
            count["names"] += 1
            return ident["name"].encode()
        return n

    def email(e):
        if e.lower() in emails:
            count["emails"] += 1
            return ident["email"].encode()
        return e

    def commit(c, _meta):
        # the first commit carries the licence, and so does every commit
        # after it (a commit holds its parent's files plus its changes)
        if opts.relicense and not c.parents and not any(f.filename == b"LICENSE" for f in c.file_changes):
            c.file_changes.append(fr.FileChange(b"M", b"LICENSE", licence_id, b"100644"))
            count["licence added to first commit"] += 1

    args = fr.FilteringOptions.parse_args(["--force", "--quiet"])
    fr.RepoFilter(args, blob_callback=blob, message_callback=message, commit_callback=commit,
                  name_callback=name, email_callback=email).run()

    print("rewritten:", json.dumps(count))
    print("replacements by kind:", json.dumps(dict(sorted(by_label.items()))))


if __name__ == "__main__":
    main()
