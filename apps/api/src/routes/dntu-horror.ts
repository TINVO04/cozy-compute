import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { DntuSaveState } from '@cozy/game-data';
import { requireUser } from '../auth.js';
import type { AppContext } from '../context.js';
import {
  completeDntuHorrorSlot,
  deleteDntuHorrorSlot,
  getDntuHorrorOverview,
  getDntuHorrorSaveSlot,
  saveDntuHorrorSlot,
  startDntuHorrorSlot,
} from '../services/dntu-horror.js';

const SlotParamSchema = z.object({
  slot: z.coerce.number().int().min(1).max(3) as z.ZodType<1 | 2 | 3>,
});

const PoseSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
  z: z.number().finite(),
  yaw: z.number().finite(),
  pitch: z.number().finite(),
});

const SaveStateSchema = z.object({
  version: z.literal(1),
  difficulty: z.enum(['standard', 'nightmare']),
  act: z.number().int().min(1).max(7),
  questId: z.string().min(1).max(64),
  floorId: z.string().min(1).max(64),
  roomId: z.string().min(1).max(64),
  pose: PoseSchema,
  inventory: z.array(z.string().max(64)).max(32),
  evidenceIds: z.array(z.string().max(64)).max(12),
  unlockedDoors: z.array(z.string().max(64)).max(32),
  solvedMinigames: z.array(z.string().max(64)).max(16),
  collectedNotes: z.array(z.string().max(64)).max(40),
  seenCutscenes: z.array(z.string().max(64)).max(32),
  visitedRooms: z.array(z.string().max(64)).max(40),
  litSpotlights: z.array(z.string().max(64)).max(12),
  moralFlags: z.record(z.string().max(48), z.boolean()),
  playTimeSec: z
    .number()
    .int()
    .min(0)
    .max(86_400 * 7),
  caughtCount: z.number().int().min(0).max(999),
  batteryRatio: z.number().finite().min(0).max(1),
  uvUnlocked: z.boolean(),
  weatherMood: z.enum(['rain_curfew', 'red_storm', 'dawn_epilogue']),
  lastCheckpointLabel: z.string().max(160),
});

/**
 * Server-authoritative 3-slot Save/Load and Ending Completion endpoints
 * for "Học Kỳ Thứ 13 — Đêm Khóa Cổng DNTU".
 */
export function dntuHorrorRoutes(app: FastifyInstance, ctx: AppContext) {
  app.get('/api/dntu-horror/saves', async (req) => {
    const user = requireUser(req);
    return getDntuHorrorOverview(ctx, user.id);
  });

  app.get('/api/dntu-horror/saves/:slot', async (req) => {
    const user = requireUser(req);
    const { slot } = SlotParamSchema.parse(req.params);
    const record = await getDntuHorrorSaveSlot(ctx, user.id, slot);
    return { record };
  });

  app.post('/api/dntu-horror/saves/:slot/start', async (req) => {
    const user = requireUser(req);
    const { slot } = SlotParamSchema.parse(req.params);
    const body = z
      .object({ difficulty: z.enum(['standard', 'nightmare']).default('standard') })
      .parse(req.body ?? {});
    return startDntuHorrorSlot(ctx, user.id, slot, body.difficulty);
  });

  app.put('/api/dntu-horror/saves/:slot', async (req) => {
    const user = requireUser(req);
    const { slot } = SlotParamSchema.parse(req.params);
    const body = z.object({ state: SaveStateSchema }).parse(req.body);
    return saveDntuHorrorSlot(ctx, user.id, slot, body.state as unknown as DntuSaveState);
  });

  app.delete('/api/dntu-horror/saves/:slot', async (req) => {
    const user = requireUser(req);
    const { slot } = SlotParamSchema.parse(req.params);
    return deleteDntuHorrorSlot(ctx, user.id, slot);
  });

  app.post('/api/dntu-horror/saves/:slot/complete', async (req) => {
    const user = requireUser(req);
    const { slot } = SlotParamSchema.parse(req.params);
    const body = z.object({ endingId: z.enum(['burn_ledger', 'late_bell', 'proctor_13']) }).parse(req.body);
    return completeDntuHorrorSlot(ctx, user.id, slot, body.endingId);
  });
}
