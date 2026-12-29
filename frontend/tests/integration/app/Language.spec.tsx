import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, expect, test, vi } from 'vitest';
import { App } from '../../../src/app/App';
import { changeLanguage, savedLanguage } from '../../../src/shared/i18n';
import { createCommand } from '../../support/commands';
import { createDetail, createReading } from '../../support/devices';
import { deviceResponse, mockFetch } from '../../support/http';

const fetchMock = mockFetch();

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  changeLanguage('ro');
  localStorage.clear();
});

test('switches the current device in place, including numbers, actions and document metadata', async () => {
  fetchMock.mockResolvedValueOnce(deviceResponse(createDetail({
    latestReading: createReading({ fillPercent: 42.5 }),
  })));
  render(<MemoryRouter initialEntries={['/admin/devices/sgr-01']}><App /></MemoryRouter>);
  const article = await screen.findByRole('article');
  expect(screen.getByRole('button', { name: 'RO', pressed: true })).toBeTruthy();
  expect(article.textContent).toContain('42,5');

  fireEvent.click(screen.getByRole('button', { name: 'EN' }));
  expect(screen.getByRole('article')).toBe(article);
  expect(article.textContent).toContain('Fill level 42.5%');
  expect(screen.getByRole('button', { name: 'Freeze' })).toBeTruthy();
  expect(document.documentElement.lang).toBe('en');
  expect(document.title).toBe('Device management | SGR Monitoring');
  expect(savedLanguage()).toBe('en');
  expect(fetchMock).toHaveBeenCalledTimes(1);

  fireEvent.click(screen.getByRole('button', { name: 'RO' }));
  expect(document.documentElement.lang).toBe('ro');
  expect(screen.getByText('Disponibil')).toBeTruthy();
  expect(savedLanguage()).toBe('ro');
});

test('defaults to Romanian for unknown preferences and allows switching with storage disabled', () => {
  localStorage.setItem('sgr.language', 'fr');
  expect(savedLanguage()).toBe('ro');
  vi.stubGlobal('localStorage', undefined);
  expect(savedLanguage()).toBe('ro');
  render(<MemoryRouter initialEntries={['/missing']}><App /></MemoryRouter>);
  fireEvent.click(screen.getByRole('button', { name: 'EN' }));
  expect(screen.getByText('Page not found.')).toBeTruthy();
});

test('translates a failed command and a rejected submission without resending the request', async () => {
  fetchMock.mockResolvedValueOnce(deviceResponse(createDetail({
    latestReading: createReading(),
    latestCommand: createCommand({ status: 'failed', type: 'resolveIncident', reasonCode: 'NO_OPEN_INCIDENT',
      failureReason: 'Legacy message' }),
  })));
  render(<MemoryRouter initialEntries={['/admin/devices/sgr-01']}><App /></MemoryRouter>);
  expect(await screen.findByText('Aparatul nu are un incident deschis.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'EN' }));
  expect(screen.getByText('The device has no open incident.')).toBeTruthy();
  fetchMock.mockResolvedValueOnce(Response.json({ code: 'INVALID_COMMAND' }, { status: 400 }));
  fireEvent.click(screen.getByRole('button', { name: 'Freeze' }));
  expect(await screen.findByText('Invalid command.')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'RO' }));
  expect(screen.getByText('Comandă invalidă.')).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

test('translates the GraphQL DEVICE_NOT_FOUND error on a missing device page', async () => {
  fetchMock.mockResolvedValueOnce(Response.json({ data: { device: null }, errors: [{ extensions: { code: 'DEVICE_NOT_FOUND' } }] }));
  render(<MemoryRouter initialEntries={['/admin/devices/missing']}><App /></MemoryRouter>);
  expect(await screen.findByText('Aparatul nu a fost găsit.')).toBeTruthy();
});

test('saves the owner preference separately from the UI and keeps the original email', async () => {
  const detail = createDetail({
    ownerLanguage: 'ro',
    notifications: [{
      eventId: 'incident', deviceId: 'sgr-01', recipient: 'owner@example.test',
      occurredAt: '2026-01-15T10:00:00Z', language: 'ro', subject: 'Incident la aparat', body: 'Verificați aparatul.',
      translation: { language: 'en', subject: 'Device incident', body: 'Inspect the device.' },
    }],
  });
  fetchMock.mockResolvedValueOnce(deviceResponse(detail))
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(Response.json({ ownerLanguage: 'en' }))
    .mockResolvedValueOnce(deviceResponse({ ...detail, ownerLanguage: 'en' }));
  render(<MemoryRouter initialEntries={['/admin/devices/sgr-01']}><App /></MemoryRouter>);
  const select = await screen.findByRole<HTMLSelectElement>('combobox');
  fireEvent.change(select, { target: { value: 'en' } });
  expect(await screen.findByText(/Nu am putut salva limba/)).toBeTruthy();
  expect(select.value).toBe('ro');
  fireEvent.change(select, { target: { value: 'en' } });
  await vi.waitFor(() => expect(select.value).toBe('en'));
  expect(fetchMock).toHaveBeenCalledWith('/api/devices/sgr-01/owner-language', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ language: 'en' }),
  }));
  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByText('Incident la aparat')).toBeTruthy();
  expect(screen.queryByText('Device incident')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'EN' }));
  expect(screen.getByText('Device incident')).toBeTruthy();
  expect(screen.getByText('Inspect the device.')).toBeTruthy();
  expect(screen.getByText('View original (RO)')).toBeTruthy();
  expect(screen.getByText('Verificați aparatul.')).toBeTruthy();
  expect(fetchMock).toHaveBeenCalledTimes(4);
});
