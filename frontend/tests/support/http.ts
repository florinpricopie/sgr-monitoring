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
