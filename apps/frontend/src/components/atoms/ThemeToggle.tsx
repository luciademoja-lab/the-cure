import { useTranslation } from '../../i18n/I18nProvider';
import { useTheme } from '../../lib/theme';

/** Ambra o crema: un cerchio con i due colori, la metà accesa è quella in uso. Vale per tutto il sito. */
export function ThemeToggle() {
  const { t } = useTranslation();
  const [theme, setTheme] = useTheme();
  const next = theme === 'ambra' ? 'crema' : 'ambra';
  return (
    <button
      type="button"
      className={`theme-toggle is-${theme}`}
      onClick={() => setTheme(next)}
      aria-label={t('theme.switch', { theme: t(`theme.${next}`) })}
      title={t('theme.switch', { theme: t(`theme.${next}`) })}
    >
      <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true">
        <circle cx="10" cy="10" r="8.2" className="theme-toggle-ring" />
        <path d="M10 1.8a8.2 8.2 0 0 0 0 16.4z" className="theme-toggle-amber" />
        <path d="M10 1.8a8.2 8.2 0 0 1 0 16.4z" className="theme-toggle-cream" />
      </svg>
    </button>
  );
}
