import { useState } from 'react';
import { applyTheme, storedTheme, type ThemeId } from '@/lib/theme';

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeId>(storedTheme);
  const setTheme = (id: ThemeId) => {
    applyTheme(id);
    setThemeState(id);
  };
  return { theme, setTheme };
}
