# GitHub rulesets and the release environments

Why (security audit 2026-11-04, M8; again 2026-12-18, F-29 / F-30 /
F-33): the two release workflows fire on **tag pushes** —
`release-web.yml` on `web-*` (prod DDL with the owner credential, then
a force-push of the `release` deploy pointer) and `release-win.yml` on
`[0-9]*` (ships an exe to the public releases repo). Once the repo is
public with collaborators, *creating a tag* is therefore the privilege
boundary. These rules make tag creation and the two deploy branches
owner-only, put each job that holds a release secret behind its own
environment, and make `CODEOWNERS` count.

What the workflows already do by themselves, with no setting at all:
each release job refuses a tag that is not named `web-X.Y.Z` / `X.Y.Z`
or whose commit is not on `main`. The settings below are the second
lock, and the only one against a workflow file changed on a branch.

Nothing here is applied automatically. Run the commands by hand from a
shell with `gh auth login` done as the repository owner. Replace
`MightyOwl4/star-citizen-bosun` if the repo slug differs
(`gh repo view --json nameWithOwner`).

Plan note: rulesets and environment *protection rules* (required
reviewers) are available on public repos for every plan; on a private
repo they need a paid plan. The `environment: production` line in the
workflows is harmless either way — GitHub creates each environment on
its first run and the gate becomes real the moment the rules below can
be saved. See the existing release-branch protection: the workflow
pushes with a deploy key precisely because deploy keys *can* be
ruleset bypass actors while `GITHUB_TOKEN` cannot.

## 0. Look before you leap

```sh
REPO=MightyOwl4/star-citizen-bosun
gh api "repos/$REPO/rulesets" --jq '.[] | {id, name, target, enforcement}'
gh api "repos/$REPO/environments" --jq '.environments[] | {name, protection_rules}'
```

If a ruleset already protects `release` (the deploy-key one), extend it
with the branch ruleset below instead of adding a second one, or delete
and recreate — two rulesets on the same ref both apply.

## 1. Tag ruleset — only the admin creates, moves or deletes release tags

`actor_id: 5` is the `admin` repository role (2 = write, 4 = maintain).
Patterns are fnmatch, so `[0-9]*` works as in the workflow trigger.

```sh
gh api --method POST "repos/$REPO/rulesets" --input - <<'JSON'
{
  "name": "release tags are owner-only",
  "target": "tag",
  "enforcement": "active",
  "bypass_actors": [
    { "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "always" }
  ],
  "conditions": {
    "ref_name": {
      "include": ["refs/tags/web-*", "refs/tags/[0-9]*"],
      "exclude": []
    }
  },
  "rules": [
    { "type": "creation" },
    { "type": "update" },
    { "type": "deletion" }
  ]
}
JSON
```

Check: `gh api "repos/$REPO/rulesets" --jq '.[] | select(.target=="tag")'`.
A collaborator with write access who runs `git push origin web-9.9.9`
now gets `GH013: Repository rule violations`. The admin pushes as
before — bypass is `always`, no extra step.

## 2. Branch rulesets — `release` is the deploy key's, `main` is pull requests only

Two rulesets, because the two branches want opposite things from the
deploy key (audit 2026-12-18, F-30: one ruleset over both let the key
that force-pushes `release` do the same to `main`).

`release` — nobody but the deploy key (and the admin) moves it.
`non_fast_forward` is the force-push rule; `actor_type: DeployKey`
takes no `actor_id`:

```sh
gh api --method POST "repos/$REPO/rulesets" --input - <<'JSON'
{
  "name": "release: the deploy pointer",
  "target": "branch",
  "enforcement": "active",
  "bypass_actors": [
    { "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "always" },
    { "actor_type": "DeployKey", "bypass_mode": "always" }
  ],
  "conditions": {
    "ref_name": { "include": ["refs/heads/release"], "exclude": [] }
  },
  "rules": [
    { "type": "creation" },
    { "type": "update" },
    { "type": "non_fast_forward" },
    { "type": "deletion" }
  ]
}
JSON
```

`main` — by pull request with the three CI checks green, no force-push,
no delete, and **no deploy-key bypass**. `required_approving_review_count`
is 0 because a one-person project cannot approve its own pull request;
`require_code_owner_review` makes `CODEOWNERS` binding for everyone who
is not the admin (an outside pull request touching `.github/`,
`CLAUDE.md`, `.claude/` or `.specify/` cannot merge without the owner's
review — F-33). The admin bypass is `pull_request`: the owner still
goes through a pull request, and may merge it without a second person.

```sh
gh api --method POST "repos/$REPO/rulesets" --input - <<'JSON'
{
  "name": "main: pull requests only",
  "target": "branch",
  "enforcement": "active",
  "bypass_actors": [
    { "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "pull_request" }
  ],
  "conditions": {
    "ref_name": { "include": ["refs/heads/main"], "exclude": [] }
  },
  "rules": [
    { "type": "non_fast_forward" },
    { "type": "deletion" },
    { "type": "pull_request", "parameters": { "required_approving_review_count": 0, "dismiss_stale_reviews_on_push": true, "require_code_owner_review": true, "require_last_push_approval": false, "required_review_thread_resolution": false, "allowed_merge_methods": ["merge"] } },
    { "type": "required_status_checks", "parameters": { "strict_required_status_checks_policy": false, "required_status_checks": [ { "context": "web" }, { "context": "tools" }, { "context": "desktop" } ] } }
  ]
}
JSON
```

The three contexts are the job names of `.github/workflows/test.yml`.
`allowed_merge_methods` is `merge` only: `RELEASING.md` merges
dev → main with a merge commit — `dev` lives on, and a squash would
make the two branches diverge at every release.

To edit later: `gh api --method PUT "repos/$REPO/rulesets/<id>" --input body.json`
(PUT replaces the whole ruleset); delete with `--method DELETE`.

## 3. Environments — one per job that holds a release secret

| Environment | Job | The secret that belongs in it |
|---|---|---|
| `production` | `release-web.yml` → `migrate` (runs npm) | `SUPABASE_DB_URL_ADMIN` |
| `production-deploy` | `release-web.yml` → `promote` (git and jq only) | `RELEASE_DEPLOY_KEY` |
| `desktop-release` | `release-win.yml` → `publish` (runs no project code) | none today — it publishes with the workflow's own token; later the signing step |
| `scheduled` | the four nightly jobs (`data-sync`, `market`, `prices`, `pu-version`) | `SUPABASE_DB_URL` (the sync role), `UEX_API_TOKEN` |
| `backup` | `db-backup.yml` → `dump` | `SUPABASE_DB_URL_ADMIN`, `SUPABASE_DB_URL_DEV`, `BACKUP_ROLE_ARN`, `BACKUP_BUCKET` |
| `announce` | the `announce` job of both release workflows | `DISCORD_ANNOUNCE_WEBHOOK` |

The last three (066 T39d) have no reviewer: nobody is awake for a
nightly job, and an announcement follows a release that was already
approved. Their rule is the ref alone — `scheduled` and `backup` take
the branch `main`, `announce` takes the tags `web-*` and `[0-9]*`. No
secret is left at repository level.

Two environments for one web release, on purpose (audit 2026-12-18,
F-30): the job that runs third-party code from npm must never be handed
the key that moves `release`, and an environment secret is given to
jobs of that environment only. As repository secrets both are within
reach of every job of every workflow file on every branch.

Each environment exists after the first run of its workflow; creating
it ahead of time is the same `PUT`. `prevent_self_review` is `false` on
purpose: on a one-person project the owner is the only reviewer. The
reviewer is referenced by numeric user id.

`production` and `desktop-release` get the reviewer. `promote` needs
`migrate`, so one approval on `production` gates the whole web release;
`production-deploy` gets the tag rule only (give it the reviewer too if
a second click per release is wanted):

```sh
OWNER_ID=$(gh api user --jq .id)
for ENV in production desktop-release; do
gh api --method PUT "repos/$REPO/environments/$ENV" --input - <<JSON
{
  "wait_timer": 0,
  "prevent_self_review": false,
  "reviewers": [ { "type": "User", "id": $OWNER_ID } ],
  "deployment_branch_policy": { "protected_branches": false, "custom_branch_policies": true }
}
JSON
done
gh api --method PUT "repos/$REPO/environments/production-deploy" --input - <<'JSON'
{
  "wait_timer": 0,
  "deployment_branch_policy": { "protected_branches": false, "custom_branch_policies": true }
}
JSON
```

With `custom_branch_policies` on, an environment refuses any ref that
is not explicitly allowed — restrict each to its release tags, so no
branch and no other workflow run can use it:

```sh
for ENV in production production-deploy; do
  gh api --method POST "repos/$REPO/environments/$ENV/deployment-branch-policies" \
    -f name='web-*' -f type='tag'
done
gh api --method POST "repos/$REPO/environments/desktop-release/deployment-branch-policies" \
  -f name='[0-9]*' -f type='tag'
```

Effect: a `web-*` tag push now parks the `migrate` job in **Waiting**
until the reviewer approves it in the run's UI (or
`gh api --method POST repos/$REPO/actions/runs/<run_id>/pending_deployments -f 'environment_ids[]=<env_id>' -f state=approved -f comment=ok`;
the env id comes from `gh api repos/$REPO/environments/production --jq .id`).
A desktop tag parks `build-and-release` the same way. The `announce`
jobs need no gate — they only post to Discord after the release job
succeeded.

Check: `for ENV in production production-deploy desktop-release; do gh api "repos/$REPO/environments/$ENV" --jq '{name, protection_rules, deployment_branch_policy}'; done`.

## 4. Move the secrets behind the gates

Until this is done the environments gate nothing that matters: a
repository secret is readable by any workflow file on any branch.

```sh
gh secret set SUPABASE_DB_URL_ADMIN --env production        < /dev/stdin
gh secret set RELEASE_DEPLOY_KEY    --env production-deploy < /dev/stdin
gh secret delete RELEASE_DEPLOY_KEY
```

`RELEASES_TOKEN` is retired (2026-12-20): the desktop release goes to
this repository's own releases with the workflow's token. If the
secret still exists anywhere, delete it, and revoke the token itself
under the account's developer settings:

```sh
gh secret delete RELEASES_TOKEN
gh secret delete RELEASES_TOKEN --env desktop-release
```

**`SUPABASE_DB_URL_ADMIN` cannot simply be deleted at repository
level**: `db-backup.yml` reads it for the daily prod dump, and without
it that leg skips quietly ("secret … not set — skipping") — the
backups would stop with a green run. And `db-backup.yml` must not be
given an `environment:` casually either: the job signs in to AWS with
GitHub's OIDC token, whose subject changes from `…:ref:refs/heads/main`
to `…:environment:<name>` the moment the job has an environment, and
the role's trust rule pins that subject (`docs/backup-runbook.md`).
The clean end state is a `backups` environment (no reviewer — the run
is unattended — deployment rule `main` only) holding
`SUPABASE_DB_URL_ADMIN` and `SUPABASE_DB_URL_DEV`, with the trust rule
rewritten for the new subject in the same sitting. The trust rule has
to be rewritten for the new repository anyway (audit 2026-12-18,
checklist item 6), so do both then; until then the repository copy of
`SUPABASE_DB_URL_ADMIN` stays.

## 5. Code owners

`.github/CODEOWNERS` names the owner for every path, and `.github/`,
`CLAUDE.md`, `.claude/` and `.specify/` by name (those are read and
acted on by CI and by AI sessions in the owner's working clone — audit
2026-12-18, F-33). The file alone only requests a review. It binds
once the `main` ruleset of §2 is in force (`require_code_owner_review`).

Also for the public repository, under Settings → Actions → General:
"Require approval for all external contributors" before a fork's pull
request may run workflows.

## Allowed actions

Settings → Actions → General allows only actions from this account
and the ones named there, each pinned to a full commit id. A workflow
that uses anything else does not start. The list (2026-12-20):

```
actions/checkout@*
actions/setup-node@*
actions/upload-artifact@*
actions/download-artifact@*
astral-sh/setup-uv@*
aws-actions/configure-aws-credentials@*
github/codeql-action/*@*
softprops/action-gh-release@*
```

The two artifact actions are what `release-win.yml` hands its built
files from the build job to the publish job with. A new action is the
owner's addition here first, then the workflow's.
