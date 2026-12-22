import { useLocale } from '../../../shared/i18n';
import type { DeviceDetail } from '../../devices';
import type { CommandState } from '../model/commandReconciliation';
import styles from '../styles/AdminPage.module.css';

type Props = {
  state: CommandState;
  latestCommand: DeviceDetail['latestCommand'];
  lastModeCommandId: DeviceDetail['lastModeCommandId'];
  pollFailed: boolean;
};

export function CommandFeedback({ state, latestCommand, lastModeCommandId, pollFailed }: Props) {
  const { t, errorMessage } = useLocale();
  const reconciled = latestCommand?.type === 'setMode' && latestCommand.status === 'expired' &&
    latestCommand.commandId === lastModeCommandId &&
    (state.status === 'idle' || state.status === 'superseded' ||
      (state.status === 'expired' && state.commandId === lastModeCommandId));
  const failure = state.status === 'failed'
    ? errorMessage(state.reasonCode, state.reason)
    : latestCommand && errorMessage(latestCommand.reasonCode, latestCommand.failureReason);
  return (
    <div className={styles.feedback} role="status" aria-atomic="true">
      {(state.status === 'idle' || state.status === 'superseded') && latestCommand && (
        <p>{t('commands.latest')} · {t(`commands.${latestCommand.type}`)} · {t(`commands.${latestCommand.status}`)}
          {failure && <span>{failure}</span>}
        </p>
      )}
      {state.status === 'submitting' && <p>{t('commands.sending')}</p>}
      {state.status === 'pending' && (
        <p>
          <strong>{t('commands.pending')}</strong>
          {pollFailed && <span>{t('commands.pollError')}</span>}
        </p>
      )}
      {state.status === 'applied' && <p className={styles.applied}><strong>{t('commands.applied')}</strong></p>}
      {state.status === 'expired' && <p className={styles.failed}><strong>{t('commands.expired')}</strong></p>}
      {reconciled && <p>{t('commands.reconciled')}</p>}
      {state.status === 'failed' && (
        <p className={styles.failed}>
          <strong>{t('commands.failed')}</strong>
          {failure && <span>{failure}</span>}
        </p>
      )}
      {state.status === 'submit-error' && (
        <p className={styles.failed}>{errorMessage(state.code, t('commands.submitError'))}</p>
      )}
      {state.status === 'superseded' && (
        <p>{t('commands.superseded')}</p>
      )}
      {state.status === 'unavailable' && <p className={styles.failed}>{t('commands.unavailable')}</p>}
    </div>
  );
}
