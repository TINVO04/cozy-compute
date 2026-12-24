import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { HORROR_CONFIG } from '@cozy/game-data';
import { api, createHarness, register, type Harness } from './harness.js';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

async function getCoin(userId: string): Promise<number> {
  const r = await h.ctx.db.query<{ coin: string | number }>('SELECT coin FROM balances WHERE user_id = $1', [
    userId,
  ]);
  return Number(r.rows[0]?.coin ?? 0);
}

const DAY_MS = 86_400_000;
const AHEAD_MS = 7 * 3_600_000;
/** Noon in Vietnam on the day of `at`. */
const noonInVietnam = (at: number) => Math.floor((at + AHEAD_MS) / DAY_MS) * DAY_MS - AHEAD_MS + DAY_MS / 2;

describe('VietProDev Horror API (server-authoritative rewards, tickets & leaderboard)', () => {
  it('issues entry ticket, rejects direct public completion, flags impossible speed, grants first-clear item once, and enforces daily cap', async () => {
    // Both clears belong to one day: begun shortly before midnight, the second would fall on the next.
    h.clock.now = noonInVietnam(h.clock.now);
    const p = await register(h);
    const startCoin = await getCoin(p.id);

    // 1. Player requests one-time entry ticket
    const ticketRes = await api(h, 'POST', '/horror/ticket', { token: p.token, body: {} });
    expect(ticketRes.status).toBe(200);
    expect(ticketRes.body.ticketIssued).toBe(true);
    const storedTicket = await h.ctx.redis.get(`horror:entry:${p.id}`);
    expect(storedTicket).toBeTruthy();

    // 2. Client cannot call internal completion without secret
    const badInternal = await h.app.inject({
      method: 'POST',
      url: '/internal/horror/complete',
      headers: { 'content-type': 'application/json' },
      payload: {
        runId: '00000000-0000-0000-0000-000000000000',
        userId: p.id,
        clearMs: 500_000,
        caughtCount: 0,
      },
    });
    expect(badInternal.statusCode).toBe(403);

    // 3. Realtime starts run #1 -> impossible speed (< 240s) is flagged with 0 reward
    const startFast = await h.app.inject({
      method: 'POST',
      url: '/internal/horror/start',
      headers: { 'content-type': 'application/json', 'x-internal-secret': h.ctx.config.INTERNAL_SECRET },
      payload: { userId: p.id },
    });
    expect(startFast.statusCode).toBe(200);
    const fastRun = startFast.json() as { runId: string; seed: number };
    expect(fastRun.seed).toBeGreaterThan(0);

    h.clock.now += 60_000;
    const compFast = await h.app.inject({
      method: 'POST',
      url: '/internal/horror/complete',
      headers: { 'content-type': 'application/json', 'x-internal-secret': h.ctx.config.INTERNAL_SECRET },
      payload: { runId: fastRun.runId, userId: p.id, clearMs: 60_000, caughtCount: 0 },
    });
    expect(compFast.statusCode).toBe(200);
    const fastSummary = compFast.json();
    expect(fastSummary.flaggedImpossibleSpeed).toBe(true);
    expect(fastSummary.coinAwarded).toBe(0);
    expect(await getCoin(p.id)).toBe(startCoin);

    // 4. Legit first clear (~8 minutes, 0 catches): full Coin + Fame + Speed + No-catch + Exclusive item + Title!
    const start1 = await h.app.inject({
      method: 'POST',
      url: '/internal/horror/start',
      headers: { 'content-type': 'application/json', 'x-internal-secret': h.ctx.config.INTERNAL_SECRET },
      payload: { userId: p.id },
    });
    const run1 = start1.json() as { runId: string; seed: number };
    h.clock.now += 480_000; // 8 min exact
    const comp1 = await h.app.inject({
      method: 'POST',
      url: '/internal/horror/complete',
      headers: { 'content-type': 'application/json', 'x-internal-secret': h.ctx.config.INTERNAL_SECRET },
      payload: { runId: run1.runId, userId: p.id, clearMs: 480_000, caughtCount: 0 },
    });
    expect(comp1.statusCode).toBe(200);
    const s1 = comp1.json();
    expect(s1.flaggedImpossibleSpeed).toBe(false);
    expect(s1.firstClearUnlocked).toBe(true);
    expect(s1.unlockedTitle).toBe(HORROR_CONFIG.rewards.firstClearTitle);
    expect(s1.grantedItemId).toBe(HORROR_CONFIG.rewards.firstClearItemId);
    expect(s1.coinAwarded).toBe(600 + 200 + 100);
    expect(s1.fameAwarded).toBe(40);
    expect(s1.rankAllTime).toBe(1);

    const coinAfter1 = await getCoin(p.id);
    expect(coinAfter1).toBe(startCoin + 900);

    // 5. Idempotency: replaying completion for run1 does NOT grant extra Coin!
    const replay1 = await h.app.inject({
      method: 'POST',
      url: '/internal/horror/complete',
      headers: { 'content-type': 'application/json', 'x-internal-secret': h.ctx.config.INTERNAL_SECRET },
      payload: { runId: run1.runId, userId: p.id, clearMs: 480_000, caughtCount: 0 },
    });
    expect(replay1.statusCode).toBe(200);
    expect(await getCoin(p.id)).toBe(coinAfter1);

    // 6. Second clear on same day applies 25% overCapMultiplier & does NOT re-grant first-clear item
    const start2 = await h.app.inject({
      method: 'POST',
      url: '/internal/horror/start',
      headers: { 'content-type': 'application/json', 'x-internal-secret': h.ctx.config.INTERNAL_SECRET },
      payload: { userId: p.id },
    });
    const run2 = start2.json() as { runId: string };
    h.clock.now += 600_000; // 10 min
    const comp2 = await h.app.inject({
      method: 'POST',
      url: '/internal/horror/complete',
      headers: { 'content-type': 'application/json', 'x-internal-secret': h.ctx.config.INTERNAL_SECRET },
      payload: { runId: run2.runId, userId: p.id, clearMs: 600_000, caughtCount: 1 },
    });
    expect(comp2.statusCode).toBe(200);
    const s2 = comp2.json();
    expect(s2.overDailyCap).toBe(true);
    expect(s2.firstClearUnlocked).toBe(false);
    expect(s2.grantedItemId).toBeNull();
    expect(s2.coinAwarded).toBeLessThan(300);

    // 7. Leaderboard reflects fastest server-measured clear
    const lbRes = await api(h, 'GET', '/horror/leaderboard?period=all', { token: p.token });
    expect(lbRes.status).toBe(200);
    expect(lbRes.body.entries.length).toBeGreaterThanOrEqual(1);
    expect(lbRes.body.entries[0].clearMs).toBe(480_000);
    expect(lbRes.body.myBest.totalClears).toBe(2);

    // 8. Co-op ticket & 4-player Co-op completion awards +100 Xu Co-op Squad Bonus
    const p2 = await register(h);
    const coopTicket = await api(h, 'POST', '/horror/ticket', {
      token: p2.token,
      body: { mode: 'coop' },
    });
    expect(coopTicket.status).toBe(200);
    expect(coopTicket.body.mode).toBe('coop');
    expect(coopTicket.body.lobbyCode).toMatch(/^[A-Z0-9]{6}$/);

    const startCoop = await h.app.inject({
      method: 'POST',
      url: '/internal/horror/start',
      headers: { 'content-type': 'application/json', 'x-internal-secret': h.ctx.config.INTERNAL_SECRET },
      payload: { userId: p2.id, partySize: 4, lobbyCode: coopTicket.body.lobbyCode },
    });
    const runCoop = startCoop.json() as { runId: string };
    h.clock.now += 480_000; // <= speedFastMs (8 min) -> full +200 speed bonus
    const compCoop = await h.app.inject({
      method: 'POST',
      url: '/internal/horror/complete',
      headers: { 'content-type': 'application/json', 'x-internal-secret': h.ctx.config.INTERNAL_SECRET },
      payload: { runId: runCoop.runId, userId: p2.id, clearMs: 480_000, caughtCount: 0, partySize: 4 },
    });
    expect(compCoop.statusCode).toBe(200);
    const sCoop = compCoop.json();
    expect(sCoop.partySize).toBe(4);
    expect(sCoop.coopBonusCoin).toBe(HORROR_CONFIG.coop.coopEscapeBonusCoin);
    expect(sCoop.coinAwarded).toBe(600 + 200 + 100 + HORROR_CONFIG.coop.coopEscapeBonusCoin);
  });
});
