import {
  MAX_FARM_SHOP_QUANTITY,
  TOTAL_FARM_PLOTS,
  type AnimalType,
  type ArtisanRecipeId,
  type ArtisanStationId,
  type CropQuality,
  type FarmFacilityId,
  type FarmHelperId,
  type FarmHelperScope,
  type FarmSubZoneId,
  type FarmToolId,
  type FertilizerType,
  type MerchantBoatId,
  type OrchardTreeSpecies,
  type SprinklerTier,
  type TractorSweepMode,
} from '@cozy/game-data';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { requireUser } from '../auth.js';
import type { AppContext } from '../context.js';
import { badRequest } from '../errors.js';
import * as farmService from '../services/farm.js';
import { sanitizeUserText } from '../services/text-sanitize.js';

const idem = (headers: Record<string, unknown>) => {
  const v = headers['idempotency-key'];
  if (typeof v !== 'string' || v.length < 8 || v.length > 100) {
    throw badRequest('idempotency_key_required', 'Missing or invalid Idempotency-Key header.');
  }
  return v;
};

const optionalIdem = (headers: Record<string, unknown>) =>
  headers['idempotency-key'] ? idem(headers) : undefined;

const plotIndexSchema = z
  .number()
  .int()
  .min(0)
  .max(TOTAL_FARM_PLOTS - 1);

const plotTargetSchema = z
  .object({
    plotIndex: plotIndexSchema.optional(),
    plotIndices: z.array(plotIndexSchema).min(1).max(9).optional(),
  })
  .refine((v) => v.plotIndex !== undefined || (v.plotIndices && v.plotIndices.length > 0), {
    message: 'plotIndex or plotIndices is required',
  });

const qualitySchema = z.enum(['normal', 'silver', 'gold', 'prismatic']);
const fertilizerSchema = z.enum(['bio', 'worm', 'golden']);
const subZoneSchema = z.enum([
  'homestead',
  'field_starter',
  'field_meadow',
  'field_river',
  'field_terrace',
  'greenhouse',
  'orchard_grove',
  'valley_flower_terrace',
  'valley_highland_terrace',
]);
const tractorSweepModeSchema = z.enum(['till', 'water', 'plant', 'harvest']);
const helperIdSchema = z.enum([
  'helper_waterer',
  'helper_harvester',
  'helper_rancher',
  'helper_botanist',
  'ai_scarecrow',
]);
const helperScopeSchema = z.enum(['all', 'farm', 'valley']);
const merchantBoatIdSchema = z.enum(['boat_huong_hoa', 'boat_nong_san', 'boat_co_khi', 'boat_hoang_gia']);
const orchardSpeciesSchema = z.enum(['tree_mango', 'tree_orange', 'tree_pomelo', 'tree_durian']);
const animalTypeSchema = z.enum(['chicken', 'duck', 'cow', 'pig', 'goat', 'sheep']);
const stationIdSchema = z.enum(['grain_mill', 'dairy_press', 'jam_kettle', 'craft_bench']);
const toolIdSchema = z.enum(['hoe', 'watering_can', 'scythe']);
const facilityIdSchema = z.enum(['silo', 'coop', 'barn', 'greenhouse', 'artisan_mill', 'aerator']);

export function farmRoutes(app: FastifyInstance, ctx: AppContext) {
  // 1. Get full authoritative farm snapshot
  app.get('/api/farm/me', async (req) => {
    const user = requireUser(req);
    return farmService.getFarmFullState(ctx, user.id, user.id);
  });

  // 2. Settings (privacy & password)
  app.put('/api/farm/settings', async (req) => {
    const user = requireUser(req);
    const schema = z.object({
      isPublic: z.boolean().optional(),
      password: z.string().max(100).nullable().optional(),
    });
    const body = schema.parse(req.body);
    return farmService.updateFarmSettings(ctx, user.id, body.isPublic, body.password);
  });

  // 3. Visitor authentication
  app.post('/api/farm/auth', async (req) => {
    const user = requireUser(req);
    const schema = z.object({
      farmOwnerId: z.string().uuid(),
      password: z.string().max(100).optional(),
    });
    const body = schema.parse(req.body);
    return farmService.authenticateFarmVisitor(ctx, user.id, body.farmOwnerId, body.password);
  });

  // 4. Unlock plot (0..59)
  app.post('/api/farm/plots/unlock', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z.object({ plotIndex: plotIndexSchema }).parse(req.body);
    return farmService.unlockPlot(ctx, user.id, body.plotIndex, key);
  });

  // 5. Till plot(s) (AoE up to Hoe tier)
  app.post('/api/farm/plots/till', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const body = plotTargetSchema.parse(req.body);
    return farmService.tillPlots(ctx, user.id, body, key);
  });

  // 6. Plant seed(s)
  app.post('/api/farm/plots/plant', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const schema = z
      .object({
        plotIndex: plotIndexSchema.optional(),
        plotIndices: z.array(plotIndexSchema).min(1).max(9).optional(),
        seedItemId: z.string().min(1).max(64),
        useFertilizer: z.boolean().optional(),
        fertilizerType: fertilizerSchema.optional(),
        farmOwnerId: z.string().uuid().optional(),
      })
      .refine((v) => v.plotIndex !== undefined || (v.plotIndices && v.plotIndices.length > 0), {
        message: 'plotIndex or plotIndices is required',
      });
    const body = schema.parse(req.body);
    return farmService.plantSeed(
      ctx,
      user.id,
      body.plotIndex,
      body.seedItemId,
      body.useFertilizer,
      body.farmOwnerId,
      {
        plotIndices: body.plotIndices,
        fertilizerType: body.fertilizerType as FertilizerType | undefined,
        idempotencyKey: key,
      },
    );
  });

  // 7. Fertilize plot(s)
  app.post('/api/farm/plots/fertilize', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const schema = z
      .object({
        plotIndex: plotIndexSchema.optional(),
        plotIndices: z.array(plotIndexSchema).min(1).max(9).optional(),
        fertilizerType: fertilizerSchema,
      })
      .refine((v) => v.plotIndex !== undefined || (v.plotIndices && v.plotIndices.length > 0), {
        message: 'plotIndex or plotIndices is required',
      });
    const body = schema.parse(req.body);
    return farmService.fertilizePlots(
      ctx,
      user.id,
      {
        plotIndex: body.plotIndex,
        plotIndices: body.plotIndices,
        fertilizerType: body.fertilizerType as FertilizerType,
      },
      key,
    );
  });

  // 8. Water plot(s) (AoE up to Watering Can tier; guests earn co-op Fame capped at 150/day)
  app.post('/api/farm/plots/water', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const schema = z
      .object({
        plotIndex: plotIndexSchema.optional(),
        plotIndices: z.array(plotIndexSchema).min(1).max(9).optional(),
        farmOwnerId: z.string().uuid().optional(),
      })
      .refine((v) => v.plotIndex !== undefined || (v.plotIndices && v.plotIndices.length > 0), {
        message: 'plotIndex or plotIndices is required',
      });
    const body = schema.parse(req.body);
    return farmService.waterPlot(ctx, user.id, body.plotIndex, body.farmOwnerId, {
      plotIndices: body.plotIndices,
      idempotencyKey: key,
    });
  });

  // 9. Harvest plot(s) (AoE up to Scythe tier; strictly owner-only)
  app.post('/api/farm/plots/harvest', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const schema = z
      .object({
        plotIndex: plotIndexSchema.optional(),
        plotIndices: z.array(plotIndexSchema).min(1).max(9).optional(),
        farmOwnerId: z.string().uuid().optional(),
      })
      .refine((v) => v.plotIndex !== undefined || (v.plotIndices && v.plotIndices.length > 0), {
        message: 'plotIndex or plotIndices is required',
      });
    const body = schema.parse(req.body);
    return farmService.harvestPlot(ctx, user.id, body.plotIndex, body.farmOwnerId, {
      plotIndices: body.plotIndices,
      idempotencyKey: key,
    });
  });

  // 10. Unlock Farm Sub-Zone
  app.post('/api/farm/zones/unlock', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z.object({ zoneId: subZoneSchema }).parse(req.body);
    return farmService.unlockFarmZone(ctx, user.id, body.zoneId as FarmSubZoneId, key);
  });

  // 11. Install / Remove Sprinkler on outdoor plot
  app.post('/api/farm/sprinklers/install', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z
      .object({
        plotIndex: plotIndexSchema,
        tier: z.union([z.literal(1), z.literal(2)]),
      })
      .parse(req.body);
    return farmService.installSprinkler(ctx, user.id, body.plotIndex, body.tier as SprinklerTier, key);
  });

  app.post('/api/farm/sprinklers/remove', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const body = z.object({ plotIndex: plotIndexSchema }).parse(req.body);
    return farmService.removeSprinkler(ctx, user.id, body.plotIndex, key);
  });

  // 11b. Watering Can Refill (Ancient Well / Lotus Pond) & 5-Step Beginner Tutorial Claim
  app.post('/api/farm/watering-can/refill', async (req) => {
    const user = requireUser(req);
    return farmService.refillWateringCan(ctx, user.id);
  });

  app.post('/api/farm/tutorial/claim', async (req) => {
    const user = requireUser(req);
    const body = z.object({ step: z.number().int().min(1).max(5) }).parse(req.body);
    return farmService.claimFarmTutorialStep(ctx, user.id, body.step);
  });

  // 12. Orchard Trees & Beehives (both unified /orchard/* and /beehives/* aliases)
  app.post('/api/farm/orchard/plant', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const body = z
      .object({
        slotIndex: z.number().int().min(0).max(15),
        kind: z.enum(['orchard', 'orchard_tree', 'beehive']).optional(),
        species: orchardSpeciesSchema.optional(),
      })
      .parse(req.body);
    const normalizedKind = body.kind === 'beehive' ? 'beehive' : 'orchard_tree';
    return farmService.plantOrchardOrBeehive(
      ctx,
      user.id,
      {
        kind: normalizedKind,
        slotIndex: body.slotIndex,
        species: body.species as OrchardTreeSpecies | undefined,
      },
      key,
    );
  });

  app.post('/api/farm/orchard/harvest', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const body = z
      .object({
        slotIndex: z.number().int().min(0).max(15),
        kind: z.enum(['orchard', 'orchard_tree', 'beehive']).optional(),
      })
      .parse(req.body);
    const normalizedKind = body.kind === 'beehive' ? 'beehive' : 'orchard_tree';
    return farmService.harvestOrchardOrBeehive(
      ctx,
      user.id,
      { kind: normalizedKind, slotIndex: body.slotIndex },
      key,
    );
  });

  app.post('/api/farm/orchard/remove', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const body = z
      .object({
        slotIndex: z.number().int().min(0).max(15),
        kind: z.enum(['orchard', 'orchard_tree', 'beehive']).optional(),
      })
      .parse(req.body);
    const normalizedKind = body.kind === 'beehive' ? 'beehive' : 'orchard_tree';
    return farmService.removeOrchardTree(
      ctx,
      user.id,
      { kind: normalizedKind, slotIndex: body.slotIndex },
      key,
    );
  });

  app.post('/api/farm/beehives/install', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const body = z.object({ slotIndex: z.number().int().min(0).max(3) }).parse(req.body);
    return farmService.plantOrchardOrBeehive(
      ctx,
      user.id,
      { kind: 'beehive', slotIndex: body.slotIndex },
      key,
    );
  });

  app.post('/api/farm/beehives/harvest', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const body = z.object({ slotIndex: z.number().int().min(0).max(3) }).parse(req.body);
    return farmService.harvestOrchardOrBeehive(
      ctx,
      user.id,
      { kind: 'beehive', slotIndex: body.slotIndex },
      key,
    );
  });

  // 13. Shop Buy (strict allowlist; max 500 per request)
  app.post('/api/farm/shop/buy', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const schema = z.object({
      itemId: z.string().min(1).max(64),
      quantity: z.number().int().positive().max(MAX_FARM_SHOP_QUANTITY),
    });
    const body = schema.parse(req.body);
    return farmService.buyShopItem(ctx, user.id, body.itemId, body.quantity, key);
  });

  // 14. Shop Sell Wholesale & Legacy Daily Contracts
  app.post('/api/farm/shop/sell', async (req) => {
    const user = requireUser(req);
    const schema = z.object({
      itemId: z.string().min(1).max(64),
      quantity: z.number().int().positive().max(MAX_FARM_SHOP_QUANTITY),
      quality: qualitySchema.optional(),
      contractId: z.string().max(64).optional(),
    });
    const body = schema.parse(req.body);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    return farmService.sellShopProduce(
      ctx,
      user.id,
      body.itemId,
      body.quantity,
      body.contractId,
      key,
      body.quality as CropQuality | undefined,
    );
  });

  // 15. Livestock: Feed, Pet (co-op allowed), Collect, Buy Direct
  app.post('/api/farm/animals/feed', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const body = z
      .object({
        animalId: z.string().uuid(),
        feedItemId: z.string().min(1).max(64),
      })
      .parse(req.body);
    return farmService.feedAnimal(ctx, user.id, body.animalId, body.feedItemId, key);
  });

  app.post('/api/farm/animals/pet', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const body = z
      .object({
        animalId: z.string().uuid(),
        farmOwnerId: z.string().uuid().optional(),
      })
      .parse(req.body);
    return farmService.petAnimal(ctx, user.id, body.animalId, body.farmOwnerId, key);
  });

  app.post('/api/farm/animals/collect', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const body = z.object({ animalId: z.string().uuid() }).parse(req.body);
    return farmService.collectAnimalProduce(ctx, user.id, body.animalId, key);
  });

  app.post('/api/farm/animals/buy', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z
      .object({
        animalType: animalTypeSchema,
        name: z.string().trim().max(32).optional(),
      })
      .parse(req.body);
    const cleanName = body.name ? sanitizeUserText(body.name, { maxLen: 32 }) : undefined;
    return farmService.buyAnimalDirect(
      ctx,
      user.id,
      body.animalType as AnimalType,
      key,
      cleanName || undefined,
    );
  });

  app.post('/api/farm/animals/sell', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z.object({ animalId: z.string().uuid() }).parse(req.body);
    return farmService.sellAnimal(ctx, user.id, body.animalId, key);
  });

  // 16. Aquaculture Pond: Stock, Feed, Harvest
  app.post('/api/farm/pond/stock', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const body = z.object({ fishSpecies: z.string().min(1).max(32) }).parse(req.body);
    return farmService.stockPondFish(ctx, user.id, body.fishSpecies, key);
  });

  app.post('/api/farm/pond/feed', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const body = z.object({ fishId: z.string().uuid() }).parse(req.body);
    return farmService.feedPondFish(ctx, user.id, body.fishId, key);
  });

  app.post('/api/farm/pond/harvest', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const body = z.object({ fishId: z.string().uuid() }).parse(req.body);
    return farmService.harvestPondFish(ctx, user.id, body.fishId, key);
  });

  // 17. Artisan Workshop: Start, Collect, Cancel
  app.post('/api/farm/artisan/start', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z
      .object({
        stationId: stationIdSchema.optional(),
        recipeId: z.string().min(1).max(64),
        quantity: z.number().int().min(1).max(10).optional(),
        quality: qualitySchema.optional(),
      })
      .parse(req.body);
    return farmService.startArtisanJob(
      ctx,
      user.id,
      {
        stationId: body.stationId as ArtisanStationId | undefined,
        recipeId: body.recipeId as ArtisanRecipeId,
        quantity: body.quantity,
        quality: body.quality as CropQuality | undefined,
      },
      key,
    );
  });

  app.post('/api/farm/artisan/collect', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z.object({ jobId: z.string().uuid() }).parse(req.body);
    return farmService.collectArtisanJob(ctx, user.id, body.jobId, key);
  });

  app.post('/api/farm/artisan/cancel', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z.object({ jobId: z.string().uuid() }).parse(req.body);
    return farmService.cancelArtisanJob(ctx, user.id, body.jobId, key);
  });

  // 18. Farm Order Board & Shipping Bin
  app.get('/api/farm/orders', async (req) => {
    const user = requireUser(req);
    return farmService.getDailyFarmOrders(ctx, user.id);
  });

  app.post('/api/farm/orders/fulfill', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z.object({ orderId: z.string().uuid() }).parse(req.body);
    return farmService.fulfillFarmOrder(ctx, user.id, body.orderId, key);
  });

  app.post('/api/farm/orders/reroll', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    return farmService.rerollFarmOrders(ctx, user.id, key);
  });

  app.post('/api/farm/shipping/ship', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z
      .object({
        items: z
          .array(
            z.object({
              itemId: z.string().min(1).max(64),
              quality: qualitySchema.optional(),
              quantity: z.number().int().min(1).max(MAX_FARM_SHOP_QUANTITY),
            }),
          )
          .min(1)
          .max(50),
      })
      .parse(req.body);
    return farmService.shipFarmProduce(
      ctx,
      user.id,
      body.items.map((i) => ({
        itemId: i.itemId,
        quantity: i.quantity,
        quality: i.quality as CropQuality | undefined,
      })),
      key,
    );
  });

  // 19. Tool & Facility Upgrades + Legacy Warehouse Upgrade
  app.post('/api/farm/upgrades/tool', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z.object({ toolId: toolIdSchema }).parse(req.body);
    return farmService.upgradeFarmTool(ctx, user.id, body.toolId as FarmToolId, key);
  });

  app.post('/api/farm/upgrades/facility', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z.object({ facilityId: facilityIdSchema }).parse(req.body);
    if (body.facilityId === 'silo') {
      return farmService.upgradeWarehouse(ctx, user.id, key);
    }
    return farmService.upgradeFarmFacility(
      ctx,
      user.id,
      body.facilityId as Exclude<FarmFacilityId, 'silo'>,
      key,
    );
  });

  app.post('/api/farm/warehouse/upgrade', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    return farmService.upgradeWarehouse(ctx, user.id, key);
  });

  // 20. Farm 3.0 Drivable Tractor: Unlock, Upgrade, Refuel & Atomic Row/Bed Sweep
  app.post('/api/farm/tractor/unlock', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    return farmService.unlockTractor(ctx, user.id, key);
  });

  app.post('/api/farm/tractor/upgrade', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    return farmService.upgradeTractor(ctx, user.id, key);
  });

  app.post('/api/farm/tractor/refuel', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z
      .object({
        source: z.enum(['fuel_item', 'coin']),
        quantity: z.number().int().min(1).max(500).optional(),
        units: z.number().int().min(1).max(500).optional(),
      })
      .parse(req.body);
    return farmService.refuelTractor(
      ctx,
      user.id,
      { source: body.source, quantity: body.quantity ?? body.units },
      key,
    );
  });

  app.post('/api/farm/tractor/sweep', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z
      .object({
        mode: tractorSweepModeSchema,
        plotIndices: z.array(plotIndexSchema).min(1).max(12),
        seedItemId: z.string().min(1).max(64).optional(),
        fertilizerType: fertilizerSchema.optional(),
      })
      .parse(req.body);
    return farmService.sweepTractor(
      ctx,
      user.id,
      {
        mode: body.mode as TractorSweepMode,
        plotIndices: body.plotIndices,
        seedItemId: body.seedItemId,
        fertilizerType: body.fertilizerType as FertilizerType | undefined,
      },
      key,
    );
  });

  // 21. Farm 3.0 Automation: Hireable Helpers & Smart AI Scarecrow
  app.post('/api/farm/helpers/hire', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z
      .object({
        helperId: helperIdSchema,
        useVoucher: z.boolean().optional(),
      })
      .parse(req.body);
    return farmService.hireFarmHelper(
      ctx,
      user.id,
      { helperId: body.helperId as FarmHelperId, useVoucher: body.useVoucher },
      key,
    );
  });

  app.post('/api/farm/helpers/renew', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z
      .object({
        helperId: helperIdSchema,
        useVoucher: z.boolean().optional(),
      })
      .parse(req.body);
    return farmService.renewFarmHelper(
      ctx,
      user.id,
      { helperId: body.helperId as FarmHelperId, useVoucher: body.useVoucher },
      key,
    );
  });

  app.post('/api/farm/helpers/upgrade', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z.object({ helperId: helperIdSchema }).parse(req.body);
    return farmService.upgradeFarmHelper(ctx, user.id, { helperId: body.helperId as FarmHelperId }, key);
  });

  app.post('/api/farm/helpers/assign', async (req) => {
    const user = requireUser(req);
    const key = optionalIdem(req.headers as Record<string, unknown>);
    const body = z
      .object({
        helperId: helperIdSchema,
        isActive: z.boolean().optional(),
        assignedScope: helperScopeSchema.optional(),
        replantSeedId: z.string().min(1).max(64).nullable().optional(),
      })
      .parse(req.body);
    return farmService.assignFarmHelper(
      ctx,
      user.id,
      {
        helperId: body.helperId as FarmHelperId,
        isActive: body.isActive,
        assignedScope: body.assignedScope as FarmHelperScope | undefined,
        replantSeedId: body.replantSeedId,
      },
      key,
    );
  });

  app.post('/api/farm/helpers/sync', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    return farmService.syncFarmHelpers(ctx, user.id, key);
  });

  app.post('/api/farm/helpers/dismiss-report', async (req) => {
    const user = requireUser(req);
    return farmService.dismissOfflineHelperReport(ctx, user.id);
  });

  // 22. Farm 3.0 Floating Market Wharf: Merchant Boats, Surge Sell, Supply Quotas & Shipments
  app.get('/api/farm/market', async (req) => {
    const user = requireUser(req);
    return farmService.getFloatingMarketState(ctx, user.id);
  });

  app.post('/api/farm/market/sell', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const lineSchema = z.object({
      itemId: z.string().min(1).max(64),
      quantity: z.number().int().min(1).max(MAX_FARM_SHOP_QUANTITY),
      quality: qualitySchema.optional(),
    });
    const body = z
      .object({
        boatId: merchantBoatIdSchema,
        items: z.array(lineSchema).min(1).max(50).optional(),
        itemId: z.string().min(1).max(64).optional(),
        quantity: z.number().int().min(1).max(MAX_FARM_SHOP_QUANTITY).optional(),
        quality: qualitySchema.optional(),
      })
      .refine(
        (v) => (v.items && v.items.length > 0) || (v.itemId !== undefined && v.quantity !== undefined),
        { message: 'items or (itemId, quantity) is required' },
      )
      .parse(req.body);

    const items =
      body.items && body.items.length > 0
        ? body.items.map((it) => ({
            itemId: it.itemId,
            quantity: it.quantity,
            quality: it.quality as CropQuality | undefined,
          }))
        : [
            {
              itemId: body.itemId!,
              quantity: body.quantity!,
              quality: body.quality as CropQuality | undefined,
            },
          ];

    return farmService.sellFloatingMarketProduce(
      ctx,
      user.id,
      { boatId: body.boatId as MerchantBoatId, items },
      key,
    );
  });

  app.post('/api/farm/market/buy', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z
      .object({
        boatId: merchantBoatIdSchema,
        itemId: z.string().min(1).max(64),
        quantity: z.number().int().min(1).max(50),
      })
      .parse(req.body);
    return farmService.buyFloatingMarketSupply(
      ctx,
      user.id,
      { boatId: body.boatId as MerchantBoatId, itemId: body.itemId, quantity: body.quantity },
      key,
    );
  });

  app.post('/api/farm/market/ship-order', async (req) => {
    const user = requireUser(req);
    const key = idem(req.headers as Record<string, unknown>);
    const body = z
      .object({
        boatId: merchantBoatIdSchema,
        orderId: z.string().min(1).max(128),
      })
      .parse(req.body);
    return farmService.fulfillFloatingMarketShipOrder(
      ctx,
      user.id,
      { boatId: body.boatId as MerchantBoatId, orderId: body.orderId },
      key,
    );
  });
}
