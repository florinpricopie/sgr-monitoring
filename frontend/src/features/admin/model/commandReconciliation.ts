import type { DeviceDetail } from '../../devices';

export type CommandState =
  | { status: 'idle' | 'submitting' | 'unavailable' | 'superseded' }
  | { status: 'applied' | 'expired'; commandId: string }
  | { status: 'pending'; commandId: string }
  | { status: 'submit-error'; code?: string }
  | { status: 'failed'; commandId: string; reasonCode?: string | null; reason: string | null };

export function reconcileCommand(commandId: string, latest: DeviceDetail['latestCommand']): CommandState {
  if (!latest) return { status: 'unavailable' };
  if (latest.commandId !== commandId) return { status: 'superseded' };
  if (latest.status === 'failed') {
    return { status: 'failed', commandId, reasonCode: latest.reasonCode, reason: latest.failureReason };
  }
  return { status: latest.status, commandId };
}
