import { summaryFrameSchema } from '../model/deviceSchema';
import type { Device } from '../types';

const fallbackMs = 2_000;

function parseFrame(data: unknown) {
  try {
    const text = data instanceof ArrayBuffer ? new TextDecoder().decode(data) : data;
    if (typeof text === 'string') return JSON.parse(text);
  } catch {
    // Ignore malformed frames.
  }
}

// Keep at most one HTTP read and one queued refresh.
export function startDeviceUpdates(
  deviceId: string,
  read: (signal: AbortSignal) => Promise<void>,
  onError: (error: unknown) => void,
  onSummary?: (device: Device) => void,
) {
  const endpoint = import.meta.env.VITE_WEBSOCKET_URL;
  const controller = new AbortController();
  const { signal } = controller;
  let socket: WebSocket | undefined;
  let connected = false;
  let busy = false;
  let queued = false;
  let pollTimer: number | undefined;
  let reconnectTimer: number | undefined;
  let retryMs = 1_000;

  async function refresh() {
    if (signal.aborted) return;
    if (busy) {
      queued = true;
      return;
    }
    busy = true;
    window.clearTimeout(pollTimer);
    let failed = false;
    try {
      await read(signal);
    } catch (error) {
      failed = true;
      if (!signal.aborted) onError(error);
    } finally {
      busy = false;
      if (!signal.aborted) {
        if (queued) {
          queued = false;
          void refresh();
        } else if (!connected || failed) {
          pollTimer = window.setTimeout(refresh, fallbackMs);
        }
      }
    }
  }

  function reconnect() {
    if (signal.aborted) return;
    if (connected) {
      connected = false;
      void refresh();
    }
    reconnectTimer = window.setTimeout(connect, retryMs);
    retryMs = Math.min(30_000, retryMs * 2);
  }

  function connect() {
    if (!endpoint || !window.WebSocket || signal.aborted) return;
    try {
      const url = new URL(endpoint);
      url.searchParams.set('deviceId', deviceId);
      const ws = new WebSocket(url);
      socket = ws;
      ws.binaryType = 'arraybuffer';
      ws.onopen = () => {
        if (signal.aborted) return;
        connected = true;
        retryMs = 1_000;
        void refresh(); // Catch changes between the last read and subscription.
      };
      ws.onmessage = ({ data }) => {
        if (signal.aborted) return;
        const event = parseFrame(data);
        if (deviceId === '*') {
          if (event?.type !== 'device.summary.updated') return;
          const summary = summaryFrameSchema.safeParse(event.data);
          if (summary.success && event.deviceId === summary.data.id && event.version === summary.data.version) {
            onSummary?.(summary.data);
          }
        } else if (event?.type === 'device.detail.updated' && event.deviceId === deviceId) {
          void refresh();
        }
      };
      ws.onerror = () => ws.close();
      ws.onclose = reconnect;
    } catch {
      reconnect();
    }
  }

  void refresh();
  connect();
  return {
    refresh,
    refreshIfConnected: () => { if (connected) void refresh(); },
    stop() {
      controller.abort();
      window.clearTimeout(pollTimer);
      window.clearTimeout(reconnectTimer);
      socket?.close();
    },
  };
}
