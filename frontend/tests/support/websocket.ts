import { vi } from 'vitest';
import { createDevice } from './devices';

export const sockets: Socket[] = [];

export class Socket {
  onopen?: () => void;
  onclose?: () => void;
  onmessage?: (event: { data: unknown }) => void;
  close = vi.fn(() => this.onclose?.());

  constructor(readonly url: URL) {
    sockets.push(this);
  }

  change(deviceId: string, type = 'device.detail.updated', version = 2) {
    const data = JSON.stringify({ type, deviceId, id: 'event', version,
      data: { ...createDevice(), id: deviceId, version, mode: 'maintenance', modeName: 'Freeze' } });

    const bytes = new Uint8Array(new TextEncoder().encode(data));
    this.onmessage?.({ data: bytes.buffer });
  }
}
