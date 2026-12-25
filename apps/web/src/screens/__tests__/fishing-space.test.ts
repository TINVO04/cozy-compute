import {
  FISH,
  FISHING_RODS,
  createTensionFightPlan,
  getTensionSegmentAt,
  simulateTensionFight,
  stepTensionState,
} from '@cozy/game-data';
import { describe, expect, it, vi } from 'vitest';

vi.mock('../../game/scenes', () => ({
  getTownSelfPosition: () => ({ x: 0, y: 0 }),
  townFishingController: null,
}));

import {
  FISHING_SPACE_TAP_PULSE_MS,
  appendReelHoldTick,
  blurDistractingFocusForFishing,
  computeReelHolding,
  isFishingSpaceKey,
  isFreshPress,
  shouldPull,
} from '../activities';

describe('what the fishing button says', () => {
  // Somebody who does what it says, a quarter of a second late.
  const follow = (rarity: string, rod: (typeof FISHING_RODS)[string]) => {
    const fish = FISH.find((f) => f.rarity === rarity)!;
    let wins = 0;
    for (let seed = 1; seed <= 25; seed++) {
      const plan = createTensionFightPlan({ seed: seed * 7919, fish, rod });
      let sim = { progress: plan.initialProgress, tension: 0, elapsedMs: 0 };
      const said = [true];
      let outcome = 'ongoing';
      while (outcome === 'ongoing') {
        said.push(shouldPull(plan, sim.elapsedMs, sim.tension, said[said.length - 1]!));
        const step = stepTensionState(plan, sim, 20, said[Math.max(0, said.length - 13)]!);
        sim = step;
        outcome = step.outcome;
      }
      expect(outcome, `${rarity} with ${rod.id}, seed ${seed}`).not.toBe('line_snapped');
      if (outcome === 'caught') wins++;
    }
    return wins;
  };

  it('lands every fish the rod is fit for and never snaps the line', () => {
    for (const rarity of ['epic', 'legendary', 'divine', 'eternal']) {
      const rank = createTensionFightPlan({ seed: 1, fish: FISH.find((f) => f.rarity === rarity)! }).fishRank;
      for (const rod of Object.values(FISHING_RODS)) {
        const wins = follow(rarity, rod);
        if (rod.tier >= rank - 1) expect(wins, `${rarity} with ${rod.id}`).toBe(25);
        // The first rod still lands what strays to the pier.
        if (rarity === 'epic') expect(wins, `${rarity} with ${rod.id}`).toBe(25);
      }
    }
  });

  it('takes only a calm, new press as a wish to go on', () => {
    expect(isFreshPress(1000, 900, 0)).toBe(false);
    expect(isFreshPress(1600, 900, 1500)).toBe(false);
    expect(isFreshPress(1600, 900, 800)).toBe(true);
  });
});

describe('Fishing Spacebar input & tension parity', () => {
  it('recognizes all cross-browser Space keyboard event forms', () => {
    expect(isFishingSpaceKey({ code: 'Space' })).toBe(true);
    expect(isFishingSpaceKey({ key: ' ' })).toBe(true);
    expect(isFishingSpaceKey({ key: 'Spacebar' })).toBe(true);
    expect(isFishingSpaceKey({ keyCode: 32 })).toBe(true);
    expect(isFishingSpaceKey({ code: 'Enter', key: 'Enter', keyCode: 13 })).toBe(false);
    expect(isFishingSpaceKey({ code: 'KeyE', key: 'e', keyCode: 69 })).toBe(false);
  });

  it('keeps keyboard hold, pointer hold, and tap-pulse independent', () => {
    // Keyboard hold stays active even when pointer is not held and tap pulse expired
    expect(computeReelHolding(true, false, 0, 500)).toBe(true);
    // Pointer hold stays active even when Space is up
    expect(computeReelHolding(false, true, 0, 500)).toBe(true);
    // Short Space tap (<25ms keydown+keyup) stays latched for FISHING_SPACE_TAP_PULSE_MS
    const tapAt = 1000;
    const tapUntil = tapAt + FISHING_SPACE_TAP_PULSE_MS;
    expect(computeReelHolding(false, false, tapUntil, tapAt + 25)).toBe(true);
    expect(computeReelHolding(false, false, tapUntil, tapAt + FISHING_SPACE_TAP_PULSE_MS - 1)).toBe(true);
    // Cleanly expires after FISHING_SPACE_TAP_PULSE_MS so player can release during RED surge
    expect(computeReelHolding(false, false, tapUntil, tapAt + FISHING_SPACE_TAP_PULSE_MS)).toBe(false);
  });

  it('rapidly tapping Space ("bấm space") advances progress and passes server simulateTensionFight', () => {
    const epicFish = FISH.find((f) => f.rarity === 'epic') ?? FISH[0]!;
    const plan = createTensionFightPlan({
      seed: 424242,
      fish: epicFish,
      rod: FISHING_RODS.rod_bamboo ?? FISHING_RODS.rod_twig!,
    });
    expect(plan.requiresMinigame).toBe(true);

    // Simulate a player who rapidly taps Space every 140ms (10ms key press, released before 20ms tick!)
    // during calm windows, and stops tapping during surge windows.
    let sim = { progress: plan.initialProgress, tension: 0, elapsedMs: 0 };
    const holdIntervals: Array<{ startMs: number; endMs: number }> = [];
    let tapPulseUntil = 0;
    let lastTapAt = -999;
    let outcome: 'ongoing' | 'caught' | 'line_snapped' | 'escaped' | 'timeout' = 'ongoing';

    while (sim.elapsedMs < plan.maxDurationMs && outcome === 'ongoing') {
      const seg = getTensionSegmentAt(plan, sim.elapsedMs);
      // Player taps Space for 10ms every 140ms while calm and tension < 78%
      if (seg.state === 'calm' && sim.tension < 78 && sim.elapsedMs - lastTapAt >= 140) {
        lastTapAt = sim.elapsedMs;
        tapPulseUntil = Math.max(tapPulseUntil, sim.elapsedMs + FISHING_SPACE_TAP_PULSE_MS);
      }
      // spaceKeyDown is ALREADY false by the time the 20ms tick runs (10ms tap!)
      const holding = computeReelHolding(false, false, tapPulseUntil, sim.elapsedMs);
      appendReelHoldTick(holdIntervals, sim.elapsedMs, 20, holding);

      const step = stepTensionState(plan, sim, 20, holding);
      sim = { progress: step.progress, tension: step.tension, elapsedMs: step.elapsedMs };
      outcome = step.outcome;
    }

    expect(outcome).toBe('caught');
    expect(sim.progress).toBe(100);
    expect(holdIntervals.length).toBeGreaterThan(0);

    // Server replay must match bit-for-bit and approve the catch
    const serverReplay = simulateTensionFight(plan, {
      holdIntervals,
      durationMs: sim.elapsedMs,
    });
    expect(serverReplay.outcome).toBe('caught');
    expect(serverReplay.simulatedMs).toBe(sim.elapsedMs);
  });

  it('preserves continuous Space hold across bite -> reeling from elapsedMs = 0', () => {
    const epicFish = FISH.find((f) => f.rarity === 'epic') ?? FISH[0]!;
    const plan = createTensionFightPlan({
      seed: 98765,
      fish: epicFish,
      rod: FISHING_RODS.rod_bamboo ?? FISHING_RODS.rod_twig!,
    });

    // Player pressed and kept holding Space to hook; pointerHold was reset on hook, spaceKeyDown stays true.
    const spaceKeyDown = true;
    const pointerHold = false;
    const holdIntervals: Array<{ startMs: number; endMs: number }> = [];
    let sim = { progress: plan.initialProgress, tension: 0, elapsedMs: 0 };

    for (let i = 0; i < 10; i++) {
      const holding = computeReelHolding(spaceKeyDown, pointerHold, 0, sim.elapsedMs);
      expect(holding).toBe(true);
      appendReelHoldTick(holdIntervals, sim.elapsedMs, 20, holding);
      const step = stepTensionState(plan, sim, 20, holding);
      sim = { progress: step.progress, tension: step.tension, elapsedMs: step.elapsedMs };
    }

    expect(sim.progress).toBeGreaterThan(plan.initialProgress);
    expect(holdIntervals).toEqual([{ startMs: 0, endMs: 200 }]);
  });

  it('blurs focused buttons and empty #chat-input, but preserves active chat typing', () => {
    const buttonBlur = vi.fn();
    const fakeBtnDoc = {
      activeElement: {
        tagName: 'BUTTON',
        id: '',
        matches: (sel: string) => sel.includes('button'),
        blur: buttonBlur,
      },
    } as unknown as Document;
    expect(blurDistractingFocusForFishing(fakeBtnDoc)).toBe(true);
    expect(buttonBlur).toHaveBeenCalledTimes(1);

    const emptyChatBlur = vi.fn();
    const fakeEmptyChatDoc = {
      activeElement: {
        tagName: 'INPUT',
        id: 'chat-input',
        value: '   ',
        matches: () => false,
        blur: emptyChatBlur,
      },
    } as unknown as Document;
    expect(blurDistractingFocusForFishing(fakeEmptyChatDoc)).toBe(true);
    expect(emptyChatBlur).toHaveBeenCalledTimes(1);

    const typingChatBlur = vi.fn();
    const fakeTypingChatDoc = {
      activeElement: {
        tagName: 'INPUT',
        id: 'chat-input',
        value: 'đang câu cá nè',
        matches: () => false,
        blur: typingChatBlur,
      },
    } as unknown as Document;
    expect(blurDistractingFocusForFishing(fakeTypingChatDoc)).toBe(false);
    expect(typingChatBlur).not.toHaveBeenCalled();
  });
});
