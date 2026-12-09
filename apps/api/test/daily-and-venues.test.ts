import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { COMPANY_INCIDENTS, DNTU_QUESTION_BANK, zoneCenter } from '@cozy/game-data';
import { api, createHarness, register, type Harness } from './harness.js';

let h: Harness;
beforeAll(async () => {
  h = await createHarness();
});
afterAll(async () => {
  await h.close();
});

async function getCoinBalance(userId: string): Promise<number> {
  const r = await h.ctx.db.query<{ coin: string | number }>('SELECT coin FROM balances WHERE user_id = $1', [
    userId,
  ]);
  return Number(r.rows[0]?.coin ?? 0);
}

describe('interior venue mini-games (server-authoritative)', () => {
  it('enforces room presence, blocks bot speed, and awards Coin + Fame across all 4 interior venues', async () => {
    const p = await register(h);
    const startCoin = await getCoinBalance(p.id);

    // 1. Reject starting comga_fryer while still in town
    h.positions.set(p.id, { room: 'town', x: 400, y: 400, at: h.clock.now });
    const wrongRoom = await api(h, 'POST', '/activities/comga_fryer/start', { token: p.token, body: {} });
    expect(wrongRoom.status).toBe(409);

    // 2. ComGa Fryer: reject instant bot completion, then succeed with golden hits + matching sauce
    h.positions.set(p.id, { room: 'comga:bienhoa', x: 200, y: 200, at: h.clock.now });
    const comgaBot = await api(h, 'POST', '/activities/comga_fryer/start', { token: p.token, body: {} });
    expect(comgaBot.status).toBe(200);
    h.clock.now += 300; // < minElapsedMs (2200ms)
    h.positions.set(p.id, { room: 'comga:bienhoa', x: 200, y: 200, at: h.clock.now });
    const comgaFast = await api(h, 'POST', '/activities/comga_fryer/complete', {
      token: p.token,
      body: {
        runId: comgaBot.body.runId,
        nonce: comgaBot.body.nonce,
        hitPositions: [0.5, 0.5, 0.5],
        chosenSauce: 'mam_toi_ot',
      },
    });
    expect(comgaFast.status).toBe(200);
    expect(comgaFast.body.outcome).toBe('too_fast');
    expect(comgaFast.body.coin).toBe(0);

    const comgaRun = await api(h, 'POST', '/activities/comga_fryer/start', { token: p.token, body: {} });
    expect(comgaRun.status).toBe(200);
    h.clock.now += 4000;
    h.positions.set(p.id, { room: 'comga:bienhoa', x: 200, y: 200, at: h.clock.now });
    const comgaDone = await api(h, 'POST', '/activities/comga_fryer/complete', {
      token: p.token,
      body: {
        runId: comgaRun.body.runId,
        nonce: comgaRun.body.nonce,
        hitPositions: comgaRun.body.rounds.map((r: { sweetSpotCenter: number }) => r.sweetSpotCenter),
        chosenSauce: comgaRun.body.order.preferredSauce,
      },
    });
    expect(comgaDone.status).toBe(200);
    expect(comgaDone.body.outcome).toBe('crispy');
    expect(comgaDone.body.goldenHits).toBe(3);
    expect(comgaDone.body.coin).toBe(60);

    // 3. CyberNet Esports 280Hz: hit all 10 targets with realistic 260ms reactions
    h.positions.set(p.id, { room: 'cybernet:trangdai', x: 180, y: 180, at: h.clock.now });
    const cyberRun = await api(h, 'POST', '/activities/cyber_esports/start', { token: p.token, body: {} });
    expect(cyberRun.status).toBe(200);
    h.clock.now += 4500;
    h.positions.set(p.id, { room: 'cybernet:trangdai', x: 180, y: 180, at: h.clock.now });
    const cyberDone = await api(h, 'POST', '/activities/cyber_esports/complete', {
      token: p.token,
      body: {
        runId: cyberRun.body.runId,
        nonce: cyberRun.body.nonce,
        hits: cyberRun.body.targets.map((t: { id: number; col: number }) => ({
          id: t.id,
          col: t.col,
          reactionMs: 260,
        })),
      },
    });
    expect(cyberDone.status).toBe(200);
    expect(cyberDone.body.outcome).toBe('victory');
    expect(cyberDone.body.rank).toBe('S');
    expect(cyberDone.body.coin).toBe(65);

    // 4. VietProDev Company Bugfix: submit ordered steps matching the server incident
    h.positions.set(p.id, { room: 'company:vietprodev', x: 160, y: 160, at: h.clock.now });
    const compRun = await api(h, 'POST', '/activities/company_bugfix/start', { token: p.token, body: {} });
    expect(compRun.status).toBe(200);
    const incident = COMPANY_INCIDENTS.find((inc) => inc.id === compRun.body.incident.id)!;
    h.clock.now += 3500;
    h.positions.set(p.id, { room: 'company:vietprodev', x: 160, y: 160, at: h.clock.now });
    const compDone = await api(h, 'POST', '/activities/company_bugfix/complete', {
      token: p.token,
      body: {
        runId: compRun.body.runId,
        nonce: compRun.body.nonce,
        selectedStepIds: incident.orderedSteps.map((s) => s.id),
      },
    });
    expect(compDone.status).toBe(200);
    expect(compDone.body.outcome).toBe('resolved');
    expect(compDone.body.coin).toBeGreaterThanOrEqual(42);

    // 5. DNTU Scholar Quiz: answer all 3 questions accurately (verify server never leaked correctIndex to client)
    h.positions.set(p.id, { room: 'university:dntu', x: 240, y: 240, at: h.clock.now });
    const dntuRun = await api(h, 'POST', '/activities/dntu_scholar/start', { token: p.token, body: {} });
    expect(dntuRun.status).toBe(200);
    expect(dntuRun.body.questions).toHaveLength(3);
    expect('correctIndex' in dntuRun.body.questions[0]).toBe(false);
    const answers = dntuRun.body.questions.map(
      (q: { id: string }) => DNTU_QUESTION_BANK.find((item) => item.id === q.id)!.correctIndex,
    );
    h.clock.now += 4000;
    h.positions.set(p.id, { room: 'university:dntu', x: 240, y: 240, at: h.clock.now });
    const dntuDone = await api(h, 'POST', '/activities/dntu_scholar/complete', {
      token: p.token,
      body: {
        runId: dntuRun.body.runId,
        nonce: dntuRun.body.nonce,
        answers,
      },
    });
    expect(dntuDone.status).toBe(200);
    expect(dntuDone.body.outcome).toBe('graduated');
    expect(dntuDone.body.correctCount).toBe(3);
    expect(dntuDone.body.coin).toBeGreaterThanOrEqual(50);

    const endCoin = await getCoinBalance(p.id);
    expect(endCoin).toBe(
      startCoin + comgaDone.body.coin + cyberDone.body.coin + compDone.body.coin + dntuDone.body.coin,
    );
  });
});

describe('daily quests, activity chests, and streak progression', () => {
  it('tracks live SQL progress, enforces idempotency, unlocks 25/50 chests, and increments streak', async () => {
    const p = await register(h);

    // Complete 2 interior mini-games + 2 cafe shifts to unlock dq_checkin (15), dq_interior_2 (25), dq_town_jobs_2 (25) = 65 pts
    for (let i = 0; i < 2; i++) {
      h.positions.set(p.id, { room: 'comga:bienhoa', x: 200, y: 200, at: h.clock.now });
      const run = await api(h, 'POST', '/activities/comga_fryer/start', { token: p.token, body: {} });
      h.clock.now += 3500;
      h.positions.set(p.id, { room: 'comga:bienhoa', x: 200, y: 200, at: h.clock.now });
      await api(h, 'POST', '/activities/comga_fryer/complete', {
        token: p.token,
        body: {
          runId: run.body.runId,
          nonce: run.body.nonce,
          hitPositions: run.body.rounds.map((r: { sweetSpotCenter: number }) => r.sweetSpotCenter),
          chosenSauce: run.body.order.preferredSauce,
        },
      });
    }

    const cafeCenter = zoneCenter('cafe');
    for (let i = 0; i < 2; i++) {
      h.positions.set(p.id, { room: 'town', x: cafeCenter.x, y: cafeCenter.y, at: h.clock.now });
      const cafeStart = await api(h, 'POST', '/activities/cafe/start', { token: p.token, body: {} });
      h.clock.now += 3500;
      h.positions.set(p.id, { room: 'town', x: cafeCenter.x, y: cafeCenter.y, at: h.clock.now });
      await api(h, 'POST', '/activities/cafe/complete', {
        token: p.token,
        body: {
          runId: cafeStart.body.runId,
          nonce: cafeStart.body.nonce,
          sequence: cafeStart.body.order,
        },
      });
    }

    const hubBefore = await api(h, 'GET', '/daily', { token: p.token });
    expect(hubBefore.status).toBe(200);
    const byId = Object.fromEntries(
      hubBefore.body.quests.map((q: { id: string; completed: boolean }) => [q.id, q.completed]),
    );
    expect(byId.dq_checkin).toBe(true);
    expect(byId.dq_interior_2).toBe(true);
    expect(byId.dq_town_jobs_2).toBe(true);

    // Claim dq_checkin with idempotent replay verification
    const idemCheckin = randomUUID();
    const c1 = await api(h, 'POST', '/daily/claim-quest', {
      token: p.token,
      headers: { 'idempotency-key': idemCheckin },
      body: { questId: 'dq_checkin' },
    });
    expect(c1.status).toBe(200);
    expect(c1.body.totalPoints).toBe(15);

    const coinAfterFirst = await getCoinBalance(p.id);
    const c1Replay = await api(h, 'POST', '/daily/claim-quest', {
      token: p.token,
      headers: { 'idempotency-key': idemCheckin },
      body: { questId: 'dq_checkin' },
    });
    expect(c1Replay.status).toBe(200);
    expect(await getCoinBalance(p.id)).toBe(coinAfterFirst);

    // Reject duplicate claim with a different Idempotency-Key
    const c1Dup = await api(h, 'POST', '/daily/claim-quest', {
      token: p.token,
      headers: { 'idempotency-key': randomUUID() },
      body: { questId: 'dq_checkin' },
    });
    expect(c1Dup.status).toBeGreaterThanOrEqual(400);

    // Claim dq_interior_2 (+25 -> 40) and dq_town_jobs_2 (+25 -> 65)
    const c2 = await api(h, 'POST', '/daily/claim-quest', {
      token: p.token,
      headers: { 'idempotency-key': randomUUID() },
      body: { questId: 'dq_interior_2' },
    });
    expect(c2.status).toBe(200);
    expect(c2.body.totalPoints).toBe(40);

    const c3 = await api(h, 'POST', '/daily/claim-quest', {
      token: p.token,
      headers: { 'idempotency-key': randomUUID() },
      body: { questId: 'dq_town_jobs_2' },
    });
    expect(c3.status).toBe(200);
    expect(c3.body.totalPoints).toBe(65);

    // Claim Chest 25 and Chest 50 (Chest 50 increments streak to 1!)
    const chest25 = await api(h, 'POST', '/daily/claim-chest', {
      token: p.token,
      headers: { 'idempotency-key': randomUUID() },
      body: { milestone: 25 },
    });
    expect(chest25.status).toBe(200);
    expect(chest25.body.coinAwarded).toBe(60);

    const chest50 = await api(h, 'POST', '/daily/claim-chest', {
      token: p.token,
      headers: { 'idempotency-key': randomUUID() },
      body: { milestone: 50 },
    });
    expect(chest50.status).toBe(200);
    expect(chest50.body.streakIncremented).toBe(true);
    expect(chest50.body.currentStreak).toBe(1);

    // Chest 75 should still be locked at 65 points
    const chest75Locked = await api(h, 'POST', '/daily/claim-chest', {
      token: p.token,
      headers: { 'idempotency-key': randomUUID() },
      body: { milestone: 75 },
    });
    expect(chest75Locked.status).toBeGreaterThanOrEqual(400);
  });
});
