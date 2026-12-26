# Database backup runbook

The free Supabase plan runs **no backups**. `.github/workflows/db-backup.yml`
dumps both projects (prod `tzzvoplvsgrygcarkkti`, dev `gibtnzosqaxgfqdafjtb`)
daily at 03:43 UTC — `public` + `auth` schemas, custom-format `pg_dump` —
into a private S3 bucket, one object per run, named
`<env>/<UTC timestamp>.pgdump` (e.g. `prod/2026-08-17T034312Z.pgdump`) —
manual `workflow_dispatch` runs coexist with the dailies.
Auth is GitHub OIDC (no stored AWS keys); the role can only `PutObject`.
Retention: the bucket's lifecycle rule expires objects after 45 days
(90 until 2026-12-19; `COMMITMENT.md` promises the 45).

Dumps contain **user PII and auth secrets** (emails, password hashes,
tokens). The bucket must never be public; treat downloaded dumps like
credentials and delete them after use.

## One-time AWS setup (console)

Fill in `<ACCOUNT_ID>` (12-digit AWS account id) and pick a globally
unique bucket name of your choosing (`<BUCKET>` below).

### 1. S3 bucket

S3 → Create bucket:
- Name: `<BUCKET>`, region **eu-north-1** (prod's region).
- Block *all* public access: ON (the default). Default encryption
  (SSE-S3): keep.

Then bucket → Management → Create lifecycle rule:
- Name `expire-45d`, scope: **all objects**.
- Actions: *Expire current versions of objects* after **45** days, and
  *Delete expired object delete markers or incomplete multipart uploads* →
  abort incomplete multipart uploads after **7** days.

### 2. GitHub OIDC identity provider

IAM → Identity providers → Add provider:
- Type **OpenID Connect**, URL `https://token.actions.githubusercontent.com`,
  audience `sts.amazonaws.com`.
(Skip if the account already has this provider — one per account.)

### 3. IAM role

IAM → Roles → Create role → **Web identity** → the provider above,
audience `sts.amazonaws.com`, GitHub organization `MightyOwl4`. Create it,
then replace its **trust policy** with the one below. It names the
`backup` environment, not a branch: since 066 T39d the dump job runs in
that environment (limited to `main`), and GitHub's token then says
`environment:backup` where it used to say `ref:refs/heads/main`.

**The `sub` format is ID-pinned** (`owner@id/repo@id`), NOT the plain
`repo:owner/repo:…` most guides show — GitHub embeds immutable account
and repo ids in the claim (rename-resurrection protection; cost a debug
session on 2026-08-17, and the console's own generated policy gets it
wrong). The ids: owner from `api.github.com/users/MightyOwl4`, repo from
`api.github.com/repos/MightyOwl4/star-citizen-bosun` (field `id`), or
decode a live token's `sub` in a workflow.

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Principal": {
        "Federated": "arn:aws:iam::<ACCOUNT_ID>:oidc-provider/token.actions.githubusercontent.com"
      },
      "Action": "sts:AssumeRoleWithWebIdentity",
      "Condition": {
        "StringEquals": {
          "token.actions.githubusercontent.com:aud": "sts.amazonaws.com"
        },
        "StringLike": {
          "token.actions.githubusercontent.com:sub": [
            "repo:MightyOwl4@<OWNER_ID>/star-citizen-bosun@<REPO_ID>:environment:backup"
          ]
        }
      }
    }
  ]
}
```

Add an **inline permission policy** — write-only, no read/list/delete, so
a compromised run can't exfiltrate or destroy history:

```json
{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Effect": "Allow",
      "Action": "s3:PutObject",
      "Resource": "arn:aws:s3:::<BUCKET>/*"
    }
  ]
}
```

Suggested names: role `bosun-backup-writer`, policy `put-backups-only`.

### 4. GitHub repo configuration

Settings → Secrets and variables → Actions:

Variable:
- `BACKUP_AWS_REGION` — `eu-north-1` (also arms the workflow: it
  no-ops while this is unset)

Secrets:
- `BACKUP_ROLE_ARN` — the role's ARN
- `BACKUP_BUCKET` — the bucket name

  Neither opens anything by itself — the role's trust rule does — but
  run logs of a public repository are public, and only a secret is
  masked in them (since 2026-12-19; they were variables before).
- `SUPABASE_DB_URL_DEV` — dev's **session-pooler** URL, same shape as
  `SUPABASE_DB_URL` (`postgresql://postgres.<ref>:…@aws-0-<region>
  .pooler.supabase.com:5432/postgres`; the direct `db.<ref>` host is
  IPv6-only and unreachable from GitHub runners). Value: `DATABASE_URL`
  in `tools/data-sync/.env.dev`.

### 5. Verify

Actions → db-backup → Run workflow (branch `dev` works before the merge
to `main`). Green run → two objects in the bucket. The daily schedule
runs `main`'s copy.

## Restore drill

Target: a fresh Supabase project (or the same one after damage). Use the
session-pooler URL. Run pg_dump/pg_restore 17 via docker, as everywhere
in this repo:

```sh
docker run --rm -v "$PWD:/b" -e URL="postgresql://…" postgres:17-alpine \
  pg_restore -d "$URL" --no-owner --no-privileges \
    --clean --if-exists -n public /b/prod.pgdump
docker run --rm -v "$PWD:/b" -e URL="postgresql://…" postgres:17-alpine \
  pg_restore -d "$URL" --no-owner --no-privileges \
    --data-only -n auth /b/prod.pgdump
```

- `public` restores wholesale (`--clean` drops and recreates our tables).
- `auth` is **data-only**: a fresh project already owns the auth DDL
  (Supabase-managed, versions move) — only the rows come back. On a
  non-empty target, truncate `auth.users` cascade first or expect
  conflicts.
- Afterwards: `select count(*) from holdings` / sign-in smoke test.
  OAuth users (Discord/Google) keep working — their identities live in
  `auth.identities`, restored with the data.

## The deletion log — replay it after every restore

A backup brings back what was deleted after it was taken. So that a
restore does not undo a player's deletion (`COMMITMENT.md`, "Your
data", point 6), every account deletion, cleared logbook and share
link taken down is written to the table `deletion_log` in the same
transaction (migration 00120; account number, kind, time, and for a
link its slug — nothing else), and the sync box copies the whole log
out of the database every hour, to the same bucket:

- `deletions/prod/latest.json` — the copy to use;
- `deletions/prod/<UTC date>.json` — one per day, in case `latest`
  was overwritten by something wrong. They go with the 45-day rule.

The table forgets rows after 60 days, so each copy covers every
backup that still exists. Setting the copy up: `tools/data-sync/HARBOR.md`,
section 9.

**After a restore, before the site is opened again:**

1. Fetch `deletions/prod/latest.json` (console, or `aws s3 cp` with
   the owner's own credentials — the box's role cannot read it).
2. Take the moment the restored dump was made from its object name
   (`prod/2026-08-17T034312Z.pgdump` → `2026-08-17T03:43:12Z`).
3. Replay, on the owner connection:

   ```sh
   jq -c '.rows' latest.json > rows.json
   docker run --rm -i -v "$PWD:/b" -e URL="postgresql://…" postgres:17-alpine \
     sh -c 'psql "$URL" -v ON_ERROR_STOP=1' <<'SQL'
   \set rows `cat /b/rows.json`
   select * from deletion_log_replay(:'rows'::jsonb, '2026-08-17T03:43:12Z');
   SQL
   ```

   (The two lines between the `SQL` marks are for psql, which reads
   the file itself; tried 2026-12-19 on a test database.)

   It answers with how many rows of each kind it carried out. Rows
   older than `since` are skipped: they are in the dump's state
   already, and replaying an old "logbook" row would delete what the
   player logged afterwards.
4. Only then the sign-in smoke test and the site.

A restore into a project that never had migration 00120 needs the
migrations applied first (`npm run migrate`), or the function is not
there.
