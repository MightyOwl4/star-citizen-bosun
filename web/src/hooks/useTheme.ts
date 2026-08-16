import { useSettings } from '@/app/settings';
import type { ThemeId } from '@/lib/theme';

/** Theme now rides the settings provider (014): account-backed when
 * signed in, localStorage when anonymous. Same shape as before. */
export function useTheme(): { theme: ThemeId; setTheme: (id: ThemeId) => void } {
  const { theme, setTheme } = useSettings();
  return { theme, setTheme };
}
