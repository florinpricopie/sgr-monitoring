import { createDevice, createDetail } from '../../support/devices';
import { deviceResponse, mockFetch, catalogResponse } from '../../support/http';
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
  fetchMock.mockResolvedValueOnce(deviceResponse(createDetail(device))).mockResolvedValueOnce(catalogResponse([device]));
  render(<MemoryRouter initialEntries={[url]}><App /><Location /></MemoryRouter>);
  await screen.findByRole('article');
  expect(screen.getByTestId('path').textContent).toBe('/admin/devices/sgr-01');
  expect(fetchMock.mock.calls.map(([path]) => path)).toEqual(['/api/graphql']);
  expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
    operationName: 'DeviceDetail', variables: { id: 'sgr-01' },
  });
  fireEvent.click(screen.getByText(/Toate aparatele/));
  await screen.findByText('Centru');
  expect(screen.getByTestId('path').textContent).toBe('/admin');
  expect(JSON.parse(String(fetchMock.mock.calls[1][1]?.body)).operationName).toBe('DeviceCatalog');
});
