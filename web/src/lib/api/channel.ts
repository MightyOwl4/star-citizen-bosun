/**
 * Change channel (031): the WHY of a holdings write. Declared per
 * request through x-bosun-* headers; the audit trigger
 * (log_holding_change, 00057) stamps it on every holding_changes row.
 * RPCs that know better (craft_item, undo_craft, write_off_*) set
 * transaction-local settings that win over the headers. Anything that
 * declares nothing is 'edited'.
 */
export type Channel =
  | 'added'
  | 'edited'
  | 'deleted'
  | 'trade'
  | 'transit'
  | 'craft'
  | 'uncraft'
  | 'patch'
  | 'equip'
  | 'lost'
  | 'scan';

export type RefKind = 'trade' | 'transit' | 'craft';

export interface ChangeContext {
  channel: Channel;
  ref?: { kind: RefKind; id: number };
}

interface HeaderCarrier {
  setHeader(name: string, value: string): this;
}

/** Tag a postgrest builder (table write or rpc call) with the channel. */
export function withChannel<T extends HeaderCarrier>(builder: T, ctx: ChangeContext): T {
  let b = builder.setHeader('x-bosun-channel', ctx.channel);
  if (ctx.ref) {
    b = b.setHeader('x-bosun-ref-kind', ctx.ref.kind).setHeader('x-bosun-ref-id', String(ctx.ref.id));
  }
  return b;
}

export const tradeRef = (id: number): ChangeContext => ({ channel: 'trade', ref: { kind: 'trade', id } });
export const transitRef = (id: number): ChangeContext => ({
  channel: 'transit',
  ref: { kind: 'transit', id },
});
