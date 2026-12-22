import { createDevice, createDetail } from '../../support/devices';
import { mockFetch } from '../../support/http';
import { createCommand } from '../../support/commands';
import { Socket, sockets } from '../../support/websocket';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useDeviceDetail } from '../../../src/features/admin/state/useDeviceDetail';
import { useDevices } from '../../../src/features/devices';

const device = createDevice({ version: 1 });
const detail = createDetail(device);
const fetchMock = mockFetch();
const advance = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('VITE_WEBSOCKET_URL', 'ws://localhost:8081/ws');
  vi.stubGlobal('WebSocket', Socket);
  fetchMock.mockImplementation(async () => Response.json([]));
});

afterEach(() => {
  cleanup();
  sockets.length = 0;
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

test('binary snapshots replace only the newer device and polling resumes on disconnect', async () => {
  fetchMock.mockImplementation(async () => Response.json([device, { ...device, id: 'sgr-02' }]));
  const { result, unmount } = renderHook(useDevices);
  await advance(0);
  expect(sockets[0].url.searchParams.get('deviceId')).toBe('*');
  sockets[0].onopen?.();
  await advance(10_000);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  sockets[0].change('sgr-01');
  await advance(500);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  const devices = () => result.current.state.status === 'ready' ? result.current.state.devices : [];
  const other = devices()[1];
  act(() => sockets[0].change('sgr-01', 'device.summary.updated', 4));
  expect(devices()[0]).toEqual({ ...device, mode: 'maintenance', version: 4 });
  expect(devices()[1]).toBe(other);
  const updated = devices();
  act(() => {
    sockets[0].change('sgr-01', 'device.summary.updated', 3);
    sockets[0].change('sgr-01', 'device.summary.updated', 4);
    sockets[0].onmessage?.({ data: JSON.stringify({
      type: 'device.summary.updated', deviceId: device.id, version: 7, data: { id: device.id, version: 7 },
    }) });
  });
  await advance(5_000);
  expect(devices()).toBe(updated);
  expect(fetchMock).toHaveBeenCalledTimes(2);

  sockets[0].close();
  await advance(2_000);
  expect(fetchMock).toHaveBeenCalledTimes(4);
  expect(devices()[0].version).toBe(4);
  sockets[1].onopen?.();
  await advance(15_000);
  expect(fetchMock).toHaveBeenCalledTimes(5);
  unmount();
  await advance(30_000);
  expect(sockets[1].close).toHaveBeenCalledOnce();
  expect(sockets).toHaveLength(2);
  expect(fetchMock).toHaveBeenCalledTimes(5);
});

test('detail skips unrelated frames and reads at the command deadline without telemetry', async () => {
  const deviceId = 'sgr-01';
  const expiresAt = new Date(Date.now() + 10_000).toISOString();
  fetchMock.mockImplementation(async () => Response.json({
    ...detail, latestCommand: createCommand({ type: 'replaceBag', mode: null, expiresAt }),
  }));
  renderHook(() => useDeviceDetail(deviceId));
  await advance(0);
  expect(sockets[0].url.searchParams.get('deviceId')).toBe(deviceId);
  sockets[0].onopen?.();
  sockets[0].onmessage?.({ data: 'invalid' });
  sockets[0].change('sgr-02');
  sockets[0].change(deviceId, 'device.summary.updated');
  await advance(9_000);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  fetchMock.mockResolvedValueOnce(Response.json(detail));
  await advance(10_000);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

test('an event during a read queues one refresh, including recovery from a failed GET', async () => {
  let resolve!: (response: Response) => void;
  const pending = new Promise<Response>(done => { resolve = done; });
  fetchMock.mockReturnValueOnce(pending).mockRejectedValueOnce(new Error('offline'));
  renderHook(() => useDeviceDetail('sgr-01'));
  sockets[0].onopen?.();
  sockets[0].change('sgr-01');
  expect(fetchMock).toHaveBeenCalledOnce();
  resolve(Response.json(detail));
  await advance(0);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  fetchMock.mockResolvedValueOnce(Response.json(detail));
  await advance(12_000);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

test('a late initial GET and resync cannot overwrite an earlier socket snapshot', async () => {
  fetchMock.mockImplementation(async () => Response.json([device]));
  const { result } = renderHook(useDevices);
  sockets[0].onopen?.();
  sockets[0].change(device.id, 'device.summary.updated', 5);
  await advance(0);
  expect(result.current.state).toEqual({
    status: 'ready', devices: [{ ...device, mode: 'maintenance', version: 5 }],
  });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});
