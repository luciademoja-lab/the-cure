import { useTranslation } from '../../i18n/I18nProvider';

/**
 * I numeri di aiuto, quando qualcuno scrive che sta male davvero.
 * Restano visibili finché la persona non li chiude: Elayra intanto continua a esserci.
 */
export function CrisisCard({ onClose }: { onClose?: () => void }) {
  const { t, locale } = useTranslation();
  return (
    <aside className="crisis-card" role="alert" aria-label={t('crisis.label')}>
      {onClose && (
        <button type="button" className="crisis-close" onClick={onClose} aria-label={t('crisis.close')}>
          ×
        </button>
      )}
      <p className="crisis-lead">{t('crisis.lead')}</p>
      <ul>
        <li>
          <a href="tel:112">112</a> <span>{t('crisis.emergency')}</span>
        </li>
        <li>
          <a href="tel:+390223272327">02 2327 2327</a> <span>{t('crisis.friend')}</span>
        </li>
        <li>
          <a href="https://wa.me/393240117252" target="_blank" rel="noreferrer">
            WhatsApp 324 011 7252
          </a>{' '}
          <span>{t('crisis.whatsapp')}</span>
        </li>
      </ul>
      {locale === 'en' && (
        <p className="crisis-abroad">
          {t('crisis.abroad')}{' '}
          <a href="https://findahelpline.com" target="_blank" rel="noreferrer">
            findahelpline.com
          </a>
        </p>
      )}
    </aside>
  );
}
