import { useLocale } from '../../../shared/i18n';
import { getDeviceStatus, type DeviceCore } from '../../devices';
import type { CommandRequest } from '../model/commandRequest';
import styles from '../styles/AdminPage.module.css';

type Props = {
  device: DeviceCore;
  isBusy: boolean;
  send: (request: CommandRequest) => Promise<void>;
};

export function DeviceActions({ device, isBusy, send }: Props) {
  const { t } = useLocale();
  const { isFull, isIncidentLocked, isAccepting } = getDeviceStatus(device);
  const isFrozen = device.mode === 'maintenance';

  return (
    <div className={styles.actions}>
      {device.mode === 'active' && (
        <button type="button" className={styles.action} disabled={isBusy}
          onClick={() => void send({ type: 'setMode', mode: 'maintenance' })}>
          {t('actions.freeze')}
        </button>
      )}
      {isFrozen && (
        <button type="button" className={styles.action} disabled={isBusy}
          onClick={() => void send({ type: 'setMode', mode: 'active' })}>
          {t('actions.unfreeze')}
        </button>
      )}
      {device.freezeReason !== 'waitingForReturo' && (
        <button type="button" className={styles.secondaryAction} disabled={isBusy}
          onClick={() => void send({ type: 'setMode', mode: 'maintenance', freezeReason: 'waitingForReturo' })}>
          {t('actions.wait')}
        </button>
      )}
      {isFull && (
        <button type="button" className={styles.action} disabled={isBusy}
          onClick={() => void send({ type: 'replaceBag' })}>
          {t('actions.bag')}
        </button>
      )}
      {device.id === 'sgr-03' && isAccepting && (
        <button type="button" className={styles.secondaryAction} disabled={isBusy}
          onClick={() => void send({ type: 'simulateDoorOpen' })}>
          {t('actions.simulate')}
        </button>
      )}
      {isIncidentLocked && (
        <button type="button" className={styles.action} disabled={isBusy}
          onClick={() => void send({ type: 'resolveIncident' })}>
          {t('actions.confirm')}
        </button>
      )}
    </div>
  );
}
