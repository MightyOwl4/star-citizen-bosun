/**
 * Orgs (022): the manage panel under the OrgsArea "+" tab — the orgs
 * you are in (role + contributing/viewing state) with the cross-org
 * drain priority arrows, create a new one (born a draft), join by
 * invite code. Everything inside an org lives in its own tab set
 * (/orgs/:orgId/:section).
 */
import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { PageHelp } from '@/components/PageHelp/PageHelp';
import { useCreateOrg, useJoinOrg, useMyOrgs, useSwapAttachments } from '@/lib/api/orgs';
import styles from './OrgsPage.module.scss';

const MAX_ORG_NAME = 80;

export function OrgsPage() {
  const { data: memberships = [], isPending } = useMyOrgs();
  const createOrg = useCreateOrg();
  const joinOrg = useJoinOrg();
  const swap = useSwapAttachments();
  // the exclusivity drain runs over these, top to bottom — only
  // contributing memberships take part, so only they get the arrows
  const contributing = memberships.filter((m) => m.lens_id !== null);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const onCreate = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length === 0) return;
    setError(null);
    createOrg.mutate(trimmed, {
      onSuccess: () => setName(''),
      onError: (err) => setError(err.message),
    });
  };

  const onJoin = (e: FormEvent) => {
    e.preventDefault();
    if (code.trim().length === 0) return;
    setError(null);
    joinOrg.mutate(code, {
      onSuccess: () => setCode(''),
      onError: (err) => setError(err.message),
    });
  };

  return (
    <div className={styles.page}>
      <header className={styles.head}>
        <h2 className={styles.title}>Your organisations</h2>
        <PageHelp corner="inline" title="Orgs — a shared view, not a shared hangar">
          <p>
            An organisation is a <strong>virtual</strong> shared inventory:
            members attach one of their lenses and what it exposes shows up
            in the org pool. Nothing is ever transferred — everyone keeps
            their own stock, and leaving takes it with you.
          </p>
          <p>
            A new org starts as a <strong>draft</strong>: share links stay
            off until at least two members contribute a lens. Invites are
            links — mint one on the org&rsquo;s Members tab and hand it out.
          </p>
          <p>
            The <strong>wishlist</strong> is the org&rsquo;s crafting queue:
            goals arrive from Crafting (the &ldquo;+ Org&rdquo; button on a
            preset card). Members <strong>pledge</strong> exact quantities
            their hangars can back, hand the goods to the wishlist lead, and
            confirmed deliveries land on the Contributors hero board.
            Delivered goods wait in the lead&rsquo;s hangar earmarked for the
            goal — outranking even the lead&rsquo;s own plans — until the
            goal is removed.
          </p>
          <p>
            <strong>Trade</strong> prices the pool like your own Market view
            — what a selling run could fetch — and drafts the org&rsquo;s
            WTS post.
          </p>
        </PageHelp>
      </header>

      {memberships.length === 0 && !isPending ? (
        <p className={styles.empty}>
          You are not in any organisation yet — create one below, or join
          with an invite code.
        </p>
      ) : (
        <ul className={styles.list}>
          {memberships.map((m) => {
            const drainIdx = contributing.findIndex((c) => c.id === m.id);
            return (
              <li key={m.id} className={styles.listItem}>
                <Link to={`/orgs/${m.org_id}`} className={styles.orgCard}>
                  <span className={styles.orgName}>{m.org?.name ?? `org ${m.org_id}`}</span>
                  <span className={styles.badges}>
                    {m.role === 'owner' && <span className={styles.roleBadge}>owner</span>}
                    <span className={m.lens_id !== null ? styles.contributing : styles.viewing}>
                      {m.lens_id !== null ? 'contributing' : 'viewing'}
                    </span>
                  </span>
                </Link>
                {drainIdx !== -1 && contributing.length > 1 && (
                  <span className={styles.orderBtns} title="drain priority: stock flows to the top org first">
                    <button
                      type="button"
                      disabled={drainIdx === 0 || swap.isPending}
                      onClick={() => swap.mutate([contributing[drainIdx], contributing[drainIdx - 1]])}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={drainIdx === contributing.length - 1 || swap.isPending}
                      onClick={() => swap.mutate([contributing[drainIdx], contributing[drainIdx + 1]])}
                    >
                      ↓
                    </button>
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <div className={styles.forms}>
        <form className={styles.form} onSubmit={onCreate}>
          <label className={styles.label} htmlFor="org-create">Create an org</label>
          <div className={styles.row}>
            <input
              id="org-create"
              className={styles.input}
              value={name}
              maxLength={MAX_ORG_NAME}
              placeholder="org name"
              onChange={(e) => setName(e.target.value)}
            />
            <button
              type="submit"
              className={styles.primaryBtn}
              disabled={name.trim().length === 0 || createOrg.isPending}
            >
              create
            </button>
          </div>
        </form>
        <form className={styles.form} onSubmit={onJoin}>
          <label className={styles.label} htmlFor="org-join">Join with a code</label>
          <div className={styles.row}>
            <input
              id="org-join"
              className={styles.input}
              value={code}
              placeholder="invite code"
              onChange={(e) => setCode(e.target.value)}
            />
            <button
              type="submit"
              className={styles.primaryBtn}
              disabled={code.trim().length === 0 || joinOrg.isPending}
            >
              join
            </button>
          </div>
        </form>
      </div>
      {error !== null && <p className={styles.error}>{error}</p>}
    </div>
  );
}
