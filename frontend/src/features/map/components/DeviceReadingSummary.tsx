import { useLocale } from '../../../shared/i18n';
import type { DeviceReading } from '../../devices';
import styles from '../styles/MapPage.module.css';

export function DeviceReadingSummary({ reading, isStale }: { reading: DeviceReading | null; isStale: boolean }) {
  const { t, fillFormat, timeFormat } = useLocale();
  if (!reading) {
    return <span className={styles.reading}>{t('reading.empty')}</span>;
  }

  return (
    <span className={styles.reading}>
      <span>{t('reading.fill')} <strong>{fillFormat.format(reading.fillPercent / 100)}</strong></span>
      <span>{t('reading.time')} <time dateTime={reading.measuredAt}>{timeFormat.format(new Date(reading.measuredAt))}</time></span>
      {isStale && <span className={styles.staleReading}>{t('reading.stale')}</span>}
    </span>
  );
}
