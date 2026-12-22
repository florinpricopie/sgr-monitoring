import { createDevice, createDetail } from '../../support/devices';
import { mockFetch } from '../../support/http';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { MemoryRouter, useLocation } from 'react-router';
import { App } from '../../../src/app/App';

function Location() {
  return <output data-testid="path">{useLocation().pathname}</output>;
}

const fetchMock = mockFetch();
afterEach(cleanup);

test.each(['/admin?device=sgr-01', '/admin/devices/sgr-01'])('opens %s without fetching the catalog', async url => {
  const device = createDevice({ locationName: 'Centru' });
  fetchMock.mockResolvedValueOnce(Response.json(createDetail(device))).mockResolvedValueOnce(Response.json([device]));
  render(<MemoryRouter initialEntries={[url]}><App /><Location /></MemoryRouter>);
  await screen.findByRole('article');
  expect(screen.getByTestId('path').textContent).toBe('/admin/devices/sgr-01');
  expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(['/api/devices/sgr-01']);
  fireEvent.click(screen.getByText(/Toate aparatele/));
  await screen.findByText('Centru');
  expect(screen.getByTestId('path').textContent).toBe('/admin');
  expect(fetchMock.mock.calls[1][0]).toBe('/api/devices');
});
