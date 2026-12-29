import { afterEach, beforeEach, vi } from 'vitest';

export function mockFetch() {
  const request = vi.fn<typeof fetch>();
  beforeEach(() => { vi.stubGlobal('fetch', request); });
  afterEach(() => {
    request.mockReset();
    vi.unstubAllGlobals();
  });
  return request;
}

export function deviceResponse(device: object) {
  return Response.json({ data: { device } });
}

export function catalogResponse(nodes: object[], endCursor: string | null = null, hasNextPage = false) {
  return Response.json({ data: { devicesConnection: { nodes, pageInfo: { hasNextPage, endCursor } } } });
}
