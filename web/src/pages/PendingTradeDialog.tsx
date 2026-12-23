/**
 * 058: the trade dialog opened from a pending action. Mounted only
 * while one is being recorded, so the dialog's data loads on demand.
 */
import { TradeDialog } from './TradeDialog';
import { useTradeDialogData } from './TradeLauncher';
import type { PendingTrade } from '@/lib/api/pendingActions';

export function PendingTradeDialog({
  action,
  placeLabel,
  donate = false,
  onClose,
}: {
  action: PendingTrade;
  placeLabel: string;
  /** 068: money sent that was a gift */
  donate?: boolean;
  onClose: () => void;
}) {
  const { holdingsLoaded, ...data } = useTradeDialogData();
  // the seed is worked out once, on mount: wait for the stock and catalog
  if (data.materials.length === 0 || data.locationsByUuid.size === 0 || !holdingsLoaded) return null;
  return (
    <TradeDialog
      initialMode={action.direction}
      {...data}
      prefill={{
        kind: action.kind,
        mode: action.direction,
        donate,
        eventId: action.eventId,
        at: action.at,
        materialUuid: action.materialUuid,
        scu: action.scu,
        unitPrice: action.unitPrice,
        total: action.total,
        counterparty: action.counterparty,
        parts: action.eventIds.length,
        locationUuid: action.locationUuid,
        placeLabel,
      }}
      onClose={onClose}
    />
  );
}
