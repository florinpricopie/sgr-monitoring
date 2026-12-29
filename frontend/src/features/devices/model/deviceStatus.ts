import type { DeviceCore } from '../types';

export function getDeviceStatus(device: DeviceCore) {
  const isFull = (device.latestReading?.fillPercent ?? 0) > 95;
  const isIncidentLocked = device.latestReading?.incidentLocked === true;
  const isAccepting = device.mode === 'active' && device.latestReading !== null && !isFull && !isIncidentLocked;

  return { isFull, isIncidentLocked, isAccepting };
}
