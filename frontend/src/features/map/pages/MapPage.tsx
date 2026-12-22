import { useLocale } from '../../../shared/i18n';
import { useState } from 'react';
import { DeviceStatus } from '../../devices';
import type { Device, DevicesState } from '../../devices';
import { DeviceMap } from '../components/DeviceMap';
import { DeviceReadingSummary } from '../components/DeviceReadingSummary';
import { useStaleReadingIds } from '../state/useStaleReadingIds';
import styles from '../styles/MapPage.module.css';

const emptyDevices: Device[] = [];

export function MapPage({ state, onRetry }: { state: DevicesState; onRetry: () => void }) {
  const { t } = useLocale();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const devices = state.status === 'ready' ? state.devices : emptyDevices;
  const staleReadingIds = useStaleReadingIds(devices);

  function deselectDevice(id: string) {
    setSelectedId((current) => (current === id ? null : current));
  }

  return (
    <div className={styles.layout}>
      <section className={styles.mapFrame} aria-label={t('map.label')}>
        <DeviceMap
          devices={devices}
          staleReadingIds={staleReadingIds}
          selectedId={selectedId}
          onSelect={setSelectedId}
          onDeselect={deselectDevice}
        />
      </section>

      <section className={styles.panel} aria-labelledby="devices-title">
        <div className={styles.panelHeader}>
          <h2 id="devices-title">{t('devices.title')}</h2>
          {state.status === 'ready' && <span className={styles.count}>{devices.length}</span>}
        </div>

        {state.status === 'loading' && (
          <p className={styles.message} role="status">{t('devices.loading')}</p>
        )}

        {state.status === 'error' && (
          <div className={styles.message}>
            <p role="alert">{t('devices.error')}</p>
            <button type="button" className={styles.retry} onClick={onRetry}>{t('devices.retry')}</button>
          </div>
        )}

        {state.status === 'ready' && devices.length === 0 && (
          <p className={styles.message} role="status">{t('devices.empty')}</p>
        )}

        {devices.length > 0 && (
          <ul className={styles.deviceList}>
            {devices.map((device) => (
              <li key={device.id}>
                <button
                  type="button"
                  className={styles.deviceButton}
                  aria-pressed={device.id === selectedId}
                  onClick={() => setSelectedId((current) => current === device.id ? null : device.id)}
                >
                  <span className={styles.deviceIdentity}>
                    <strong>{device.locationName}</strong>
                    <span className={styles.deviceId}>{device.id}</span>
                  </span>
                  <DeviceStatus device={device} />
                  <DeviceReadingSummary reading={device.latestReading} isStale={staleReadingIds.has(device.id)} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
