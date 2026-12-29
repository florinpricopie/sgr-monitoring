import { createDevice } from '../../support/devices';
import { mockFetch, catalogResponse } from '../../support/http';
import { act, cleanup, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useDevices } from '../../../src/features/devices/state/useDevices';

const device = createDevice();
const fetchMock = mockFetch();

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test('exposes an initial load error, then recovers when the user retries', async () => {
  fetchMock
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(catalogResponse([device]));

  const { result } = renderHook(useDevices);
  expect(result.current.state).toEqual({ status: 'loading' });

  await act(async () => vi.advanceTimersByTimeAsync(0));
  expect(result.current.state).toEqual({ status: 'error' });

  await act(async () => { result.current.retry(); });
  expect(result.current.state).toEqual({ status: 'ready', devices: [device] });
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(fetchMock).toHaveBeenLastCalledWith('/api/graphql', expect.objectContaining({ cache: 'no-store' }));
});

test('keeps the previous data through a polling failure and stops polling after unmount', async () => {
  const frozenDevice = { ...device, mode: 'maintenance' };
  fetchMock
    .mockResolvedValueOnce(catalogResponse([device]))
    .mockRejectedValueOnce(new TypeError('Network unavailable'))
    .mockResolvedValueOnce(catalogResponse([frozenDevice]));

  const { result, unmount } = renderHook(useDevices);
  await act(async () => vi.advanceTimersByTimeAsync(0));
  expect(result.current.state).toEqual({ status: 'ready', devices: [device] });

  await act(async () => vi.advanceTimersByTimeAsync(2_000));
  expect(result.current.state).toEqual({ status: 'ready', devices: [device] });

  await act(async () => vi.advanceTimersByTimeAsync(2_000));
  expect(result.current.state).toEqual({ status: 'ready', devices: [frozenDevice] });

  unmount();
  await vi.advanceTimersByTimeAsync(4_000);

  expect(fetchMock.mock.lastCall?.[1]?.signal?.aborted).toBe(true);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

test('invalid HTTP snapshots cannot overwrite the last valid catalog', async () => {
  fetchMock.mockResolvedValueOnce(catalogResponse([device]))
    .mockResolvedValueOnce(catalogResponse([{ ...device, version: 5, mode: 'unknown' }]));
  const { result } = renderHook(useDevices);
  await act(async () => vi.advanceTimersByTimeAsync(2_000));
  expect(fetchMock).toHaveBeenCalledTimes(2);
  expect(result.current.state).toEqual({ status: 'ready', devices: [device] });
});

test('rejects partial GraphQL data without replacing the last good catalog', async () => {
  fetchMock.mockResolvedValueOnce(catalogResponse([device]))
    .mockResolvedValueOnce(Response.json({
      data: { devicesConnection: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } } }, errors: [{ message: 'Catalog unavailable' }],
    }));
  const { result } = renderHook(useDevices);
  await act(async () => vi.advanceTimersByTimeAsync(2_000));
  const [path, options] = fetchMock.mock.calls[1];
  expect(path).toBe('/api/graphql');
  expect(options).toMatchObject({ method: 'POST', headers: { 'Content-Type': 'application/json' } });
  expect(JSON.parse(String(options?.body))).toEqual({
    operationName: 'DeviceCatalog', variables: {}, query: expect.stringContaining('query DeviceCatalog'),
  });
  expect(result.current.state).toEqual({ status: 'ready', devices: [device] });
});

test('publishes the whole catalog only after the final cursor page', async () => {
  const other = createDevice({ id: 'sgr-02' });
  let finish!: (response: Response) => void;
  fetchMock.mockResolvedValueOnce(catalogResponse([device], 'opaque', true))
    .mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  const { result } = renderHook(useDevices);
  await act(async () => vi.advanceTimersByTimeAsync(0));
  expect(result.current.state.status).toBe('loading');
  expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body)).variables).toEqual({ after: 'opaque' });
  await act(async () => finish(catalogResponse([other])));
  expect(result.current.state).toEqual({ status: 'ready', devices: [device, other] });
});

test.each([null, 'repeat'])('keeps the previous catalog on a broken cursor (%s)', async cursor => {
  fetchMock.mockResolvedValueOnce(catalogResponse([device]))
    .mockResolvedValueOnce(catalogResponse([createDevice({ version: 5 })], 'repeat', true))
    .mockResolvedValueOnce(catalogResponse([createDevice({ id: 'sgr-02' })], cursor, true));
  const { result } = renderHook(useDevices);
  await act(async () => vi.advanceTimersByTimeAsync(2_000));
  expect(fetchMock).toHaveBeenCalledTimes(3);
  expect(result.current.state).toEqual({ status: 'ready', devices: [device] });
});
