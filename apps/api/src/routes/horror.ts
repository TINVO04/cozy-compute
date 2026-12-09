import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireUser } from '../auth.js';
import type { AppContext } from '../context.js';
import { getHorrorLeaderboard, issueHorrorTicket, listOpenHorrorLobbies } from '../services/horror.js';

/** Player-facing endpoints for VietProDev "Ca Đêm" (ticket, open co-op lobbies, and leaderboard). */
export function horrorRoutes(app: FastifyInstance, ctx: AppContext) {
  app.post('/horror/ticket', async (req) => {
    const user = requireUser(req);
    const body = z
      .object({
        mode: z.enum(['solo', 'coop']).optional(),
        lobbyCode: z.string().max(12).optional(),
        useParty: z.boolean().optional(),
      })
      .optional()
      .parse(req.body ?? {});
    return issueHorrorTicket(ctx, user.id, body ?? {});
  });

  app.get('/horror/lobbies', async (req) => {
    requireUser(req);
    const lobbies = await listOpenHorrorLobbies(ctx);
    return { lobbies };
  });

  app.get('/horror/leaderboard', async (req) => {
    const q = z
      .object({
        period: z.enum(['all', 'weekly']).default('all'),
        limit: z.coerce.number().int().min(1).max(50).default(20),
      })
      .parse(req.query);
    return getHorrorLeaderboard(ctx, {
      period: q.period,
      userId: req.user?.id,
      limit: q.limit,
    });
  });
}
