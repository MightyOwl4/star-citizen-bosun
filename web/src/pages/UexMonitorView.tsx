/**
 * Trade → UEX monitor (072): the player's watches over UEX's newest
 * listings and what they found. A watch is made from a small form or
 * from a pasted UEX search link; a hit opens that listing on UEX, a
 * watch opens UEX's own search with its filters. Bosun shows that a
 * listing appeared — reading it and dealing happen on UEX.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Autocomplete } from "@/components/Autocomplete/Autocomplete";
import {
  useMarkHitsSeen,
  useRemoveWatch,
  useSaveWatch,
  useSetWatchRunning,
  useUexFeedState,
  useUexHits,
  useUexTier,
  useUexWatches,
  watchSaveError,
} from "@/lib/api/uexWatches";
import {
  EMPTY_DRAFT,
  NAME_MAX,
  STAR_SYSTEMS,
  WORDS_MAX,
  ago,
  hitAges,
  hitLine,
  newestFirst,
  paceLabel,
  parseUexLink,
  tierInfo,
  timeLeft,
  uexListingLink,
  uexSearchLink,
  watchProblem,
  watchSummary,
  type UexWatch,
  type WatchDraft,
  type WatchHit,
  type WatchPace,
} from "@/lib/uexWatch";
import { uexCategoryName, uexCategorySections } from "@/lib/uexCategories";
import { browserNotifyState, setBrowserNotify } from "@/lib/uexMonitorNotify";
import styles from "./UexMonitorView.module.scss";
import base from "./WtsDialog.module.scss";

/** a good of the catalog that UEX knows by an item id */
export interface WatchGood {
  uuid: string;
  name: string;
  uexItemId: number;
}

const numOrNull = (text: string): number | null => {
  const n = Number(text);
  return text.trim() === "" || !Number.isFinite(n) ? null : n;
};

export function UexMonitorView({ goods }: { goods: WatchGood[] }) {
  const { data: watches = [], isLoading, dataUpdatedAt } = useUexWatches();
  const [now, setNow] = useState(() => Date.now());
  // the clock the "time left" and "ago" texts read; a minute is enough
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(t);
  }, []);
  // a watch just paused lapses "now", which the minute clock above has
  // not reached yet: fresh watches bring a fresh clock, or the card
  // would read as running until the next tick
  useEffect(() => {
    if (dataUpdatedAt) setNow(Date.now());
  }, [dataUpdatedAt]);
  const running = watches.some((w) => timeLeft(w.expires_at, now).active);
  const { data: hits = [] } = useUexHits(running);
  const { data: claim } = useUexTier();
  const { data: feed } = useUexFeedState();
  const markSeen = useMarkHitsSeen();
  const setRunning = useSetWatchRunning();
  const remove = useRemoveWatch();

  const goodByUex = useMemo(
    () => new Map(goods.map((g) => [g.uexItemId, g])),
    [goods],
  );
  const nameOf = (w: WatchDraft) =>
    w.uex_item_id !== null
      ? (goodByUex.get(w.uex_item_id)?.name ?? null)
      : null;

  // what was new when the tab was opened stays marked "new" while it is
  // open; the database is told they are seen, so nothing is announced twice
  const [fresh, setFresh] = useState<ReadonlySet<number>>(new Set());
  const told = useRef(new Set<number>());
  useEffect(() => {
    const unseen = hits
      .filter((h) => h.seen_at === null && !told.current.has(h.id))
      .map((h) => h.id);
    if (unseen.length === 0) return;
    for (const id of unseen) told.current.add(id);
    setFresh((prev) => new Set([...prev, ...unseen]));
    markSeen.mutate(unseen);
    // hits drive this; markSeen rides along
  }, [hits]);

  const [editing, setEditing] = useState<UexWatch | "new" | null>(null);
  const info = claim ? tierInfo(claim) : null;
  const full = info !== null && watches.length >= info.watches;
  const [notify, setNotify] = useState(browserNotifyState);

  const hitsByWatch = useMemo(() => {
    const m = new Map<number, WatchHit[]>();
    for (const h of hits) m.set(h.watch_id, [...(m.get(h.watch_id) ?? []), h]);
    for (const [id, list] of m) m.set(id, newestFirst(list));
    return m;
  }, [hits]);

  return (
    <section className={styles.view}>
      <header className={styles.head}>
        <div className={styles.headText}>
          <p className={styles.lead}>
            A watch is a saved search over the newest listings on the UEX
            marketplace. Bosun tells you when a new listing answers one; you
            read it and deal on UEX.
          </p>
          <p className={styles.meta}>
            {info && (
              <span
                title={
                  info.next ?? "The top tier. A tier, once reached, stays."
                }
              >
                Tier {info.tier} · {watches.length} of {info.watches} watches
                {info.next ? " · what the next tier takes ⓘ" : ""}
              </span>
            )}
            {feed && (
              <span className={feed.ok ? undefined : styles.warn}>
                {feed.ok
                  ? `UEX read ${ago(feed.read_at, now)}`
                  : `UEX is not answering — last read ${ago(feed.read_at, now)}`}
              </span>
            )}
          </p>
        </div>
        <div className={styles.headActions}>
          {notify !== "unsupported" && (
            <button
              className={styles.ghostBtn}
              title={
                notify === "denied"
                  ? "The browser refuses notifications for this site — allow them in the browser’s site settings."
                  : "A browser notification when a watch finds something — only while a Bosun tab is open. The desktop app notifies with the browser closed."
              }
              disabled={notify === "denied"}
              onClick={() =>
                void setBrowserNotify(notify !== "on").then(setNotify)
              }
            >
              {notify === "on"
                ? "🔔 browser notifications on"
                : "🔕 notify in this browser"}
            </button>
          )}
          <button
            className={styles.primaryBtn}
            disabled={full}
            title={
              full
                ? `Tier ${info!.tier} allows ${info!.watches} watches.`
                : undefined
            }
            onClick={() => setEditing("new")}
          >
            + New watch
          </button>
        </div>
      </header>

      {editing !== null && (
        <WatchForm
          key={editing === "new" ? "new" : editing.id}
          watch={editing === "new" ? null : editing}
          goods={goods}
          immediate={info?.immediate ?? false}
          onClose={() => setEditing(null)}
        />
      )}

      {!isLoading && watches.length === 0 && editing === null && (
        <p className={styles.empty}>
          No watches yet. Make one from the form, or paste the link of a search
          from UEX’s Marketplace page.
        </p>
      )}

      {watches.map((w) => {
        const left = timeLeft(w.expires_at, now);
        const mine = hitsByWatch.get(w.id) ?? [];
        const name = nameOf(w);
        return (
          <article
            key={w.id}
            className={left.active ? styles.watch : styles.watchOff}
          >
            <header className={styles.watchHead}>
              <span className={styles.watchName}>
                {w.name ?? watchSummary(w, name)}
              </span>
              {w.name && (
                <span className={styles.watchWhat}>
                  {watchSummary(w, name)}
                </span>
              )}
              <span className={styles.watchMeta}>
                {paceLabel(w.pace_min)} ·{" "}
                <span
                  className={
                    left.active && !left.soon ? undefined : styles.warn
                  }
                >
                  {left.active ? `${left.text} left` : "lapsed — not watching"}
                </span>
              </span>
              <span className={styles.watchActions}>
                <button
                  className={styles.linkBtn}
                  title="Watch for 7 days from now"
                  onClick={() => setRunning.mutate({ id: w.id, running: true })}
                >
                  {left.active ? "Renew" : "Renew — start again"}
                </button>
                {left.active && (
                  <button
                    className={styles.linkBtn}
                    title="Stop watching; Renew starts it again"
                    onClick={() =>
                      setRunning.mutate({ id: w.id, running: false })
                    }
                  >
                    Pause
                  </button>
                )}
                <a
                  className={styles.linkBtn}
                  href={uexSearchLink(w, name)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Open in UEX ↗
                </a>
                <button
                  className={styles.linkBtn}
                  onClick={() => setEditing(w)}
                >
                  Edit
                </button>
                <button
                  className={styles.dangerBtn}
                  onClick={() => remove.mutate(w.id)}
                >
                  Remove
                </button>
              </span>
            </header>
            {mine.length === 0 ? (
              <p className={styles.noHits}>
                Nothing new yet. A watch reports what is listed after it
                started; hits are kept 48 hours.
              </p>
            ) : (
              <ul className={styles.hits}>
                {mine.map((h) => (
                  <li key={h.id} className={styles.hit}>
                    <a
                      className={styles.hitTitle}
                      href={uexListingLink(h.slug)}
                      target="_blank"
                      rel="noreferrer"
                    >
                      {h.title}
                    </a>
                    {fresh.has(h.id) && (
                      <span className={styles.newTag}>new</span>
                    )}
                    <span className={styles.hitLine}>{hitLine(h)}</span>
                    <span className={styles.hitMeta}>
                      {hitAges(h, now)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </article>
        );
      })}
    </section>
  );
}

/** the dialog a watch is made and edited in; a pasted UEX link fills
 * it. A click beside it does not close it — a slip would lose what was
 * typed; ✕, Cancel and Escape do. */
function WatchForm({
  watch,
  goods,
  immediate,
  onClose,
}: {
  watch: UexWatch | null;
  goods: WatchGood[];
  immediate: boolean;
  onClose: () => void;
}) {
  const save = useSaveWatch();
  const [draft, setDraft] = useState<WatchDraft>(() => {
    if (!watch) return EMPTY_DRAFT;
    const { id: _id, expires_at: _e, created_at: _c, ...rest } = watch;
    return rest;
  });
  const set = (patch: Partial<WatchDraft>) =>
    setDraft((d) => ({ ...d, ...patch }));
  const [error, setError] = useState<string | null>(null);

  const [link, setLink] = useState("");
  const [linkNote, setLinkNote] = useState<{
    text: string;
    bad: boolean;
  } | null>(null);
  const readLink = (text: string) => {
    setLink(text);
    if (text.trim() === "") return setLinkNote(null);
    const r = parseUexLink(text);
    if (r.problem) return setLinkNote({ text: r.problem, bad: true });
    const good =
      r.fields.uex_item_id !== undefined
        ? goods.find((g) => g.uexItemId === r.fields.uex_item_id)
        : undefined;
    setDraft((d) => ({
      ...EMPTY_DRAFT,
      name: d.name,
      pace_min: d.pace_min,
      ...r.fields,
      item_uuid: good?.uuid ?? null,
    }));
    setGoodText(good?.name ?? "");
    setLinkNote({
      text:
        r.ignored.length > 0
          ? `Read. Not carried over: ${r.ignored.join(", ")}.`
          : "Read — check the fields below.",
      bad: false,
    });
  };

  const [goodText, setGoodText] = useState(
    () => goods.find((g) => g.uexItemId === draft.uex_item_id)?.name ?? "",
  );
  const goodHits = useMemo(() => {
    const q = goodText.trim().toLowerCase();
    if (q.length < 2) return [];
    return goods
      .filter((g) => g.name.toLowerCase().includes(q))
      .sort(
        (a, b) =>
          Number(b.name.toLowerCase().startsWith(q)) -
            Number(a.name.toLowerCase().startsWith(q)) ||
          a.name.localeCompare(b.name),
      )
      .slice(0, 12);
  }, [goods, goodText]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const sections = useMemo(uexCategorySections, []);
  const problem = watchProblem(draft);
  const submit = async () => {
    if (problem) return setError(problem);
    try {
      await save.mutateAsync({ id: watch?.id, draft });
      onClose();
    } catch (e) {
      setError(watchSaveError(e));
    }
  };

  const numberField = (
    label: string,
    key: "quality_min" | "quality_max" | "price_max",
    hint: string,
    width = "5.5rem",
  ) => (
    <label className={styles.field}>
      <span>{label}</span>
      <input
        className={styles.input}
        style={{ width }}
        inputMode="numeric"
        placeholder={hint}
        value={draft[key] ?? ""}
        onChange={(e) =>
          set({ [key]: numOrNull(e.target.value.replace(/[^\d.]/g, "")) })
        }
      />
    </label>
  );

  return (
    <div className={base.overlay}>
      <div
        className={`${base.dialog} ${styles.dialog}`}
        role="dialog"
        aria-modal="true"
      >
        <header className={base.head}>
          <h3 className={base.title}>
            {watch
              ? `Edit watch · ${watch.name ?? watchSummary(watch, goodText || null)}`
              : "New watch"}
          </h3>
          <button
            type="button"
            className={base.close}
            title="close"
            onClick={onClose}
          >
            ✕
          </button>
        </header>
        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          {!watch && (
            <label className={styles.fieldWide}>
              <span>Paste a UEX search link (optional)</span>
              <input
                className={styles.input}
                placeholder="https://uexcorp.space/marketplace/home/?search=…"
                value={link}
                onChange={(e) => readLink(e.target.value)}
              />
              {linkNote && (
                <span
                  className={
                    linkNote.bad ? styles.fieldError : styles.fieldNote
                  }
                >
                  {linkNote.text}
                </span>
              )}
            </label>
          )}
          <div className={styles.row}>
            <label className={styles.field}>
              <span>Good</span>
              <Autocomplete
                placeholder="a material or an item…"
                query={goodText}
                onQuery={(q) => {
                  setGoodText(q);
                  // typing over a picked good unpicks it
                  if (draft.uex_item_id !== null)
                    set({ uex_item_id: null, item_uuid: null });
                }}
                hits={goodHits}
                keyOf={(g) => g.uuid}
                renderHit={(g) => g.name}
                onPick={(g) => {
                  setGoodText(g.name);
                  set({ uex_item_id: g.uexItemId, item_uuid: g.uuid });
                }}
              />
            </label>
            <label className={styles.field}>
              <span>Words in the title</span>
              <input
                className={styles.input}
                maxLength={WORDS_MAX}
                placeholder="every word must be there"
                value={draft.words ?? ""}
                onChange={(e) => set({ words: e.target.value })}
              />
            </label>
            <label className={styles.field}>
              <span>Listings that</span>
              <select
                className={styles.input}
                value={draft.operation}
                onChange={(e) =>
                  set({ operation: e.target.value as "sell" | "buy" })
                }
              >
                <option value="sell">want to sell</option>
                <option value="buy">want to buy</option>
              </select>
            </label>
            <label className={styles.field}>
              <span>Category on UEX</span>
              <select
                className={styles.input}
                value={draft.id_category ?? ""}
                title="The tree on the left of UEX’s Marketplace page. Narrows a search like “iron” to the ore, the armour or the decoration."
                onChange={(e) =>
                  set({
                    id_category:
                      e.target.value === "" ? null : Number(e.target.value),
                  })
                }
              >
                <option value="">any</option>
                {sections.map((s) => (
                  <optgroup key={s.section} label={s.section}>
                    {s.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
                {draft.id_category !== null &&
                  !sections.some((s) =>
                    s.categories.some((c) => c.id === draft.id_category),
                  ) && (
                    <option value={draft.id_category}>
                      {uexCategoryName(draft.id_category)}
                    </option>
                  )}
              </select>
            </label>
          </div>
          <div className={styles.row}>
            {numberField("Quality from", "quality_min", "any")}
            {numberField("to", "quality_max", "any")}
            {numberField("Price up to", "price_max", "any", "8rem")}
            <label className={styles.field}>
              <span>System</span>
              <select
                className={styles.input}
                value={draft.id_star_system ?? ""}
                onChange={(e) =>
                  set({
                    id_star_system:
                      e.target.value === "" ? null : Number(e.target.value),
                  })
                }
              >
                <option value="">any</option>
                {STAR_SYSTEMS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
                {draft.id_star_system !== null &&
                  !STAR_SYSTEMS.some((s) => s.id === draft.id_star_system) && (
                    <option value={draft.id_star_system}>
                      system {draft.id_star_system}
                    </option>
                  )}
              </select>
            </label>
            <label className={styles.field}>
              <span>Check</span>
              <select
                className={styles.input}
                value={draft.pace_min}
                onChange={(e) =>
                  set({ pace_min: Number(e.target.value) as WatchPace })
                }
                title="How often this watch is checked against what arrived on UEX. One check, one notification."
              >
                {([1, 15, 30, 60] as WatchPace[]).map((p) => (
                  <option key={p} value={p} disabled={p === 1 && !immediate}>
                    {paceLabel(p)}
                    {p === 1 && !immediate ? " (tier 3)" : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className={styles.field}>
              <span>Name</span>
              <input
                className={styles.input}
                maxLength={NAME_MAX}
                placeholder="optional"
                value={draft.name ?? ""}
                onChange={(e) => set({ name: e.target.value })}
              />
            </label>
          </div>
          <p className={styles.formNote}>
            The price is compared as the listing states it, in its own unit. A
            quality limit leaves out listings that state no quality.{" "}
            {watch
              ? "Editing keeps the time the watch has left."
              : "A watch runs 7 days; Renew adds 7 from then."}
          </p>
          {error && (
            <p className={styles.fieldError} role="alert">
              {error}
            </p>
          )}
          <div className={styles.formActions}>
            <button
              type="submit"
              className={styles.primaryBtn}
              disabled={save.isPending}
            >
              {watch ? "Save" : "Watch"}
            </button>
            <button type="button" className={styles.ghostBtn} onClick={onClose}>
              Cancel
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
