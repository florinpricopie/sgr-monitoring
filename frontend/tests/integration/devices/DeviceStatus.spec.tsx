import { createDevice, createReading } from '../../support/devices';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { DeviceStatus } from '../../../src/features/devices/components/DeviceStatus';

const device = createDevice();
const reading = createReading({ fillPercent: 95 });

afterEach(cleanup);

test('shows a pending status before the first reading', () => {
  render(<DeviceStatus device={device} />);

  expect(screen.getByText('Stare în așteptare')).toBeTruthy();
  expect(screen.queryByText('Disponibil')).toBeNull();
});

test('stops collecting when the bag exceeds 95 percent', () => {
  const { rerender } = render(<DeviceStatus device={{ ...device, latestReading: reading }} />);

  expect(screen.getByText('Disponibil')).toBeTruthy();

  rerender(<DeviceStatus device={{ ...device, latestReading: { ...reading, fillPercent: 95.01 } }} />);

  expect(screen.getByText('Colectare oprită')).toBeTruthy();
  expect(screen.getByText('Plin')).toBeTruthy();
  expect(screen.queryByText('Disponibil')).toBeNull();
});

test('shows all reasons when multiple conditions stop collection', () => {
  render(<DeviceStatus device={{
    ...device,
    mode: 'maintenance',
    modeName: 'Freeze',
    freezeReason: 'waitingForReturo',
    latestReading: { ...reading, fillPercent: 100, incidentLocked: true },
  }} />);

  expect(screen.getByText('Colectare oprită')).toBeTruthy();
  expect(screen.getByText('Plin')).toBeTruthy();
  expect(screen.getByText('Așteaptă RetuRO')).toBeTruthy();
  expect(screen.getByText('Suspiciune de manipulare')).toBeTruthy();
});
