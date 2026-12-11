# The harbor watch — runbook

One small always-on box that owns the clock for the jobs GitHub's
scheduler cannot be trusted with (spec 052; the seed of 037's daemon).

| Job | What | Pace |
|---|---|---|
| patch watch | CIG's Patch Notes forum → `patch_cycle`, and a confirmed LIVE release → `pu_versions` | 10 min, 5 min while a release candidate is open |
| uex poll | UEX's LIVE version, the second opinion | hourly |
| data sync | the wiki game-data snapshot (`npm run sync -- --channel LIVE`) | every 3 h |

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

## 6. Update

```sh
cd ~/bosun && git pull
cd tools/data-sync && docker compose -f docker-compose.harbor.yml up -d --build
docker image prune -f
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
| `harbor is up` | info: the process started (a deploy, a reboot, or after a crash) | nothing, unless you did not expect it |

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
