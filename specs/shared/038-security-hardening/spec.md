# 038 — Security hardening (pre-open-source audit sweep)

**Status**: IMPLEMENTED 2026-11-04 (owner actions open: prod auth allow-list, edge deploy, rulesets — see audit doc §Resolution) · **Scope**: supabase (one
migration), web (reconciler guard, CSP, Sentry scrub, sign-out cache),
admin (path encoding, CSRF guard), desktop (secrets at rest, OAuth
state), tools + CI (pins, permissions, fetch caps), repo hygiene.
Source: `docs/security-audit-2026-11-04.md` — the whitebox audit run
ahead of the MIT release. Every finding there is addressed here; the
user's instruction (2026-11-04): Highs and Mediums first, then
everything flagged, no re-ranking.

## What & why

The audit confirmed the authorization model (RLS + SECURITY DEFINER
doors) holds, no XSS sink exists, CSRF does not apply, and the git
history is clean. What it found clusters in three places:

1. **022 Orgs: UPDATE policies narrower than their INSERT policies.**
   A pledger can re-home a pledge into any org (H1); a contributor can
   park pool rows on a viewer membership (M1); an org owner can flip a
   lens between personal and org ownership past the cap (M2). Same
   root cause each time: table-wide UPDATE grants where the INSERT
   policy carried the consistency rules.
2. **Unbounded client-authored data consumed by other clients.** A
   contribution of `1e400` wedges every org owner's tab into a write
   loop (H3); handles, ship names and share payloads have no size
   bounds (M4); the lens/rule/share caps are client-only (M5).
3. **A realistic chain through the local admin console.** A share
   slug with `../` in it rewrites the "kill share" request into the
   account-deletion route (H2); the no-auth API accepts cross-site
   form POSTs (M6).

Plus desktop secrets at rest (M7), CI trust boundaries once the repo
is public (M8), and the Low/Info hygiene list.

## Decisions (made while implementing, recorded here)

- **Caps are BEFORE INSERT row triggers, not policy subqueries.** A
  row-level BEFORE trigger sees rows already inserted by the same
  statement; a policy subquery does not, so a batched insert walks
  straight past a policy-enforced count. One generic
  `assert_row_cap(column, cap, message)` trigger serves lenses (5 per
  account), lens_rules (30 per lens), lens_shares (10 per lens),
  org_contributions (1000 per membership), org_wishlist (200 per org).
  The two existing policy-side counts (10 live invites, 50 open
  pledges) move behind SECURITY DEFINER probes to drop the
  self-referencing-policy fragility the audit flagged (INFO).
- **Column-scoped UPDATE grants where the client only edits a known
  column set**: `org_pledges (quality, quantity)`, `lenses (name,
  position)`. `org_contributions` keeps a table-wide UPDATE because the
  reconciler upserts (ON CONFLICT DO UPDATE sets every column); its
  UPDATE policy gains the contributor gate instead.
- **Text bounds ship `NOT VALID`** so an existing long row never
  blocks the migration; the bound bites on the next write of that row.
  Handle ≤ 64 (Discord allows 32, Google names run longer), names ≤ 80,
  `fleet_share.payload` ≤ 64 KiB like `lens_shares`.
- **Handles stay non-unique.** A unique index could collide with the
  OAuth signup trigger and break registration; the share pages say
  "shared by <handle>" and that is a name, not an identity. The email
  local-part fallback is removed instead (L4).
- **`org_contributor_count` stays ungated.** `shared_lens()` needs it
  for the draft gate on anonymous reads; the leak is "how many
  contributors org N has" for a sequential id. `org_lens_count` is
  gated to members (it only serves the owner-side insert policy).
- **No owner moderation delete on pledges.** With H1 closed, foreign
  rows cannot appear; a lead/owner reject flow is a product decision
  for 022's follow-ups, not a security fix.
- **Reconciler guard is the interim.** 037 retires
  `OrgLensShareSync` for a single server-side writer; until then the
  client memoises its inputs, clamps non-finite quantities and stops
  after a failed PATCH.
- **CSP ships report-only first.** The script hash is computed from
  the LF file as git stores it (Vercel builds on Linux); the CRLF
  working-copy hash would block the boot script.

## Out of scope

Tag/branch rulesets and the `production` environment's reviewers are
GitHub settings (documented in `docs/github-rulesets.md`, applied by
the owner). The owner's in-game handle in OCR fixtures and tests stays
(it is the fixture). The S3 bucket name in the backup runbook stays
(private bucket, PutObject-only role).
