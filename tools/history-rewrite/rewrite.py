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
  * with --relicense, the old licence file is replaced by the one at
    the tip, so that no version of the code is offered under terms the
    owner never published it under.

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


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--values", required=True)
    ap.add_argument("--relicense", action="store_true",
                    help="replace the old licence file by the tip's, in every commit")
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
    count = {"blobs": 0, "messages": 0, "licences": 0, "names": 0, "emails": 0}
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

    args = fr.FilteringOptions.parse_args(["--force", "--quiet"])
    fr.RepoFilter(args, blob_callback=blob, message_callback=message,
                  name_callback=name, email_callback=email).run()

    print("rewritten:", json.dumps(count))
    print("replacements by kind:", json.dumps(dict(sorted(by_label.items()))))


if __name__ == "__main__":
    main()
