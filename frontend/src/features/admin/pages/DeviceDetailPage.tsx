import { useLocale } from '../../../shared/i18n';
import { Link } from 'react-router';
import { useId } from 'react';
import { DeviceStatus } from '../../devices';
import { CommandFeedback } from '../components/CommandFeedback';
import { EventHistory } from '../components/EventHistory';
import { DeviceActions } from '../components/DeviceActions';
import { DemoInbox } from '../components/DemoInbox';
import { useDeviceDetail } from '../state/useDeviceDetail';
import styles from '../styles/AdminPage.module.css';

export function DeviceDetailPage({ deviceId }: { deviceId: string }) {
  const { t, errorMessage, fillFormat } = useLocale();
  const headingId = useId();
  const {
    device, state, send, errorCode, loading, pollFailed, retry, languageSave, changeOwnerLanguage,
  } = useDeviceDetail(deviceId);
  const back = <Link className={styles.back} to="/admin">{t('admin.back')}</Link>;
  if (!device) return (
    <>
      {back}
      {loading ? <p role="status">{t('admin.loading')}</p> : (
        <div className={styles.message}>
          <p role="alert">{errorMessage(errorCode, t('admin.error'))}</p>
          <button type="button" className={styles.action} onClick={retry}>{t('devices.retry')}</button>
        </div>
      )}
    </>
  );

  const isBusy = state.status === 'submitting' || state.status === 'pending';

  return (
    <>
      {back}
      <div className={styles.layout}>
        <div className={styles.devices}>
          <article className={styles.device} aria-labelledby={headingId}>
            <div className={styles.identity}>
              <h2 id={headingId}>{device.locationName}</h2>
              <span className={styles.deviceId}>{device.id}</span>
              <span className={styles.caption}>
                {device.latestReading
                  ? <>{t('reading.fill')} <strong>{fillFormat.format(device.latestReading.fillPercent / 100)}</strong></>
                  : t('reading.pending')}
              </span>
            </div>

            <div className={styles.deviceStatus}>
              <DeviceStatus device={device} />
            </div>

            <DeviceActions device={device} isBusy={isBusy} send={send} />

            <CommandFeedback
              state={state} latestCommand={device.latestCommand}
              lastModeCommandId={device.lastModeCommandId} pollFailed={pollFailed}
            />
          </article>
          <EventHistory events={device.events} />
        </div>
        <DemoInbox
          notifications={device.notifications}
          hasError={pollFailed}
          ownerLanguage={device.ownerLanguage}
          languageSave={languageSave}
          onLanguageChange={changeOwnerLanguage}
        />
      </div>
    </>
  );
}
