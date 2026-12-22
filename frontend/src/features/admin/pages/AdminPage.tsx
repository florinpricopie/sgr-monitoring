import { useLocale } from '../../../shared/i18n';
import { Link } from 'react-router';
import { devicePath } from '../paths';
import { DeviceStatus } from '../../devices';
import type { DevicesState } from '../../devices';
import styles from '../styles/AdminPage.module.css';

export function AdminPage({ state, onRetry }: { state: DevicesState; onRetry: () => void }) {
  const { t, fillFormat } = useLocale();
  if (state.status === 'loading') return <p className={styles.message} role="status">{t('devices.loading')}</p>;

  if (state.status === 'error') {
    return (
      <div className={styles.message}>
        <p role="alert">{t('devices.error')}</p>
        <button type="button" className={styles.action} onClick={onRetry}>{t('devices.retry')}</button>
      </div>
    );
  }

  return (
    <ul className={styles.devices}>
      {state.devices.length === 0 && <li className={styles.message}>{t('devices.empty')}</li>}
      {state.devices.map(device => (
        <li key={device.id}>
          <Link className={styles.deviceLink} to={devicePath(device.id)}>
            <div className={styles.identity}>
              <h2>{device.locationName}</h2>
              <span className={styles.deviceId}>{device.id}</span>
              <span className={styles.caption}>
                {device.latestReading ? `${t('reading.fill')} ${fillFormat.format(device.latestReading.fillPercent / 100)}`
                  : t('reading.pending')}
              </span>
            </div>
            <DeviceStatus device={device} />
            <strong>{t('admin.details')}</strong>
          </Link>
        </li>
      ))}
    </ul>
  );
}
