import { createDevice, createDetail, createReading } from '../../support/devices';
import { mockFetch } from '../../support/http';
import { createCommand } from '../../support/commands';
import { MemoryRouter } from 'react-router';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import type { Device, DeviceDetail } from '../../../src/features/devices';
import { DeviceDetailPage } from '../../../src/features/admin/pages/DeviceDetailPage';
import { AdminPage } from '../../../src/features/admin/pages/AdminPage';

const reading = createReading();
const device = createDevice({ id: 'sgr-03', locationName: 'Punctul de returnare Mărăști', latestReading: reading });

const storageKey = 'sgr.pending-command.sgr-03';
const commandsPath = '/api/devices/sgr-03/commands';
const command = createCommand();
const { commandId } = command;
const detailPath = '/api/devices/sgr-03';
const fetchMock = mockFetch();
const detail = createDetail(device);

async function renderDetail(data: DeviceDetail = detail) {
  fetchMock.mockResolvedValueOnce(Response.json(data));
  render(<MemoryRouter><DeviceDetailPage deviceId={data.id} /></MemoryRouter>);
  await act(async () => vi.advanceTimersByTimeAsync(0));
}

async function pollCommand() {
  await act(async () => vi.advanceTimersByTimeAsync(2_000));
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanup();
  window.sessionStorage.clear();
  vi.useRealTimers();
});

test('the list links to details without fetching related records', () => {
  render(<MemoryRouter><AdminPage state={{ status: 'ready', devices: [device] }} onRetry={vi.fn()} /></MemoryRouter>);
  expect(screen.getByRole('link').getAttribute('href')).toBe('/admin/devices/sgr-03');
  expect(fetchMock).not.toHaveBeenCalled();
});

test('offers bag replacement and unfreeze for a full device waiting for RetuRO', async () => {
  const frozenDevice: Device = {
    ...device,
    id: 'sgr-02',
    mode: 'maintenance',
    freezeReason: 'waitingForReturo',
    latestReading: { ...reading, fillPercent: 97 },
  };

  await renderDetail({ ...detail, ...frozenDevice });

  const row = within(screen.getByRole('article', { name: frozenDevice.locationName }));
  expect(row.getByRole<HTMLButtonElement>('button', { name: 'Sac schimbat' }).disabled).toBe(false);
  expect(row.getByRole<HTMLButtonElement>('button', { name: 'Reia colectarea' }).disabled).toBe(false);
  expect(row.queryByRole('button', { name: /^Suspendă colectarea/ })).toBeNull();
  expect(row.queryByRole('button', { name: 'Simulează deschiderea ușii' })).toBeNull();
});

test('one poll updates the command, device and inbox after a conflict and a network error', async () => {
  await renderDetail();
  const message = {
    deviceId: device.id, eventId: 'incident', recipient: 'owner@example.test',
    occurredAt: reading.measuredAt, subject: 'Incident', body: 'Ușă deschisă',
  };
  fetchMock
    .mockResolvedValueOnce(Response.json({ commandId }, { status: 409 }))
    .mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(Response.json({
      ...detail, mode: 'maintenance', latestCommand: { ...command, status: 'applied' }, notifications: [message],
    }));
  const row = within(screen.getByRole('article', { name: device.locationName }));
  const action = row.getByRole<HTMLButtonElement>('button', { name: 'Suspendă colectarea · Așteaptă RetuRO' });

  await act(async () => { fireEvent.click(action); });

  expect(fetchMock).toHaveBeenCalledWith(commandsPath, expect.objectContaining({
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ type: 'setMode', mode: 'maintenance', freezeReason: 'waitingForReturo' }),
  }));
  expect(row.getByRole('status').textContent).toContain('În așteptare');
  expect(action.disabled).toBe(true);
  expect(window.sessionStorage.getItem(storageKey)).toBe(commandId);

  await pollCommand();

  expect(row.getByRole('status').textContent).toContain('Reîncercăm automat.');
  expect(action.disabled).toBe(true);

  await pollCommand();

  expect(screen.getByText(message.subject)).toBeTruthy();
  expect(row.getByRole('status').textContent).toBe('Aplicată');
  expect(row.getByRole<HTMLButtonElement>('button', { name: 'Reia colectarea' }).disabled).toBe(false);
  expect(window.sessionStorage.getItem(storageKey)).toBeNull();
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([detailPath, commandsPath, detailPath, detailPath]);
});

test.each([
  {
    latestCommand: { ...command, commandId: '07ea0ce8-05ef-4fdb-b871-9b7143341101', type: 'replaceBag', status: 'applied' },
    feedback: 'Există o comandă mai nouă. Rezultatul comenzii urmărite nu mai este afișat.',
  },
  {
    latestCommand: { ...command, status: 'failed', reasonCode: 'FILL_THRESHOLD_NOT_REACHED', failureReason: null },
    feedback: 'Aparatul nu a ajuns la pragul de umplere.',
  },
  {
    latestCommand: { ...command, status: 'failed', reasonCode: 'NEW_CODE', failureReason: 'Custom failure' },
    feedback: 'Custom failure',
  },
  { latestCommand: null, feedback: 'Comanda nu mai este disponibilă.' },
  { latestCommand: { ...command, status: 'failed', failureReason: 'Aparatul nu răspunde.' }, feedback: 'Aparatul nu răspunde.' },
  { latestCommand: { ...command, status: 'expired' }, feedback: 'Expirată' },
])('restores a command and shows $feedback', async ({ latestCommand, feedback }) => {
  window.sessionStorage.setItem(storageKey, commandId);
  fetchMock.mockResolvedValueOnce(Response.json({ ...detail, latestCommand: { ...command, status: 'pending' } }));
  render(<MemoryRouter><DeviceDetailPage deviceId={device.id} /></MemoryRouter>);
  await act(async () => vi.advanceTimersByTimeAsync(0));
  fetchMock.mockResolvedValueOnce(Response.json({ ...detail, latestCommand }))
    .mockResolvedValueOnce(Response.json(detail));
  const action = screen.getByRole<HTMLButtonElement>('button', { name: 'Simulează deschiderea ușii' });
  expect(action.disabled).toBe(true);
  await pollCommand();
  expect(screen.getByText(feedback)).toBeTruthy();
  expect(action.disabled).toBe(false);
  expect(window.sessionStorage.getItem(storageKey)).toBeNull();
  await pollCommand();
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([detailPath, detailPath, detailPath]);
});

test('one detail request supplies the event history and inbox without loading the list', async () => {
  await renderDetail({
    ...detail,
    events: [{ eventId: 'incident', typeId: 3, occurredAt: reading.measuredAt }],
    notifications: [{ deviceId: device.id, eventId: 'incident', recipient: 'owner@example.test',
      subject: 'Incident', body: 'Ușă deschisă', occurredAt: reading.measuredAt }],
  });
  expect(screen.getByText(/Suspiciune de manipulare/)).toBeTruthy();
  expect(screen.getByText('Incident')).toBeTruthy();
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([detailPath]);
});

test('a command submitted elsewhere blocks duplicate actions without a status request', async () => {
  await renderDetail({ ...detail, latestCommand: {
    commandId, status: 'pending', type: 'replaceBag', mode: null, freezeReason: null,
    expiresAt: '2026-01-15T10:00:10Z', failureReason: null,
  } });
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Suspendă colectarea' }).disabled).toBe(true);
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([detailPath]);
});

test('a locked machine offers incident resolution and blocks another action while submitting', async () => {
  await renderDetail({ ...detail, latestReading: { ...reading, incidentLocked: true } });
  expect(screen.queryByRole('button', { name: 'Simulează deschiderea ușii' })).toBeNull();
  fetchMock.mockResolvedValueOnce(Response.json({ commandId }));
  const resolve = screen.getByRole<HTMLButtonElement>('button', { name: 'Confirmă verificarea' });
  await act(async () => { fireEvent.click(resolve); });
  expect(fetchMock).toHaveBeenLastCalledWith(commandsPath, expect.objectContaining({
    method: 'POST', body: JSON.stringify({ type: 'resolveIncident' }),
  }));
  expect(resolve.disabled).toBe(true);
  expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Suspendă colectarea' }).disabled).toBe(true);
});

test('empty history stays visible after a failed submission and the operator can retry', async () => {
  await renderDetail();
  fetchMock.mockRejectedValueOnce(new Error('offline'));
  const freeze = screen.getByRole<HTMLButtonElement>('button', { name: 'Suspendă colectarea' });
  await act(async () => { fireEvent.click(freeze); });
  expect(screen.getByText('Nu sunt evenimente înregistrate.')).toBeTruthy();
  expect(within(screen.getByRole('article')).getByRole('status').textContent)
    .toContain('Trimiterea comenzii nu a putut fi confirmată');
  expect(freeze.disabled).toBe(false);
});

test('only explains an expired mode change when telemetry identifies that exact command', async () => {
  const expired = { ...detail, mode: 'maintenance' as const, latestCommand: createCommand({ status: 'expired' }) };
  await renderDetail({ ...expired, lastModeCommandId: 'aa21d2f3-5345-4ebe-9041-e710b1f1b056' });
  const status = within(screen.getByRole('article')).getByRole('status');
  expect(status.textContent).toContain('Expirată');
  expect(status.textContent).not.toContain('telemetrie');
  fetchMock.mockResolvedValueOnce(Response.json({ ...expired, modeVersion: 3, lastModeCommandId: commandId }));
  await pollCommand();
  expect(status.textContent).toContain('telemetrie');
  expect(status.textContent).toContain('Expirată');
});
