import { describe, expect, it } from 'vitest';
import {
  MG01_TARGET_FREQ,
  MG02_LOCKER_CODE,
  MG02_UV_CLUES,
  MG03_DEWEY_EXPECTED,
  MG03_STUDENT_QUERY,
  MG05_MIRROR_SEQUENCE,
  MG06_IT_BLOCKS,
  MG09_VR_TRIALS,
  MG10_RECIPE_ORDER,
  MG10_SUITE_SAFE_CODE,
  evaluateSmcPlc,
  isAiGateAligned,
  isBarSuiteSolved,
  isGymTreadmillPrefixValid,
  isGymTreadmillSolved,
  isHeartbeatHitInWindow,
  isItCodeRecoverySolved,
  isOpacDeweySolved,
  isPrinterTempOptimal,
  isRadioTuned,
  isTvBroadcastReady,
  isUvChalkboardSolved,
} from '../minigames/minigame-logic';

describe('DNTU Horror 12 Distinct Mini-Game Validators', () => {
  it('mg01_radio_tuner tunes accurately to 104.7 MHz ±0.15', () => {
    expect(isRadioTuned(MG01_TARGET_FREQ)).toBe(true);
    expect(isRadioTuned(104.8)).toBe(true);
    expect(isRadioTuned(100.2)).toBe(false);
  });

  it('mg02_uv_chalkboard requires all 4 UV clues and locker code 1311', () => {
    const allIds = MG02_UV_CLUES.map((c) => c.id);
    expect(isUvChalkboardSolved(allIds, MG02_LOCKER_CODE)).toBe(true);
    expect(isUvChalkboardSolved(allIds.slice(0, 3), MG02_LOCKER_CODE)).toBe(false);
    expect(isUvChalkboardSolved(allIds, '0000')).toBe(false);
  });

  it('mg03_opac_dewey validates ascending Dewey codes and K17-013 query', () => {
    expect(isOpacDeweySolved(MG03_DEWEY_EXPECTED, MG03_STUDENT_QUERY)).toBe(true);
    expect(isOpacDeweySolved(MG03_DEWEY_EXPECTED, 'k17013')).toBe(true);
    expect(isOpacDeweySolved(['621.381', '004.678', '155.9'], MG03_STUDENT_QUERY)).toBe(false);
  });

  it('mg04_ai_gate_bypass validates 3 rings within ±15 degrees of 0°', () => {
    expect(isAiGateAligned([0, 355, 10])).toBe(true);
    expect(isAiGateAligned([0, 180, 0])).toBe(false);
  });

  it('mg05_gym_mirror_treadmill validates exact mirror sequence', () => {
    expect(isGymTreadmillPrefixValid([6, 2, 5])).toBe(true);
    expect(isGymTreadmillPrefixValid([1, 2])).toBe(false);
    expect(isGymTreadmillSolved(MG05_MIRROR_SEQUENCE)).toBe(true);
  });

  it('mg06_it_code_recovery requires all 3 authentic 2019 SQL/log fixes', () => {
    const solution = MG06_IT_BLOCKS.map((b) => b.correctIdx);
    expect(isItCodeRecoverySolved(solution)).toBe(true);
    expect(isItCodeRecoverySolved([0, 0, 2])).toBe(false);
  });

  it('mg07_smc_plc_power requires 24V, 6.0 bar, and zero ground fault', () => {
    expect(evaluateSmcPlc({ r1_24v: true, r2_aux: true, r3_air: true, r4_short: false }).solved).toBe(true);
    expect(evaluateSmcPlc({ r1_24v: true, r2_aux: true, r3_air: true, r4_short: true }).solved).toBe(false);
    expect(evaluateSmcPlc({ r1_24v: true, r2_aux: false, r3_air: true, r4_short: false }).voltage).toBe(12);
  });

  it('mg08_3d_printer_key checks 205..220°C nozzle band', () => {
    expect(isPrinterTempOptimal(212)).toBe(true);
    expect(isPrinterTempOptimal(190)).toBe(false);
    expect(isPrinterTempOptimal(235)).toBe(false);
  });

  it('mg09_vr_memory_trial includes both authentic & forged 2019 statements', () => {
    expect(MG09_VR_TRIALS).toHaveLength(4);
    expect(MG09_VR_TRIALS.some((t) => t.isTrueMemory)).toBe(true);
    expect(MG09_VR_TRIALS.some((t) => !t.isTrueMemory)).toBe(true);
  });

  it('mg10_bar_suite_puzzle validates 3-step mocktail order and safe code 2019', () => {
    expect(isBarSuiteSolved(MG10_RECIPE_ORDER, MG10_SUITE_SAFE_CODE)).toBe(true);
    expect(isBarSuiteSolved(['forest_honey', 'hibiscus', 'bien_hoa_orange'], MG10_SUITE_SAFE_CODE)).toBe(
      false,
    );
  });

  it('mg11_ktx_heartbeat_qte validates calm breathing zone [0.42..0.62]', () => {
    expect(isHeartbeatHitInWindow(0.52)).toBe(true);
    expect(isHeartbeatHitInWindow(0.15)).toBe(false);
    expect(isHeartbeatHitInWindow(0.85)).toBe(false);
  });

  it('mg12_tv_broadcast_mixer validates audio levels and emergency channel CH-13', () => {
    expect(isTvBroadcastReady({ micGain: 78, tapeLevel: 90, paOverride: 100, channel: 'CH-13' })).toBe(true);
    expect(isTvBroadcastReady({ micGain: 78, tapeLevel: 90, paOverride: 100, channel: 'CH-01' })).toBe(false);
  });
});
