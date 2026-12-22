import { useCallback, useEffect, useRef, useState } from 'react';
import { HttpError } from '../../../shared/api/getJson';
import type { DeviceDetail } from '../../devices';
import type { CommandRequest } from '../model/commandRequest';
import { submitCommand } from '../api/commandsApi';
import { reconcileCommand, type CommandState } from '../model/commandReconciliation';
import { restoreCommand, storeCommand } from './pendingCommandStorage';

export function useDeviceCommand(deviceId: string, latest: DeviceDetail['latestCommand'] | undefined, refresh: () => void) {
  const [state, setState] = useState<CommandState>(() => restoreCommand(deviceId));
  const pendingId = useRef(state.status === 'pending' ? state.commandId : null);
  const submission = useRef<AbortController | null>(null);

  useEffect(() => () => submission.current?.abort(), []);

  const settle = useCallback((trackedId: string | null, command: DeviceDetail['latestCommand']) => {
    // A read started before submission cannot settle the new command.
    if (!trackedId || trackedId !== pendingId.current) return;
    const outcome = reconcileCommand(trackedId, command);
    if (outcome.status === 'pending') return;
    setState(outcome);
    pendingId.current = null;
    storeCommand(deviceId, null);
  }, [deviceId]);

  async function send(request: CommandRequest) {
    if (submission.current || pendingId.current) return;

    const controller = new AbortController();
    const { signal } = controller;
    submission.current = controller;
    setState({ status: 'submitting' });

    try {
      const commandId = await submitCommand(deviceId, request, signal);
      if (signal.aborted) return;

      pendingId.current = commandId;
      storeCommand(deviceId, commandId);
      setState({ status: 'pending', commandId });
      refresh();
    } catch (error) {
      if (!signal.aborted) {
        setState({ status: 'submit-error', code: error instanceof HttpError ? error.code : undefined });
      }
    } finally {
      submission.current = null;
    }
  }

  let feedback = state;
  if (state.status !== 'submitting' && state.status !== 'pending') {
    if (latest?.status === 'pending') feedback = { status: 'pending', commandId: latest.commandId };
    else if ('commandId' in state && state.commandId !== latest?.commandId) feedback = { status: 'idle' };
  }

  return { state: feedback, send, pendingId, settle };
}
