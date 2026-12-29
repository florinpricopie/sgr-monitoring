import { createDevice, createDetail } from '../../support/devices';
import { deviceResponse, mockFetch, catalogResponse } from '../../support/http';
import { createCommand } from '../../support/commands';
import { Socket, sockets } from '../../support/websocket';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useDeviceDetail } from '../../../src/features/admin/state/useDeviceDetail';
import { useDevices } from '../../../src/features/devices';

const device = createDevice({ version: 1 });
const detail = createDetail();
const fetchMock = mockFetch();
const advance = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv('VITE_WEBSOCKET_URL', 'ws://localhost:8081/ws');
  vi.stubGlobal('WebSocket', Socket);
  fetchMock.mockImplementation(async () => catalogResponse([]));
});

afterEach(() => {
  cleanup();
  sockets.length = 0;
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

test('binary snapshots replace only the newer device and polling resumes on disconnect', async () => {
  fetchMock.mockImplementation(async () => catalogResponse([device, { ...device, id: 'sgr-02' }]));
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
  fetchMock.mockImplementation(async () => deviceResponse({
    ...detail, latestCommand: createCommand({ type: 'replaceBag', expiresAt }),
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
  fetchMock.mockResolvedValueOnce(deviceResponse(detail));
  await advance(10_000);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

test('an event during a read queues one refresh, including recovery from a failed query', async () => {
  let resolve!: (response: Response) => void;
  const pending = new Promise<Response>(done => { resolve = done; });
  fetchMock.mockReturnValueOnce(pending).mockRejectedValueOnce(new Error('offline'));
  renderHook(() => useDeviceDetail('sgr-01'));
  sockets[0].onopen?.();
  sockets[0].change('sgr-01');
  expect(fetchMock).toHaveBeenCalledOnce();
  resolve(deviceResponse(detail));
  await advance(0);
  expect(fetchMock).toHaveBeenCalledTimes(2);
  fetchMock.mockResolvedValueOnce(deviceResponse(detail));
  await advance(12_000);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

test('a late initial query and resync cannot overwrite an earlier socket snapshot', async () => {
  fetchMock.mockImplementation(async () => catalogResponse([device]));
  const { result } = renderHook(useDevices);
  sockets[0].onopen?.();
  sockets[0].change(device.id, 'device.summary.updated', 5);
  await advance(0);
  expect(result.current.state).toEqual({
    status: 'ready', devices: [{ ...device, mode: 'maintenance', version: 5 }],
  });
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

function operations() {
  return fetchMock.mock.calls.map(([, options]) => JSON.parse(String(options?.body)).operationName);
}

test('reconnect detects missed history without a summary version change', async () => {
  const event = { eventId: 'late', typeId: 3, occurredAt: '2026-01-01T10:00:00Z' };
  const changed = { ...detail, historyRevision: 'next' };
  fetchMock.mockResolvedValueOnce(deviceResponse(detail))
    .mockResolvedValueOnce(deviceResponse(detail))
    .mockResolvedValueOnce(deviceResponse(detail))
    .mockResolvedValueOnce(deviceResponse(changed))
    .mockResolvedValueOnce(deviceResponse({ id: detail.id, historyRevision: 'next', events: [event], notifications: [] }))
    .mockResolvedValueOnce(deviceResponse(changed));
  const { result } = renderHook(() => useDeviceDetail(detail.id));
  await advance(0);
  sockets[0].onopen?.();
  await advance(0);
  sockets[0].close();
  await advance(1_000);
  sockets[1].onopen?.();
  await advance(0);
  sockets[1].change(detail.id);
  await advance(0);
  expect(operations()).toEqual(['DeviceDetail', 'DeviceStatus', 'DeviceStatus', 'DeviceStatus', 'DeviceHistory', 'DeviceStatus']);
  expect(result.current.device?.events).toEqual([event]);
});

test('partial history leaves the previous snapshot intact and retries even while connected', async () => {
  const changed = { ...detail, historyRevision: 'next', locationName: 'New' };
  fetchMock.mockResolvedValueOnce(deviceResponse(detail))
    .mockResolvedValueOnce(deviceResponse(changed))
    .mockResolvedValueOnce(Response.json({ data: { device: changed }, errors: [{ message: 'Partial' }] }))
    .mockResolvedValueOnce(deviceResponse(changed))
    .mockResolvedValueOnce(deviceResponse(changed));
  const { result } = renderHook(() => useDeviceDetail(detail.id));
  await advance(0);
  sockets[0].onopen?.();
  await advance(0);
  expect(result.current.pollFailed).toBe(true);
  expect(result.current.device).toEqual(detail);
  await advance(2_000);
  expect(result.current.pollFailed).toBe(false);
  expect(result.current.device).toEqual(changed);
  expect(operations()).toEqual(['DeviceDetail', 'DeviceStatus', 'DeviceHistory', 'DeviceStatus', 'DeviceHistory']);
});

test('a change between status and history triggers a single consistent detail read', async () => {
  const latest = { ...detail, locationName: 'Latest', historyRevision: 'third' };
  fetchMock.mockResolvedValueOnce(deviceResponse(detail))
    .mockResolvedValueOnce(deviceResponse({ ...detail, historyRevision: 'second' }))
    .mockResolvedValueOnce(deviceResponse(latest))
    .mockResolvedValueOnce(deviceResponse(latest));
  const { result } = renderHook(() => useDeviceDetail(detail.id));
  await advance(0);
  sockets[0].onopen?.();
  await advance(0);
  expect(result.current.device).toEqual(latest);
  expect(operations()).toEqual(['DeviceDetail', 'DeviceStatus', 'DeviceHistory', 'DeviceDetail']);
});

test('HTTP errors preserve detail and only GraphQL DEVICE_NOT_FOUND resets the snapshot', async () => {
  const code = 'DEVICE_NOT_FOUND';
  fetchMock.mockResolvedValueOnce(deviceResponse(detail))
    .mockResolvedValueOnce(new Response('Proxy route missing', { status: 404 }))
    .mockResolvedValueOnce(Response.json({ code }, { status: 404 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ data: { device: null }, errors: [{ extensions: { code } }] }))
    .mockResolvedValueOnce(deviceResponse(detail));
  const { result } = renderHook(() => useDeviceDetail(detail.id));
  await advance(0);
  expect(result.current.device).toEqual(detail);

  for (let i = 0; i < 3; i++) {
    await advance(2_000);
    expect(result.current.pollFailed).toBe(true);
    expect(result.current.device).toEqual(detail);
    expect(result.current.errorCode).toBeUndefined();
  }

  await advance(2_000);
  expect(result.current.device).toBeNull();
  expect(result.current.errorCode).toBe(code);
  await advance(2_000);
  expect(result.current.pollFailed).toBe(false);
  expect(result.current.errorCode).toBeUndefined();
  expect(result.current.device).toEqual(detail);
  expect(operations()).toEqual(['DeviceDetail', 'DeviceStatus', 'DeviceStatus', 'DeviceStatus', 'DeviceStatus', 'DeviceDetail']);
});

test('a summary received between pages wins over the older HTTP row', async () => {
  let finish!: (response: Response) => void;
  fetchMock.mockResolvedValueOnce(catalogResponse([device], 'first', true))
    .mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const { result } = renderHook(useDevices);
  await advance(0);
  sockets[0].change(device.id, 'device.summary.updated', 7);
  const other = createDevice({ id: 'sgr-02' });
  finish(catalogResponse([other]));
  await advance(0);
  expect(result.current.state).toEqual({
    status: 'ready', devices: [{ ...device, mode: 'maintenance', version: 7 }, other],
  });
});
