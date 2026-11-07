# GitHub rulesets and the `production` environment

Why (security audit 2026-11-04, M8): the two release workflows fire on
**tag pushes** — `web-release.yml` on `web-*` (prod DDL with the owner
credential, then a force-push of the `release` deploy pointer) and
`release-win.yml` on `[0-9]*` (ships an exe to the public releases
repo). Once the repo is public with collaborators, *creating a tag* is
therefore the privilege boundary. These rules make tag creation and the
two deploy branches owner-only, and put the migrate+promote job behind
an approval gate.

Nothing here is applied automatically. Run the commands by hand from a
shell with `gh auth login` done as the repository owner. Replace
`MightyOwl4/star-citizen-bosun` if the repo slug differs
(`gh repo view --json nameWithOwner`).

Plan note: rulesets and environment *protection rules* (required
reviewers) are available on public repos for every plan; on a private
repo they need a paid plan. The `environment: production` line in the
workflow is harmless either way — GitHub creates the environment on
the first run and the gate becomes real the moment the rules below can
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

## 2. Branch ruleset — `release` and `main` cannot be force-pushed or deleted by non-admins

`non_fast_forward` is the force-push rule. The deploy key stays a
bypass actor so `web-release.yml` keeps advancing `release`
(`actor_type: DeployKey` takes no `actor_id`).

```sh
gh api --method POST "repos/$REPO/rulesets" --input - <<'JSON'
{
  "name": "deploy branches: no force-push, no delete",
  "target": "branch",
  "enforcement": "active",
  "bypass_actors": [
    { "actor_id": 5, "actor_type": "RepositoryRole", "bypass_mode": "always" },
    { "actor_type": "DeployKey", "bypass_mode": "always" }
  ],
  "conditions": {
    "ref_name": {
      "include": ["refs/heads/release", "refs/heads/main"],
      "exclude": []
    }
  },
  "rules": [
    { "type": "non_fast_forward" },
    { "type": "deletion" }
  ]
}
JSON
```

Optional hardening for `main` once there are collaborators — add to
`rules` (or to a `main`-only ruleset so `release` stays a pure
force-push target):

```json
{ "type": "pull_request", "parameters": { "required_approving_review_count": 1, "dismiss_stale_reviews_on_push": true, "require_code_owner_review": false, "require_last_push_approval": false, "required_review_thread_resolution": false, "allowed_merge_methods": ["squash", "merge"] } }
```

To edit later: `gh api --method PUT "repos/$REPO/rulesets/<id>" --input body.json`
(PUT replaces the whole ruleset); delete with `--method DELETE`.

## 3. `production` environment — required reviewer on the migrate+promote job

The environment exists after the first `web-*` tag run with the new
workflow; creating it ahead of time is the same `PUT`. `prevent_self_review`
is `false` on purpose: on a one-person project the owner is the only
reviewer. The reviewer is referenced by numeric user id.

```sh
OWNER_ID=$(gh api user --jq .id)
gh api --method PUT "repos/$REPO/environments/production" --input - <<JSON
{
  "wait_timer": 0,
  "prevent_self_review": false,
  "reviewers": [ { "type": "User", "id": $OWNER_ID } ],
  "deployment_branch_policy": { "protected_branches": false, "custom_branch_policies": true }
}
JSON
```

With `custom_branch_policies` on, the environment also refuses any ref
that is not explicitly allowed — restrict it to the release tags:

```sh
gh api --method POST "repos/$REPO/environments/production/deployment-branch-policies" \
  -f name='web-*' -f type='tag'
```

Effect: a `web-*` tag push now parks the `promote` job in **Waiting**
until the reviewer approves it in the run's UI (or
`gh api --method POST repos/$REPO/actions/runs/<run_id>/pending_deployments -f 'environment_ids[]=<env_id>' -f state=approved -f comment=ok`;
the env id comes from `gh api repos/$REPO/environments/production --jq .id`).
The `announce` job needs no gate — it only posts to Discord after
`promote` succeeds.

Check: `gh api "repos/$REPO/environments/production" --jq '{protection_rules, deployment_branch_policy}'`.

## 4. Secrets that should move with the gate (optional)

`SUPABASE_DB_URL_ADMIN` and `RELEASE_DEPLOY_KEY` can become
*environment* secrets of `production` instead of repository secrets, so
no non-gated workflow can read them:

```sh
gh secret set SUPABASE_DB_URL_ADMIN --env production < /dev/stdin
gh secret set RELEASE_DEPLOY_KEY   --env production < /dev/stdin
gh secret delete SUPABASE_DB_URL_ADMIN
gh secret delete RELEASE_DEPLOY_KEY
```

`db-backup.yml` also reads `SUPABASE_DB_URL_ADMIN` — give its `dump`
job `environment: production` too (unattended daily runs would then
wait for approval, so only do this with the reviewer rule *off* on a
second environment, e.g. `backups`, or leave that secret at repo level).
