import { useEffect, useRef, useState } from 'react';
import { GraphQLRequestError } from '../../../shared/api/graphql';
import { getDevice, saveOwnerLanguage, startDeviceUpdates } from '../../devices';
import type { DeviceDetail } from '../../devices';
import { useDeviceCommand } from './useDeviceCommand';

export function useDeviceDetail(deviceId: string) {
  const [device, setDevice] = useState<DeviceDetail | null>(null);
  const [errorCode, setErrorCode] = useState<string>();
  const [pollFailed, setPollFailed] = useState(false);
  const [languageSave, setLanguageSave] = useState<'idle' | 'saving' | 'error'>('idle');
  const saving = useRef<AbortController | null>(null);
  const updates = useRef<ReturnType<typeof startDeviceUpdates> | null>(null);

  const { state, send, pendingId, settle } = useDeviceCommand(
    deviceId, device?.latestCommand, () => updates.current?.refreshIfConnected(),
  );

  useEffect(() => {
    let previous: DeviceDetail | undefined;
    let deadline: number | undefined;
    const subscription = startDeviceUpdates(deviceId, async signal => {
      const trackedId = pendingId.current;
      const detail = await getDevice(deviceId, signal, previous);
      if (signal.aborted) return;
      previous = detail;
      setDevice(detail);
      setPollFailed(false);
      setErrorCode(undefined);

      // The worker may commit just after the deadline. Recheck while the command remains pending.
      window.clearTimeout(deadline);
      if (detail.latestCommand?.status === 'pending') {
        const remaining = Date.parse(detail.latestCommand.expiresAt) - Date.now();
        if (Number.isFinite(remaining)) {
          deadline = window.setTimeout(subscription.refreshIfConnected, Math.max(1000, remaining + 100));
        }
      }
      settle(trackedId, detail.latestCommand);
    }, error => {
      const code = error instanceof GraphQLRequestError ? error.code : undefined;
      if (code === 'DEVICE_NOT_FOUND') {
        previous = undefined;
        setDevice(null);
        window.clearTimeout(deadline);
      }
      setErrorCode(code);
      setPollFailed(true);
    });
    updates.current = subscription;
    return () => {
      saving.current?.abort();
      subscription.stop();
      window.clearTimeout(deadline);
    };
  }, [deviceId, pendingId, settle]);

  async function changeOwnerLanguage(language: 'ro' | 'en') {
    if (saving.current) return;
    const controller = new AbortController();
    saving.current = controller;
    setLanguageSave('saving');
    try {
      const ownerLanguage = await saveOwnerLanguage(deviceId, language, controller.signal);
      if (controller.signal.aborted) return;
      setDevice(current => current && { ...current, ownerLanguage });
      setLanguageSave('idle');
      void updates.current?.refresh();
    } catch {
      if (!controller.signal.aborted) setLanguageSave('error');
    } finally {
      saving.current = null;
    }
  }

  return {
    device, state, send, errorCode, loading: !device && !pollFailed, pollFailed,
    retry: () => updates.current?.refresh(), languageSave, changeOwnerLanguage,
  };
}
