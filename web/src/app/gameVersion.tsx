/**
 * Global game-version selection (FR-013). Holds the selected dataset
 * version; defaults to the latest complete LIVE build. Crafting hooks
 * take the id from here so every read is version-scoped.
 */
import { createContext, useContext, useMemo, useState, type ReactNode } from 'react';
import { useGameVersions } from '@/lib/api/crafting';
import type { GameVersion } from '@/types/crafting';

interface GameVersionContextValue {
  versions: GameVersion[];
  selected: GameVersion | null;
  select: (id: number) => void;
  isPending: boolean;
}

const GameVersionContext = createContext<GameVersionContextValue | null>(null);

export function GameVersionProvider({ children }: { children: ReactNode }) {
  const { data: versions = [], isPending } = useGameVersions();
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const value = useMemo<GameVersionContextValue>(() => {
    const fallback = versions.find((v) => v.channel === 'LIVE') ?? versions[0] ?? null;
    const selected = versions.find((v) => v.id === selectedId) ?? fallback;
    return { versions, selected, select: setSelectedId, isPending };
  }, [versions, selectedId, isPending]);

  return <GameVersionContext.Provider value={value}>{children}</GameVersionContext.Provider>;
}

export function useGameVersion(): GameVersionContextValue {
  const ctx = useContext(GameVersionContext);
  if (!ctx) throw new Error('useGameVersion must be used inside GameVersionProvider');
  return ctx;
}
