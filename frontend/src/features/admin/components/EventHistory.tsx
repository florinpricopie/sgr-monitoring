import { useLocale } from '../../../shared/i18n';
import type { DeviceDetail } from '../../devices';
import styles from '../styles/AdminPage.module.css';

export function EventHistory({ events }: { events: DeviceDetail['events'] }) {
  const { t, eventFormat } = useLocale();

  function eventName(id: number) {
    switch (id) {
      case 1: return t('actions.bag');
      case 2: return t('events.full');
      case 3: return t('devices.incident');
      default: return t('events.unknown', { id });
    }
  }

  return (
    <section className={styles.inbox}>
      <h2>{t('events.title')}</h2>
      {!events.length && <p>{t('events.empty')}</p>}
      {events.map(event => (
        <p key={event.eventId}>
          {eventName(event.typeId)} · {eventFormat.format(new Date(event.occurredAt))}
        </p>
      ))}
    </section>
  );
}
