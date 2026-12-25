# The harbor watch — runbook

One small always-on box that owns the clock for the jobs GitHub's
scheduler cannot be trusted with (spec 052; the seed of 037's daemon).

| Job | What | Pace |
|---|---|---|
| patch watch | CIG's Patch Notes forum → `patch_cycle`, and a confirmed LIVE release → `pu_versions` | 10 min, 5 min while a release candidate is open |
| uex poll | UEX's LIVE version, the second opinion | hourly |
| data sync | the wiki game-data snapshot (`npm run sync -- --channel LIVE`) | every 3 h |
| logbook prune | players' logbook history older than 90 days (056): `logbook_prune()` in batches until it answers 0 | daily |
| uex feed | UEX's newest listings for the UEX monitor (072): one unfiltered read of `marketplace_listings`, the listings not seen before into `uex_feed_listings`, then `run_uex_watches()`. `HARBOR_FEED_SEC` sets the pace (30–3600), `0` switches the job off. After failures it backs off, doubling up to 15 min. One log line an hour. | every minute |
| deletion log | the log of deletions (00120) copied beside the backups — its own timer, §9 | hourly |

The GitHub workflows (`pu-version.yml`, `data-sync.yml`) keep their
schedules as the safety net: the box makes Bosun timely, the crons make
it eventually right if the box is down. Both writers are idempotent.

Nothing talks *to* the box. It needs outbound HTTPS and Postgres only.

## 1. The instance

- t4g.micro (ARM), Amazon Linux 2023, 8 GB gp3.
- Security group: **no inbound rules** if you use SSM Session Manager;
  otherwise SSH (22) from your own address only. Outbound: all.
- A swap file first: 910 MB of memory and none by default, and the
  image build or a heavy sync should not be killed for it.

  ```sh
  sudo dd if=/dev/zero of=/swapfile bs=1M count=1024 && sudo chmod 600 /swapfile
  sudo mkswap /swapfile && sudo swapon /swapfile
  echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
  ```

- Install Docker, the compose plugin and a current buildx (Amazon
  Linux bundles buildx 0.12; compose 5 refuses to build below 0.17 —
  `compose build requires buildx 0.17.0 or later`). Plugins under
  `/usr/local/lib` win over the bundled ones.

  ```sh
  sudo dnf -y upgrade
  sudo dnf install -y docker git
  sudo systemctl enable --now docker
  sudo usermod -aG docker ec2-user        # log out and in again
  sudo mkdir -p /usr/local/lib/docker/cli-plugins
  sudo curl -fsSL -o /usr/local/lib/docker/cli-plugins/docker-compose \
    https://github.com/docker/compose/releases/latest/download/docker-compose-linux-aarch64
  # buildx: the asset name carries the version — take the newest from
  # https://github.com/docker/buildx/releases
  sudo curl -fsSL -o /usr/local/lib/docker/cli-plugins/docker-buildx \
    https://github.com/docker/buildx/releases/download/v0.39.1/buildx-v0.39.1.linux-arm64
  sudo chmod +x /usr/local/lib/docker/cli-plugins/docker-compose \
    /usr/local/lib/docker/cli-plugins/docker-buildx
  ```

- The public address changes on a stop/start (a reboot keeps it);
  attach an Elastic IP if that ever matters. Nothing but the owner's
  `ssh harbor` entry knows the address.

## 2. The code

A read-only deploy key, so the box can pull and nothing else:

```sh
ssh-keygen -t ed25519 -f ~/.ssh/bosun_deploy -N ''
cat ~/.ssh/bosun_deploy.pub     # add under the repo's Settings → Deploy keys, read-only
printf 'Host github.com\n  IdentityFile ~/.ssh/bosun_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
git clone git@github.com:MightyOwl4/star-citizen-bosun.git ~/bosun
cd ~/bosun && git checkout main
```

## 3. First check — before any secret goes on the box

Can this address read the forum at all? (scmdb.net refuses datacenter
addresses; Spectrum might.)

```sh
cd ~/bosun/tools/data-sync
docker build -f Dockerfile.harbor -t bosun-harbor ~/bosun
docker run --rm bosun-harbor npx tsx scripts/patch-watch.mts --probe --known 4.10.3
```

Expected: `forum reachable: 50 threads, …` and a line per version in
flight. A 403 / challenge page here means the watch cannot live on
this address — stop and decide the fallback (the GitHub crons carry on
unchanged in the meantime).

## 4. Credentials

On the box, `tools/data-sync/.env.harbor` (git-ignored), mode 600.
Written from the owner's machine, where the values already live, so
nothing is typed or shown (run in `tools/data-sync`):

```sh
{
  echo "DATABASE_URL=$(grep '^SYNC_DATABASE_URL=' .env.hosted | cut -d= -f2-)"
  grep '^UEX_API_TOKEN=' .env.hosted
  echo "SENTRY_DSN=$(grep '^VITE_SENTRY_DSN=' ../../web/.env | cut -d= -f2-)"
} | ssh harbor 'umask 077; cat > ~/bosun/tools/data-sync/.env.harbor'
```

- `DATABASE_URL` — the **`bosun_sync`** role through the session
  pooler. Never the owner connection. The role needs the 052 grant on
  `patch_cycle`: re-run `supabase/roles/bosun_sync.sql` on the owner
  connection of the project once (it is idempotent; it also sets the
  password — pass the current one, taken from `SYNC_DATABASE_URL`, and
  nothing rotates). The pooler may refuse the role for a minute after.
  The same re-run gives the role the 056 grant: EXECUTE on
  `logbook_prune`, and nothing on the logbook tables — the box can
  delete old history and cannot read an event. Until it is re-run the
  daily prune fails with "permission denied" and says so after three
  days in a row; nothing else is affected.
  The 072 grants ride the same re-run where migration 00128 could not
  give them (it grants them itself when the role exists): insert and
  select on `uex_feed_listings`, update on `uex_feed_state`, EXECUTE
  on `run_uex_watches`. Nothing on watches, hits or tiers — the box
  cannot read what any player watches for. Without them the feed job
  fails with "permission denied" and says so after three reads.
- `UEX_API_TOKEN` — the same token the workflows use. Optional.
- `SENTRY_DSN` — the Bosun project's DSN; notices arrive with
  environment `daemon`. Optional (log only without it).

Migration 00100 must be on the project first (prod gets it through the
web release workflow).

## 5. Run

```sh
cd ~/bosun/tools/data-sync
docker compose -f docker-compose.harbor.yml up -d --build
docker compose -f docker-compose.harbor.yml logs -f --tail 50
```

A healthy start logs `up — watch 10 min …`, then stays quiet: the
watch only logs when a fact changes. The first data sync starts five
minutes after boot.

`restart: always` is the supervisor: the container comes back after a
crash and after a reboot (Docker is enabled at boot), and there is
only ever one. The container runs as a non-root user on a read-only
filesystem with all capabilities dropped.

One tick by hand, without waiting:

```sh
docker compose -f docker-compose.harbor.yml exec harbor npx tsx scripts/patch-watch.mts
```

## 6. Updates — the box keeps itself current

Three layers, each on its own timer. Nothing reaches into the box:
it pulls, with the read-only deploy key it already has.

| Layer | What | When |
|---|---|---|
| Bosun's code | `bin/harbor-update.sh` moves the checkout to the newest `web-X.Y.Z` tag that is on `main` and rebuilds if `tools/data-sync` or `shared` changed | hourly |
| Base image | the same script rebuilds with a fresh `node` image | weekly |
| The OS | `dnf upgrade --security --releasever=latest` | Mondays 04:00 UTC |

**It follows releases, never `main`.** What runs on the box is what
was last released, so the release (pull request, green CI —
`RELEASING.md`) is the review. A web release reaches the box within
the hour; a release that does not touch the box's code moves the
checkout and restarts nothing.

The rules the script keeps: never backwards; never over local changes
in the checkout (it says so once a day); build first and switch
second, so a failed build leaves the running container alone and puts
the checkout back.

**A release is a tag on `main`** (security audit 2026-12-18, F-31).
Only a tag named exactly `web-X.Y.Z` whose commit is an ancestor of
`origin/main` counts; `main` moves by a reviewed pull request only, so
a tag put on any other commit is not a release. Such a tag is skipped
— the box takes the newest one that is on `main` — and said once a
day (`harbor update ignored …`). Tags follow GitHub: one deleted
there is deleted on the box at the next run, one moved there moves.

**How you know.** Every start says which release it is:
`harbor is up (web-0.21.0-0-g0f3e423)` — the tag, the commits past it,
the commit. A failed update is an error notice (`harbor update to …
failed`), repeated hourly until it works. A pending reboot after an OS
update is a warning once a day; the reboot is yours (`sudo reboot` —
the daemon comes back by itself).

Install once (as `ec2-user`, after the checkout holds this script):

```sh
cd ~/bosun/tools/data-sync
sudo cp harbor/bosun-harbor-*.service harbor/bosun-harbor-*.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now bosun-harbor-update.timer bosun-harbor-os.timer
```

Look, run, pause:

```sh
systemctl list-timers 'bosun-harbor-*'            # when each runs next
journalctl -u bosun-harbor-update -n 30            # what the last runs did
bin/harbor-update.sh --dry-run                     # what it would do now
bin/harbor-update.sh                               # do it now (same rules)
bin/harbor-update.sh --force                       # rebuild and restart regardless
sudo systemctl disable --now bosun-harbor-update.timer   # pause self-update
```

The unit files are copies: after a release that changes them, copy
them again and `daemon-reload`.

By hand, the old way, when the timer is paused (this leaves the
checkout wherever you put it — the script will not move it backwards):

```sh
cd ~/bosun && git fetch --tags && git checkout --detach web-X.Y.Z
cd tools/data-sync && docker compose -f docker-compose.harbor.yml up -d --build
```

## 7. When something is wrong

| Notice (Sentry, environment `daemon`) | Meaning | Do |
|---|---|---|
| `patch watch: X is LIVE (declared from the forum)` | info: a release was declared | nothing |
| `patch watch is blind` | three forum reads failed in a row | check the log; Spectrum down, changed, or refusing the address. UEX + the GitHub crons carry on |
| `a LIVE title for X is unconfirmed … over an hour` | CIG posted a LIVE thread whose opening is not the usual sentence | read the thread; declare by hand if it is a release (below) |
| `declared X live over a day ago, UEX still says Y` | the sources disagree | look; if the forum was wrong, remove the row (below) |
| `harbor: game-data sync failed 3 times in a row` | wiki or DB trouble | `logs`, then `npm run sync` by hand |
| `harbor: uex poll failed 3 times in a row` | UEX down or the token expired | check the token; the forum watch is unaffected |
| `harbor crashed (…)` | error: a bug outside any job; the process exited and Docker restarted it | read the stack in the event; many of these in a row = a crash loop |
| `harbor is up (<release>)` | info: the process started (an update, a reboot, or after a crash) | nothing, unless you did not expect it |
| `harbor update to … failed` | error: the hourly self-update could not build or start the new release; the previous one keeps running | `journalctl -u bosun-harbor-update`, then `bin/harbor-update.sh` by hand |
| `harbor update skipped: … local changes` | someone edited files in the box's checkout | `git status` on the box; restore or commit elsewhere |
| `harbor update ignored web-…: not on main` | a `web-X.Y.Z` tag exists on a commit that is not on `main`; the box did not take it | if it is not yours: delete the tag on GitHub and find out who pushed it (a stolen token is the likely reason) |
| `harbor box runs a commit that is not on main` | the checkout was moved by hand to a commit outside `main` | `git status` / `git log -1` on the box; `git checkout --detach web-X.Y.Z` to put it back |
| `harbor update: … no origin/main` | the box's clone does not track `main` (a single-branch clone) | `git remote set-branches origin '*' && git fetch origin` on the box |
| `harbor box needs a reboot` | an OS update is waiting for one | `sudo reboot` at a quiet moment |

**A dead box** sends nothing, so it is caught by absence: every 10
minutes the daemon checks in to the Sentry cron monitor `bosun-harbor`
(environment `daemon`; created by the first check-in, nothing to set
up). Twenty minutes late and Sentry opens a "missed check-in" issue —
so a box that stopped, hung or lost its network is noticed within
about half an hour. The free plan includes exactly one monitor; this
is it. If Sentry refuses the check-in, the daemon says so once a day
(`Sentry did not accept the heartbeat`).

Prove both paths on the box right before the first start:

```sh
docker compose -f docker-compose.harbor.yml run --rm harbor \
  npx tsx scripts/harbor-test-notice.mts --heartbeat
```

Planned downtime: mute the monitor in Sentry (Crons → bosun-harbor)
or expect one "missed" issue.

Declare a release by hand (owner connection):

```sql
insert into pu_versions (version, source) values ('5.0.0', 'seed');
```

Remove a wrong declaration (the only way a row ever leaves — the
table is append-only for every role but the owner):

```sql
delete from pu_versions where version = '5.0.0' and source = 'spectrum';
update patch_cycle set channel = 'PTU', released_at = null, ltp = null
 where version_key = '5';
```

Users who already rolled their inventory on a false release are not
un-rolled by this — which is why a release needs both the LIVE title
and the thread's own opening sentence.

## 8. Cost of being wrong about the box

If the box dies, nothing breaks: `pu-version.yml` still learns of a
release hours later and `data-sync.yml` still pulls the data. The only
loss is timeliness, and `patch_cycle` goes stale (the web's "in PTU"
line shows its last known state; it never claims a release).

## 9. The deletion log's hourly copy

`COMMITMENT.md` promises that a deletion survives a restore: every
account deletion, cleared logbook and share link taken down is
written to `deletion_log` (migration 00120) in the deletion's own
transaction, and the box copies that log out of the database every
hour, beside the backups. `docs/backup-runbook.md` says how a restore
replays it.

What the box needs, once:

1. **An instance role** that may write under `deletions/` in the
   backup bucket and nothing else (IAM → Roles → Create role → AWS
   service → EC2; then EC2 → the instance → Actions → Security →
   Modify IAM role). Its one policy, with the bucket's name filled in:

   ```json
   {
     "Version": "2012-10-17",
     "Statement": [{
       "Effect": "Allow",
       "Action": "s3:PutObject",
       "Resource": "arn:aws:s3:::<bucket>/deletions/*"
     }]
   }
   ```

   It cannot read, list or delete — not even its own copies.
2. **The bucket's name**, in a file of the box's own (the name is not
   in this repository):

   ```sh
   umask 077; mkdir -p ~/.bosun-harbor
   echo 'BUCKET=<bucket>' > ~/.bosun-harbor/deletion-log.env
   ```

3. **The timer**, after one run by hand:

   ```sh
   ~/bosun/tools/data-sync/bin/harbor-deletion-log.sh     # "copied: N rows"
   cd ~/bosun/tools/data-sync
   sudo cp harbor/bosun-harbor-deletion-log.* /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now bosun-harbor-deletion-log.timer
   ```

The sync role reads the log by the grant in 00120 (and in
`supabase/roles/bosun_sync.sql`); it can read nothing the log's rows
point at. A failed copy is said once a day through the box's
reporter. Only production is copied: the box has no connection to
the dev project.
