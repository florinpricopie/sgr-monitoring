import type { Device } from '../types';

export function getDeviceStatus(device: Device) {
  const isFull = (device.latestReading?.fillPercent ?? 0) > 95;
  const isIncidentLocked = device.latestReading?.incidentLocked === true;
  const isAccepting = device.mode === 'active' && device.latestReading !== null && !isFull && !isIncidentLocked;

  return { isFull, isIncidentLocked, isAccepting };
}
