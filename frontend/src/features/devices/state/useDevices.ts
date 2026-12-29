import { newestDevice, replaceDevice } from '../model/reconciliation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { listDevices } from '../api/devices';
import { startDeviceUpdates } from '../api/deviceUpdates';
import type { Device, DevicesState } from '../types';

export function useDevices() {
  const [state, setState] = useState<DevicesState>({ status: 'loading' });
  const updates = useRef<ReturnType<typeof startDeviceUpdates> | null>(null);

  useEffect(() => {
    // Frames can arrive before the first query finishes or during a reconnect read.
    const latest = new Map<string, Device>();
    const subscription = startDeviceUpdates('*', async signal => {
      const devices = await listDevices(signal);
      if (signal.aborted) return;
      const merged = devices.map(device => {
        const newest = newestDevice(latest.get(device.id), device, 'http');
        latest.set(device.id, newest);
        return newest;
      });
      setState({ status: 'ready', devices: merged });
    }, () => {
      setState(current => current.status === 'loading' ? { status: 'error' } : current);
    }, device => {
      const previous = latest.get(device.id);
      if (newestDevice(previous, device, 'socket') === previous) return;
      latest.set(device.id, device);
      setState(current => {
        if (current.status !== 'ready') return current;
        const devices = replaceDevice(current.devices, device);
        return devices === current.devices ? current : { status: 'ready', devices };
      });
    });
    updates.current = subscription;
    return subscription.stop;
  }, []);

  const retry = useCallback(() => { void updates.current?.refresh(); }, []);
  return { state, retry };
}
