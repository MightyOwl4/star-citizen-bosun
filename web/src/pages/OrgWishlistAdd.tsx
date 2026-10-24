/**
 * "+ Org" on a preset card (022 refinement): the org wishlist takes
 * its goals the same preset-based way the personal one does — the
 * card's preset is SNAPSHOTTED onto the entry (00073). Rendered only
 * for users who OWN at least one org (owners curate the wishlist); a
 * single org takes the goal directly, several open a picker. The
 * entry lands as ×1 "desired" with the org's default lead — count,
 * tier and lead are tuned on the org page.
 */
import { useEffect, useState } from 'react';
import { useAddOrgWishlistEntryToOrg, useMyOrgs, type MyMembership } from '@/lib/api/orgs';
import type { CraftPreset } from '@/lib/api/presets';
import base from './AddShipDialog.module.scss';
import styles from './OrgWishlistAdd.module.scss';

export function OrgWishlistAddButton({
  blueprintUuid,
  preset,
  className,
}: {
  blueprintUuid: string;
  preset: CraftPreset;
  className: string;
}) {
  const { data: memberships = [] } = useMyOrgs();
  const add = useAddOrgWishlistEntryToOrg();
  const [picking, setPicking] = useState(false);
  const [addedTo, setAddedTo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const owned = memberships.filter((m) => m.role === 'owner');
  // no org to curate — the button has no business on this card
  if (owned.length === 0) return null;

  const send = (m: MyMembership) => {
    setError(null);
    add.mutate(
      {
        org_id: m.org_id,
        blueprint_uuid: blueprintUuid,
        count: 1,
        tier: 1,
        lead_user_id: null,
        preset_name: preset.name,
        preset_mode: preset.mode,
        preset_values: [...preset.values.entries()].map(([ordinal, v]) => ({
          ordinal,
          min: v.min,
          max: v.max,
        })),
      },
      {
        onSuccess: () => {
          setAddedTo(m.org?.name ?? `org ${m.org_id}`);
          setPicking(false);
        },
        onError: (e) => setError(e.message),
      },
    );
  };

  return (
    <>
      <button
        className={className}
        disabled={add.isPending}
        title={
          error ??
          (addedTo !== null
            ? `on the ${addedTo} wishlist — again to add once more`
            : 'put this on an org wishlist — this preset is snapshotted onto the goal')
        }
        onClick={() => (owned.length === 1 ? send(owned[0]) : setPicking(true))}
      >
        {error !== null ? '! Org — retry' : addedTo !== null ? `✓ ${addedTo}` : '+ Org'}
      </button>
      {picking && (
        <OrgPicker
          owned={owned}
          error={error}
          busy={add.isPending}
          onPick={send}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
}

function OrgPicker({
  owned,
  error,
  busy,
  onPick,
  onClose,
}: {
  owned: MyMembership[];
  error: string | null;
  busy: boolean;
  onPick: (m: MyMembership) => void;
  onClose: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className={base.overlay} onClick={onClose}>
      <div
        className={base.dialog}
        role="dialog"
        aria-modal="true"
        onClick={(e) => e.stopPropagation()}
      >
        <header className={base.head}>
          <h3 className={base.title}>Which organisation?</h3>
          <button className={base.close} title="close" onClick={onClose}>
            ✕
          </button>
        </header>
        <footer className={base.foot}>
          {error && <span className={base.error}>{error}</span>}
          {owned.map((m) => (
            <button
              key={m.org_id}
              className={styles.orgBtn}
              disabled={busy}
              onClick={() => onPick(m)}
            >
              {m.org?.name ?? `org ${m.org_id}`}
            </button>
          ))}
        </footer>
      </div>
    </div>
  );
}
