#!/usr/bin/env python3
"""066, stage C: look through EVERY object of a repository — file
contents, commit messages, authors, tag texts, file names — for the
values the rewrite removes, and list the identities that remain.

It prints labels and counts, never a value. Exit code 1 if anything
that must be gone is still there. Run it on the copy before the
rewrite (to see the list finds what it should) and after (to see that
nothing is left).
"""
import argparse
import collections
import json
import re
import subprocess
import sys


def probes(values):
    out = []
    for e in values.get("emails", []):
        out.append(("address", re.compile(re.escape(e.encode()), re.I), True))
    for n in values.get("names", []):
        out.append(("name", re.compile(re.escape(n.encode()), re.I), True))
    for t in values.get("text", []):
        flags = re.I if "i" in t.get("flags", "") else 0
        rx = re.escape(t["find"].encode()) if "find" in t else t["regex"].encode()
        out.append((t["label"], re.compile(rx, flags | re.M), True))
    for p in values.get("probes", []):
        out.append((p["label"], re.compile(p["regex"].encode(), re.I | re.M), not p.get("info")))
    return out


def objects():
    """every object in the repository's store: (type, id, bytes)"""
    p = subprocess.Popen(["git", "cat-file", "--batch-all-objects", "--batch"], stdout=subprocess.PIPE)
    while True:
        head = p.stdout.readline()
        if not head:
            break
        oid, kind, size = head.split()
        data = p.stdout.read(int(size))
        p.stdout.read(1)
        yield kind.decode(), oid.decode(), data


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--values", required=True)
    ap.add_argument("--show", type=int, default=0, help="list this many object ids per label")
    opts = ap.parse_args()
    values = json.load(open(opts.values, encoding="utf-8"))
    ps = probes(values)
    hits = collections.Counter()
    where = collections.defaultdict(list)
    seen = collections.Counter()
    for kind, oid, data in objects():
        seen[kind] += 1
        if kind == "blob" and b"\0" in data[:8000]:
            continue
        for label, rx, must in ps:
            n = len(rx.findall(data))
            if n:
                hits[(label, must)] += n
                if len(where[label]) < opts.show:
                    where[label].append(f"{kind} {oid[:10]}")
    print("objects:", dict(seen))
    bad = 0
    for (label, must), n in sorted(hits.items()):
        print(f"  {'LEFT' if must else 'note'}  {n:6d}  {label}" + (f"   {where[label]}" if where[label] else ""))
        bad += n if must else 0
    ids = subprocess.run(["git", "log", "--all", "--format=%an <%ae>%n%cn <%ce>"], capture_output=True, text=True).stdout
    idents = collections.Counter(ids.split("\n"))
    idents.pop("", None)
    own = values["identity"]
    print("identities on commits:")
    for who, n in idents.most_common():
        name, _, mail = who.rpartition(" <")
        mine = name == own["name"] and mail.rstrip(">") == own["email"]
        listed = name in values.get("names", []) or mail.rstrip(">").lower() in [e.lower() for e in values.get("emails", [])]
        tag = "project" if mine else ("LEFT" if listed else "other")
        shown = who if not listed else "(a listed identity)"
        print(f"  {tag:8s} {n:5d}  {shown}")
        bad += n if listed else 0
    refs = subprocess.run(["git", "for-each-ref", "--format=%(refname)"], capture_output=True, text=True).stdout.split()
    print("refs:", refs)
    print("RESULT:", "clean" if not bad else f"{bad} occurrence(s) left")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
