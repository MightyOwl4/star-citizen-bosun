# Bosun 0.10.0 — Say it in one rule

*2026-11-07*

## Lens rules, extended

- Expose rules learned **"all but"**: instead of budgeting what goes out, name what stays home. "Expose my iron, all but 2 SCU" lets everything out except the best 2, which stay protected exactly like a keep — later rules can't touch them, and the preview reads the whole thing as one decision.
- Quantities learned **"each"**: a keep (or an all-but) can apply per material instead of one pooled total. "Keep 0.5 SCU of each, just in case" is finally one rule, not one rule per material.
- Rules can target a whole **category** — minerals (ship-mining) or harvestables (hand & ROC), the same split the Materials shelves use. Category rules follow the catalog, so materials added in a future game version are covered without touching the lens.
- Rules can target a **set of materials**: pick up to five into one row ("keep 1 SCU each of Savrilium and Stileron") instead of duplicating the rule per material.
- SCU and pieces never mix in one pooled quantity: where a selection spans both, the quantity applies per material and the editor says why. Quality windows, chain order, breaks, and every lens you already saved behave exactly as before.

## The rule row, reworked

- Subjects are chips: picked materials line up in the row, a slim add box rides beside them, and two category buttons stand in when the row is empty. Everything a rule says fits on its line, and the lines agree — quality boxes, quantities, and controls align down the whole list whatever mode each rule is in.
- "Up to / all but" is a proper two-sided switch (the settings-style segment), so an inverted quantity never reads as a plain budget at a glance.
- A keep's empty quantity box now reads **"all"** — that's what it has always meant ("keep all my 950+" needs no number), and now the blank box says so before the preview does.
- An "all but" with no quantity is just a plain expose — an empty box no longer shuts the window on mixed shelves.

## Small conveniences

- A burned one-off share link deletes in one click, right from the list — the dead link's copy button had no job, and the open-delete-confirm dance is for links that are still alive.

## Under the hood

- A security hardening pass across the whole stack: pinned CI workflows and dependabot, TLS certificate pinning on the data pipeline, security headers on the site, desktop sign-in hardened (PKCE, credentials in the OS vault), database-enforced caps, and an error-reporting scrub that keeps identifiers out of telemetry. Details live in the repo's security policy — found something anyway? SECURITY.md says where to write.
