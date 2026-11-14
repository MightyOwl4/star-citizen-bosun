# Bosun 0.11.1 — Locks stay in their lane

*2026-11-08*

- An **"all but" lock no longer pools across materials**: "all but 1 SCU" on a category (or multi-material) rule keeps the best 1 SCU of **each** matched material home. Pooled, it scattered the withheld quantity in slivers over every lane — 0.03 SCU off the Iron, 0.04 off the Ouratite — which is no lock anyone meant. Saved lenses need no edit; existing all-but rules simply evaluate per material now.
- The each/total switch is gone from "all but" rows accordingly — the lock is per material by definition, and the row pins "each" to say so. Keeps are untouched: a pooled "keep 2 SCU of any mineral" stash is still yours to say.
