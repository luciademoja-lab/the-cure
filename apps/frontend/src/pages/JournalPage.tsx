import { useTranslation } from '../i18n/I18nProvider';

/**
 * La casa di Elayra: la fontana. La scena, la fata e la conversazione le disegna FairyLayer,
 * che resta sopra tutte le pagine; qui c'è solo il posto vuoto (e il titolo per chi legge lo schermo).
 */
export function JournalPage() {
  const { t } = useTranslation();
  return (
    <main className="fairy-home-page">
      <h1 className="visually-hidden">{t('nav.journal')}</h1>
    </main>
  );
}
