import { useLocale } from '../../../shared/i18n';
import type { DeviceNotification } from '../../devices';
import styles from '../styles/AdminPage.module.css';

type Props = {
  notifications: DeviceNotification[];
  hasError: boolean;
  ownerLanguage?: 'ro' | 'en';
  languageSave: 'idle' | 'saving' | 'error';
  onLanguageChange: (language: 'ro' | 'en') => void;
};

function Email({ message }: { message: DeviceNotification }) {
  const { t, language, dateFormat } = useLocale();
  const translation = message.translation?.language === language ? message.translation : null;
  const content = translation ?? message;
  const original = { language: (message.language ?? 'ro').toUpperCase() };

  return (
    <details className={styles.letter}>
      <summary>
        <strong lang={content.language ?? 'ro'}>{content.subject}</strong>
        <time dateTime={message.occurredAt}>{dateFormat.format(new Date(message.occurredAt))}</time>
      </summary>
      <span className={styles.caption}>{message.recipient} · {message.deviceId}</span>
      <span className={styles.origin}>{t(translation ? 'inbox.translated' : 'inbox.original', original)}</span>
      <p lang={content.language ?? 'ro'}>{content.body}</p>
      {translation && (
        <details className={styles.original}>
          <summary>{t('inbox.viewOriginal', original)}</summary>
          <div lang={message.language ?? 'ro'}>
            <strong>{message.subject}</strong>
            <p>{message.body}</p>
          </div>
        </details>
      )}
    </details>
  );
}

export function DemoInbox({ notifications, hasError, ownerLanguage, languageSave, onLanguageChange }: Props) {
  const { t } = useLocale();
  return (
    <section className={styles.inbox} aria-labelledby="demo-inbox-title">
      <h2 id="demo-inbox-title">{t('inbox.title')}</h2>
      {ownerLanguage && (
        <label className={styles.language}>
          {t('inbox.language')}
          <select
            value={ownerLanguage}
            disabled={languageSave === 'saving'}
            onChange={event => onLanguageChange(event.target.value === 'en' ? 'en' : 'ro')}
          >
            <option lang="ro" value="ro">Română</option>
            <option lang="en" value="en">English</option>
          </select>
        </label>
      )}
      {languageSave === 'saving' && <p role="status">{t('inbox.saving')}</p>}
      {languageSave === 'error' && <p role="alert">{t('inbox.saveError')}</p>}
      {hasError && <p role="status">{t('inbox.error')}</p>}
      {notifications.length === 0 && !hasError && <p role="status">{t('inbox.empty')}</p>}
      {notifications.length > 0 && (
        <ul className={styles.letters}>
          {notifications.map(message => (
            <li key={`${message.deviceId}/${message.eventId}`}>
              <Email message={message} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
