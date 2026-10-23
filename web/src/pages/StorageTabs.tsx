/**
 * The Storage section's tab strip (020) with an optional context
 * action pinned to its right end. The Logistics tab wears the
 * active-transit count — cargo on the move is invisible in the stock
 * tabs, so the badge is the passive signal that stock is riding
 * somewhere. Every tab renders the strip; useTransits is deduped by
 * TanStack Query, so the badge costs one fetch across the section.
 */
import type { ReactNode } from 'react';
import { TabStrip } from '@/components/TabStrip/TabStrip';
import { useTransits } from '@/lib/api/logistics';

export function StorageTabs({ action }: { action?: ReactNode }) {
  const { data: transits = [] } = useTransits();
  const active = transits.filter((t) => t.status === 'in_transit').length;
  return (
    <TabStrip
      action={action}
      tabs={[
        { to: '/storage/materials', label: 'Materials' },
        { to: '/storage/stash', label: 'Stash' },
        { to: '/storage/commodities', label: 'Commodities' },
        { to: '/storage/logistics', label: 'Logistics', badge: active },
        { to: '/storage/refinement', label: 'Refinement log' },
        { to: '/storage/history', label: 'History' },
        { to: '/storage/lenses', label: 'Lenses' },
      ]}
    />
  );
}
