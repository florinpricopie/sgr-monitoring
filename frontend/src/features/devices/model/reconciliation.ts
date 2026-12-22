import type { Device } from '../types';

export function newestDevice(previous: Device | undefined, incoming: Device, source: 'http' | 'socket') {
  if (!previous) return incoming;
  if (previous.version === incoming.version) return source === 'http' ? incoming : previous;
  return previous.version > incoming.version ? previous : incoming;
}

export function replaceDevice(current: Device[], device: Device) {
  const index = current.findIndex(item => item.id === device.id);
  if (index < 0) return current;
  const devices = current.slice();
  devices[index] = device;
  return devices;
}
