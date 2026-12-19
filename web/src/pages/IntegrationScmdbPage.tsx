/**
 * SCMDB Sync Sink setup (feature 010): verbose, screenshot-guided
 * instructions — the target audience has zero tech knowledge. While
 * enabled Bosun is a strict replica: owned/favorite marks mirror
 * SCMDB and are read-only here.
 */
import { useState } from 'react';
import { Link } from 'react-router';
import { useBlueprintFlags } from '@/lib/api/blueprintFlags';
import {
  sinkUrl,
  useDisableScmdb,
  useEnableScmdb,
  useRenewScmdbLink,
  useIntegration,
} from '@/lib/api/integrations';
import styles from './IntegrationScmdbPage.module.scss';

export function IntegrationScmdbPage() {
  const { data: integ, isPending } = useIntegration('scmdb');
  const { data: flags } = useBlueprintFlags();
  const enable = useEnableScmdb();
  const disable = useDisableScmdb();
  const renew = useRenewScmdbLink();
  const [confirmingRenew, setConfirmingRenew] = useState(false);
  const [confirmingEnable, setConfirmingEnable] = useState(false);
  const [confirmingDisable, setConfirmingDisable] = useState(false);
  const [copied, setCopied] = useState(false);

  const enabled = integ?.enabled ?? false;
  // only owned marks are governed by SCMDB — favorites never leave Bosun
  const localMarks = flags ? [...flags.values()].filter((f) => f.owned).length : 0;

  const startEnable = () => {
    // only warn when there is actually something to lose
    if (localMarks > 0) setConfirmingEnable(true);
    else enable.mutate();
  };

  const copy = async () => {
    if (!integ) return;
    await navigator.clipboard.writeText(sinkUrl(integ.sink_token));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className={styles.page}>
      <Link to="/settings/integrations" className={styles.back}>
        ‹ Integrations
      </Link>
      <h1 className={styles.title}>
        SCMDB blueprint sync
        <span className={enabled ? styles.statusOn : styles.statusOff}>
          {enabled ? 'enabled' : 'disabled'}
        </span>
      </h1>

      <section className={styles.card}>
        <p>
          <a href="https://scmdb.net" target="_blank" rel="noreferrer noopener">
            SCMDB
          </a>{' '}
          is the best place to hunt blueprints: its mission database tracks your
          reputation, XP and blueprint awards live while you play — territory Bosun
          deliberately leaves to them. If you mark your blueprints as owned there,
          Bosun can mirror those marks into the crafting library automatically, so
          you never maintain the same list twice.
        </p>
        <p className={styles.hint}>
          The sync is one-way by SCMDB&apos;s design: they push, we listen, nothing
          about your Bosun account ever leaves. While enabled, your <strong>owned</strong>{' '}
          marks are governed by SCMDB and read-only in Bosun; favorite stars are not
          part of the sync and stay yours to edit here.
        </p>
      </section>

      {!isPending && !enabled && (
        <section className={styles.card}>
          {!confirmingEnable ? (
            <button className={styles.primaryBtn} onClick={startEnable} disabled={enable.isPending}>
              Enable SCMDB sync
            </button>
          ) : (
            <div className={styles.warnBox}>
              <p>
                You have <strong>{localMarks}</strong> owned
                {localMarks === 1 ? ' mark' : ' marks'} made here in Bosun. Enabling
                the sync discards them — SCMDB becomes the source of truth for owned
                blueprints and its marks take over. Favorite stars are untouched.
              </p>
              <div className={styles.btnRow}>
                <button
                  className={styles.dangerBtn}
                  onClick={() => {
                    setConfirmingEnable(false);
                    enable.mutate();
                  }}
                >
                  Discard mine &amp; enable
                </button>
                <button className={styles.ghostBtn} onClick={() => setConfirmingEnable(false)}>
                  Cancel
                </button>
              </div>
            </div>
          )}
          {enable.isError && <p className={styles.error}>{enable.error.message}</p>}
        </section>
      )}

      {enabled && integ && (
        <>
          <section className={styles.card}>
            <h2 className={styles.section}>Step 1 — copy your personal link</h2>
            <p>
              This link is yours alone — anyone who has it can write your blueprint
              list, so treat it like a password. Don&apos;t post it anywhere public.
            </p>
            <div className={styles.copyRow}>
              <input className={styles.urlInput} readOnly value={sinkUrl(integ.sink_token)} />
              <button className={styles.primaryBtn} onClick={copy}>
                {copied ? 'Copied ✓' : 'Copy'}
              </button>
            </div>
            {!confirmingRenew ? (
              <p>
                Pasted it somewhere it should not be?{' '}
                <button className={styles.ghostBtn} onClick={() => setConfirmingRenew(true)}>
                  New link
                </button>
              </p>
            ) : (
              <p>
                The present link stops working at once, and SCMDB keeps sending to it until you
                paste the new one there (Step 2).{' '}
                <button
                  className={styles.primaryBtn}
                  disabled={renew.isPending}
                  onClick={() => renew.mutate(undefined, { onSuccess: () => setConfirmingRenew(false) })}
                >
                  {renew.isPending ? 'Making…' : 'Make a new link'}
                </button>{' '}
                <button className={styles.ghostBtn} onClick={() => setConfirmingRenew(false)}>
                  Keep this one
                </button>
              </p>
            )}
            {renew.isError && <p className={styles.error}>{renew.error.message}</p>}
          </section>

          <section className={styles.card}>
            <h2 className={styles.section}>Step 2 — add it on SCMDB</h2>
            <ol className={styles.steps}>
              <li>
                Open{' '}
                <a href="https://scmdb.net" target="_blank" rel="noreferrer noopener">
                  scmdb.net
                </a>{' '}
                and sign in.
              </li>
              <li>
                Open your <strong>profile</strong> and scroll to the{' '}
                <strong>Sync Sinks</strong> section.
              </li>
              <li>
                Press <strong>Add</strong>. In the form: label it (for example
                &quot;Bosun&quot;), paste your copied link into <strong>URL</strong>,
                and under <strong>Push events</strong> keep only{' '}
                <strong>Blueprints</strong> checked — Bosun has no use for the rest.
              </li>
              <li>
                Press <strong>Add</strong> to save.
              </li>
            </ol>
            <img
              className={styles.screenshot}
              src="/integrations/scmdb-add-sink.png"
              alt="SCMDB Sync Sinks form with label, URL and push-event checkboxes"
            />
          </section>

          <section className={styles.card}>
            <h2 className={styles.section}>Step 3 — done</h2>
            <p>
              From now on, marking a blueprint owned on SCMDB (by hand, via their Log
              Watcher, or when a blueprint mission completes) shows up here within
              moments. SCMDB also sends a full snapshot of your collection when the
              sink is added — if your marks don&apos;t appear, look for a resync
              option on their Sync Sinks section.
            </p>
          </section>

          <section className={styles.dangerCard}>
            <h2 className={styles.section}>Disable</h2>
            {!confirmingDisable ? (
              <button className={styles.ghostBtn} onClick={() => setConfirmingDisable(true)}>
                Disable SCMDB sync…
              </button>
            ) : (
              <div className={styles.warnBox}>
                <p>
                  Your personal link stops working immediately (also remove the sink
                  on SCMDB&apos;s side to stop their sending). What should happen to
                  the mirrored owned marks? Favorite stars are yours either way.
                </p>
                <div className={styles.btnRow}>
                  <button
                    className={styles.primaryBtn}
                    onClick={() => {
                      setConfirmingDisable(false);
                      disable.mutate({ wipe: false });
                    }}
                  >
                    Keep them (editable again)
                  </button>
                  <button
                    className={styles.dangerBtn}
                    onClick={() => {
                      setConfirmingDisable(false);
                      disable.mutate({ wipe: true });
                    }}
                  >
                    Wipe them clean
                  </button>
                  <button className={styles.ghostBtn} onClick={() => setConfirmingDisable(false)}>
                    Cancel
                  </button>
                </div>
              </div>
            )}
            {disable.isError && <p className={styles.error}>{disable.error.message}</p>}
          </section>
        </>
      )}
    </div>
  );
}
