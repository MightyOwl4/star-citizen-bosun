/**
 * Logbook (feature 059): a standalone section over what the account
 * already holds — the logbook's events (056), the refinery orders and
 * the trade log. Summaries first, the raw events last. Nothing here
 * writes; deleting the logbook stays in Settings.
 */
import { Navigate, useParams } from 'react-router';
import { TabStrip } from '@/components/TabStrip/TabStrip';
import { LogbookEvents } from '@/pages/LogbookEvents';
import { EarnersTab, OreTab, PlacesTab, PlaytimeTab, ShipsTab, WealthTab } from '@/pages/LogbookInsights';
import styles from './LogbookPage.module.scss';

const TABS = ['wealth', 'playtime', 'ships', 'places', 'ore', 'earners', 'events'] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = {
  wealth: 'Wealth monitor',
  playtime: 'Playtime',
  ships: 'Most loved ship',
  places: 'Home sweet home',
  ore: 'Most mined ore',
  earners: 'Top earners',
  events: 'Raw data',
};

export function LogbookPage() {
  const { tab: tabParam } = useParams();
  if (!TABS.includes(tabParam as Tab)) return <Navigate to="/logbook/wealth" replace />;
  const tab = tabParam as Tab;

  return (
    <div className={styles.page}>
      <h1 className={styles.title}>Logbook</h1>
      <TabStrip tabs={TABS.map((t) => ({ to: `/logbook/${t}`, label: TAB_LABEL[t] }))} />
      {tab === 'wealth' && <WealthTab />}
      {tab === 'playtime' && <PlaytimeTab />}
      {tab === 'ships' && <ShipsTab />}
      {tab === 'places' && <PlacesTab />}
      {tab === 'ore' && <OreTab />}
      {tab === 'earners' && <EarnersTab />}
      {tab === 'events' && <LogbookEvents />}
    </div>
  );
}
