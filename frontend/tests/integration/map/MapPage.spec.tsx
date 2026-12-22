import { createDevice, createReading } from '../../support/devices';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { MapPage } from '../../../src/features/map/pages/MapPage';

const reading = createReading({ fillPercent: 62, measuredAt: '2026-01-15T10:00:00.125Z' });
const device = createDevice({ latestReading: reading });

const onRetry = () => {};

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-15T10:00:04.500Z'));
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test('marks the reading as stale at exactly 20 seconds in the list and the open popup', () => {
  const { rerender } = render(<MapPage state={{ status: 'ready', devices: [device] }} onRetry={onRetry} />);

  const list = within(screen.getByRole('region', { name: 'Aparate' }));
  const map = within(screen.getByRole('region', { name: 'Harta punctelor de returnare' }));
  fireEvent.click(list.getByRole('button', { name: /Punctul de returnare Mănăștur/ }));
  expect(map.getByText('12:00:00').getAttribute('datetime')).toBe(reading.measuredAt);

  act(() => vi.advanceTimersByTime(15_624));
  expect(screen.queryByText('Date vechi')).toBeNull();

  act(() => vi.advanceTimersByTime(1));
  for (const summary of [list, map]) {
    expect(summary.getByText('Date vechi')).toBeTruthy();
    expect(summary.getByText(/^62\s*%$/)).toBeTruthy();
    expect(summary.getByText('12:00:00').getAttribute('datetime')).toBe(reading.measuredAt);
  }

  const freshReading = { ...reading, readingId: 'reading-2', fillPercent: 73, measuredAt: '2026-01-15T10:00:20.125Z' };
  rerender(<MapPage
    state={{ status: 'ready', devices: [{ ...device, latestReading: freshReading }] }}
    onRetry={onRetry}
  />);

  expect(screen.queryByText('Date vechi')).toBeNull();
  expect(map.getByText(/^73\s*%$/)).toBeTruthy();
  expect(map.getByText('12:00:20').getAttribute('datetime')).toBe(freshReading.measuredAt);
});

test('marks an already stale reading and leaves a device without measurements unmarked', () => {
  const staleDevice = { ...device, latestReading: { ...reading, measuredAt: '2026-01-15T09:59:30Z' } };
  const otherDevice = { ...device, id: 'sgr-02', locationName: 'Gheorgheni', latestReading: null };
  render(<MapPage state={{ status: 'ready', devices: [staleDevice, otherDevice] }} onRetry={onRetry} />);

  const list = within(screen.getByRole('region', { name: 'Aparate' }));
  const staleRow = within(list.getByRole('button', { name: /Punctul de returnare Mănăștur/ }));
  const emptyRow = within(list.getByRole('button', { name: /Gheorgheni/ }));
  expect(staleRow.getByText('Date vechi')).toBeTruthy();
  expect(emptyRow.getByText('Încă nu există măsurători.')).toBeTruthy();
  expect(emptyRow.queryByText('Date vechi')).toBeNull();
});
