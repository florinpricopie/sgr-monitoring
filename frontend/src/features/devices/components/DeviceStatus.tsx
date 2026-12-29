import { useLocale } from '../../../shared/i18n';
import { DeviceModeLabel } from './DeviceModeLabel';
import { getDeviceStatus } from '../model/deviceStatus';
import type { DeviceCore } from '../types';
import styles from './DeviceStatus.module.css';

export function DeviceStatus({ device }: { device: DeviceCore }) {
  const { t } = useLocale();
  const { isFull, isIncidentLocked, isAccepting } = getDeviceStatus(device);
  const isFrozen = device.mode === 'maintenance';

  if (isAccepting) return <DeviceModeLabel mode="active" modeName={t('devices.available')} />;

  if (!isFrozen && !isFull && !isIncidentLocked) {
    return device.latestReading
      ? <DeviceModeLabel mode={device.mode} modeName={t(`devices.${device.mode}`)} />
      : <DeviceModeLabel mode="pending" modeName={t('devices.pending')} />;
  }

  return (
    <span className={styles.status}>
      <strong>{t('devices.stopped')}</strong>
      <span className={styles.reasons}>
        {isFull && <DeviceModeLabel mode="maintenance" modeName={t('devices.full')} />}
        {isFrozen && (
          <DeviceModeLabel
            mode="maintenance"
            modeName={device.freezeReason === 'waitingForReturo' ? t('devices.waiting') : t(`devices.${device.mode}`)}
          />
        )}
        {isIncidentLocked && <DeviceModeLabel mode="incident" modeName={t('devices.incident')} />}
      </span>
    </span>
  );
}
