-- Market listings (feature 024b): the long-term benchmark behind thin
-- estimates. Exotic qualities (q950+, q1000) are thin in any single
-- month BY DESIGN once the listing rules shed the noise, so the
-- estimate now carries a benchmark built from Bosun's own persisted
-- daily medians across every patch (each finished patch's last week
-- dropped — the end-of-patch dump), and leans on it when the current
-- patch's window holds fewer than three listings. Lifetime distinct
-- listings replace the window count as the evidence behind the
-- reliability flag on that path.

alter table market_price_estimates
  -- long-term weighted median of daily medians, all patches; null = no history yet
  add column benchmark numeric,
  add column benchmark_days integer not null default 0,
  add column benchmark_patches integer not null default 0,
  -- distinct listings ever seen for this cell
  add column lifetime_listings integer not null default 0;

alter table market_price_estimates drop constraint market_price_estimates_blend_window_check;
alter table market_price_estimates
  add constraint market_price_estimates_blend_window_check
  check (blend_window in ('week', 'month', 'previous_patch', 'benchmark'));
