import { useTheme } from '@/hooks/useTheme';
import { THEMES, type ThemeId } from '@/lib/theme';
import styles from './ThemeSwitcher.module.scss';

export function ThemeSwitcher() {
  const { theme, setTheme } = useTheme();
  return (
    <label className={styles.wrap} title="Color theme">
      <span className={styles.stamp}>theme:</span>
      <select
        className={styles.select}
        value={theme}
        onChange={(e) => setTheme(e.target.value as ThemeId)}
      >
        {THEMES.map((t) => (
          <option key={t.id} value={t.id}>
            {t.label}
          </option>
        ))}
      </select>
    </label>
  );
}
