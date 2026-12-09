import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClient } from '../api.js';

describe('ApiClient HTTP status preservation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('attaches .status and .code onto thrown Error for 4xx responses so CaveRoom can dead-letter them', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: 'invalid_item', message: 'Không có quặng để bán.' } }), {
        status: 400,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const client = new ApiClient('http://api.test', 'secret-token');
    let caught: unknown;
    try {
      await client.cave({
        userId: '00000000-0000-4000-8000-000000000001',
        action: 'sell',
        requestId: 'req-sell-400',
      });
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).message).toBe('Không có quặng để bán.');
    expect((caught as { status?: number }).status).toBe(400);
    expect((caught as { code?: string }).code).toBe('invalid_item');
  });

  it('attaches .status even when error response body is not JSON', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('Bad Gateway', { status: 502 }));
    vi.stubGlobal('fetch', fetchMock);

    const client = new ApiClient('http://api.test', 'secret-token');
    await expect(
      client.cave({
        userId: '00000000-0000-4000-8000-000000000001',
        action: 'load',
        requestId: 'req-load-502',
      }),
    ).rejects.toMatchObject({
      message: 'api /internal/cave 502',
      status: 502,
    });
  });

  it('returns parsed JSON payload on 200 OK', async () => {
    const payload = {
      coin: 500,
      coinDelta: 120,
      highestFloor: 2,
      potions: 1,
      weapon: 'training',
      resources: { slate: 0, copper: 0, jade: 0, crystal: 0 },
    };
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify(payload), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const client = new ApiClient('http://api.test', 'secret-token');
    const result = await client.cave({
      userId: '00000000-0000-4000-8000-000000000001',
      action: 'sell',
      requestId: 'req-sell-200',
    });

    expect(result).toEqual(payload);
  });
});
