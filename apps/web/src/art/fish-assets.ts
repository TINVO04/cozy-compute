import { FISH } from '@cozy/game-data';

/** One source of truth for the illustrated fish used by UI, avatars and Phaser. */
export const FISH_3D_ASSETS: Record<string, string> = {
  swordfish: '/fish/swordfish-illustration.webp',
  guppy_rainbow: '/fish/guppy_rainbow-illustration.webp',
  golden_dragon_fish: '/fish/golden_dragon_fish-illustration.webp',
  killer_whale: '/fish/killer_whale-render.webp',
  humpback_whale: '/fish/humpback_whale-render.webp',
  blue_whale: '/fish/blue_whale-render.webp',
  great_white_shark: '/fish/great_white_shark-render.webp',
  manta_ray: '/fish/manta_ray-render.webp',
  giant_squid: '/fish/giant_squid-render.webp',
  crypto_whale: '/fish/crypto_whale-render.webp',
  abyssal_kraken: '/fish/abyssal_kraken-render.webp',
  rubber_duck_leviathan: '/fish/rubber_duck_leviathan-render.webp',
  landlord_pike: '/fish/landlord_pike-render.webp',
  soggy_boot: '/fish/soggy_boot-render.webp',
  anxious_minnow: '/fish/anxious_minnow-render.webp',
  office_carp: '/fish/office_carp-render.webp',
  clownfish: '/fish/clownfish-render.webp',
  seahorse: '/fish/seahorse-render.webp',
  tilapia: '/fish/tilapia-render.webp',
  chub: '/fish/chub-render.webp',
  crawfish: '/fish/crawfish-render.webp',
  pufferfish: '/fish/pufferfish-render.webp',
  flounder: '/fish/flounder-render.webp',
  blue_tang: '/fish/blue_tang-render.webp',
  flying_fish: '/fish/flying_fish-render.webp',
  bass_largemouth: '/fish/bass_largemouth-render.webp',
  flying_squid: '/fish/flying_squid-render.webp',
  disco_trout: '/fish/disco_trout-render.webp',
  axolotl: '/fish/axolotl-render.webp',
  tax_salmon: '/fish/tax_salmon-render.webp',
  golden_koi: '/fish/golden_koi-render.webp',
  betta_fighting: '/fish/betta_fighting-render.webp',
  piranha: '/fish/piranha-render.webp',
  snakehead: '/fish/snakehead-render.webp',
  lionfish: '/fish/lionfish-render.webp',
  barracuda: '/fish/barracuda-render.webp',
  anglerfish: '/fish/anglerfish-render.webp',
  moray_eel: '/fish/moray_eel-render.webp',
  pink_dolphin: '/fish/pink_dolphin-render.webp',
  dolphin_playful: '/fish/dolphin_playful-render.webp',
  hammerhead_shark: '/fish/hammerhead_shark-render.webp',
  tuna_giant: '/fish/tuna_giant-render.webp',
  philosopher_eel: '/fish/philosopher_eel-render.webp',
  electric_catfish: '/fish/electric_catfish-render.webp',
  office_carp_ceo: '/fish/office_carp_ceo-render.webp',
  pufferfish_gym: '/fish/pufferfish_gym-render.webp',
  catfish_noodle: '/fish/catfish_noodle-render.webp',
  disco_trout_diva: '/fish/disco_trout_diva-render.webp',
  swordfish_void: '/fish/swordfish_void-render.webp',
  golden_dragon_astral: '/fish/golden_dragon_astral-render.webp',
  koi_storm: '/fish/koi_storm-render.webp',
  electric_eel: '/fish/electric_eel-render.webp',
  kraken_eclipse: '/fish/kraken_eclipse-render.webp',
  arowana_dragon: '/fish/arowana_dragon-render.webp',
  sturgeon: '/fish/sturgeon-render.webp',
  catfish_giant: '/fish/catfish_giant-render.webp',
  alligator_gar: '/fish/alligator_gar-render.webp',
  sunfish_mola: '/fish/sunfish_mola-render.webp',
  cyber_koi: '/fish/cyber_koi-render.webp',
  phoenix_tetra: '/fish/phoenix_tetra-render.webp',
  ghost_shark: '/fish/ghost_shark-render.webp',
  beluga_whale: '/fish/beluga_whale-render.webp',
  narwhal: '/fish/narwhal-render.webp',
  kunpeng_divine_ray: '/fish/kunpeng_divine_ray-render.webp',
  xuanwu_divine_turtle: '/fish/xuanwu_divine_turtle-render.webp',
  baihu_divine_shark: '/fish/baihu_divine_shark-render.webp',
  seraph_divine_oarfish: '/fish/seraph_divine_oarfish-render.webp',
  qilin_divine_arowana: '/fish/qilin_divine_arowana-render.webp',
  ouroboros_eternal_wyrm: '/fish/ouroboros_eternal_wyrm-render.webp',
  nebula_eternal_whale: '/fish/nebula_eternal_whale-render.webp',
  nautilus_eternal_emperor: '/fish/nautilus_eternal_emperor-render.webp',
  phoenix_eternal_seadragon: '/fish/phoenix_eternal_seadragon-render.webp',
  behemoth_eternal_leviathan: '/fish/behemoth_eternal_leviathan-render.webp',
  climbing_perch_rain: '/fish/climbing_perch_rain-render.webp',
  mudskipper_zen: '/fish/mudskipper_zen-render.webp',
  silver_pomfret_coin: '/fish/silver_pomfret_coin-render.webp',
  goby_sleepy_sand: '/fish/goby_sleepy_sand-render.webp',
  mackerel_rush_hour: '/fish/mackerel_rush_hour-render.webp',
  red_snapper_lucky: '/fish/red_snapper_lucky-render.webp',
  climbing_gourami_tea: '/fish/climbing_gourami_tea-render.webp',
  spotted_scat_boba: '/fish/spotted_scat_boba-render.webp',
  needlefish_dart: '/fish/needlefish_dart-render.webp',
  mandarin_dragonet_silk: '/fish/mandarin_dragonet_silk-render.webp',
  mekong_barbel_king: '/fish/mekong_barbel_king-render.webp',
  moon_jelly_lantern: '/fish/moon_jelly_lantern-render.webp',
  flowerhorn_fengshui: '/fish/flowerhorn_fengshui-render.webp',
  sawfish_carpenter: '/fish/sawfish_carpenter-render.webp',
  jade_lotus_carp: '/fish/jade_lotus_carp-render.webp',
  whale_shark_starry: '/fish/whale_shark_starry-render.webp',
  coelacanth_timekeeper: '/fish/coelacanth_timekeeper-render.webp',
  giant_freshwater_stingray: '/fish/giant_freshwater_stingray-render.webp',
  imperial_oarfish_dragon: '/fish/imperial_oarfish_dragon-render.webp',
  bronze_drum_guardian_fish: '/fish/bronze_drum_guardian_fish-render.webp',
  clownfish_circus_master: '/fish/clownfish_circus_master-render.webp',
  snakehead_ironchef: '/fish/snakehead_ironchef-render.webp',
  axolotl_alchemist: '/fish/axolotl_alchemist-render.webp',
  anglerfish_neon_streamer: '/fish/anglerfish_neon_streamer-render.webp',
  sunfish_solar_emperor: '/fish/sunfish_solar_emperor-render.webp',
  manta_ray_celestial: '/fish/manta_ray_celestial-render.webp',
  arowana_crimson_sovereign: '/fish/arowana_crimson_sovereign-render.webp',
  narwhal_aurora_lance: '/fish/narwhal_aurora_lance-render.webp',
  beluga_lunar_sovereign: '/fish/beluga_lunar_sovereign-render.webp',
  alligator_gar_jade_titan: '/fish/alligator_gar_jade_titan-render.webp',
  zhuque_divine_betta: '/fish/zhuque_divine_betta-render.webp',
  qinglong_divine_sturgeon: '/fish/qinglong_divine_sturgeon-render.webp',
  yinglong_divine_leviathan: '/fish/yinglong_divine_leviathan-render.webp',
  bixi_divine_mosasaur: '/fish/bixi_divine_mosasaur-render.webp',
  tianhu_divine_kitsune_koi: '/fish/tianhu_divine_kitsune_koi-render.webp',
  chronos_eternal_manta: '/fish/chronos_eternal_manta-render.webp',
  singularity_eternal_angler: '/fish/singularity_eternal_angler-render.webp',
  astral_serpent_jormungandr: '/fish/astral_serpent_jormungandr-render.webp',
  primordial_lotus_jelly: '/fish/primordial_lotus_jelly-render.webp',
  genesis_crown_dragon_whale: '/fish/genesis_crown_dragon_whale-render.webp',
};
export const FISH_ASSET_ASPECTS: Record<string, number> = {
  swordfish: 693 / 808,
  guppy_rainbow: 764 / 808,
  golden_dragon_fish: 691 / 808,
  killer_whale: 587 / 768,
  humpback_whale: 440 / 768,
  blue_whale: 454 / 768,
  great_white_shark: 408 / 768,
  manta_ray: 599 / 768,
  giant_squid: 580 / 768,
  crypto_whale: 416 / 768,
  abyssal_kraken: 476 / 768,
  rubber_duck_leviathan: 768 / 655,
  landlord_pike: 402 / 768,
  soggy_boot: 721 / 768,
  anxious_minnow: 407 / 768,
  office_carp: 652 / 768,
  clownfish: 464 / 768,
  seahorse: 742 / 365,
  tilapia: 609 / 768,
  chub: 449 / 768,
  crawfish: 640 / 768,
  pufferfish: 583 / 768,
  flounder: 624 / 768,
  blue_tang: 561 / 768,
  flying_fish: 491 / 768,
  bass_largemouth: 471 / 768,
  flying_squid: 691 / 768,
  disco_trout: 386 / 768,
  axolotl: 421 / 768,
  tax_salmon: 387 / 768,
  golden_koi: 517 / 768,
  betta_fighting: 712 / 768,
  piranha: 659 / 768,
  snakehead: 323 / 768,
  lionfish: 733 / 768,
  barracuda: 392 / 768,
  anglerfish: 573 / 768,
  moray_eel: 435 / 768,
  pink_dolphin: 446 / 768,
  dolphin_playful: 599 / 768,
  hammerhead_shark: 476 / 768,
  tuna_giant: 497 / 768,
  philosopher_eel: 691 / 768,
  electric_catfish: 499 / 768,
  office_carp_ceo: 768 / 754,
  pufferfish_gym: 693 / 768,
  catfish_noodle: 626 / 768,
  disco_trout_diva: 673 / 768,
  swordfish_void: 576 / 768,
  golden_dragon_astral: 768 / 727,
  koi_storm: 697 / 768,
  electric_eel: 568 / 768,
  kraken_eclipse: 763 / 768,
  arowana_dragon: 381 / 768,
  sturgeon: 338 / 768,
  catfish_giant: 536 / 768,
  alligator_gar: 350 / 768,
  sunfish_mola: 768 / 690,
  cyber_koi: 536 / 768,
  phoenix_tetra: 688 / 768,
  ghost_shark: 452 / 768,
  beluga_whale: 401 / 768,
  narwhal: 582 / 768,
  kunpeng_divine_ray: 681 / 768,
  xuanwu_divine_turtle: 523 / 768,
  baihu_divine_shark: 437 / 768,
  seraph_divine_oarfish: 764 / 768,
  qilin_divine_arowana: 492 / 768,
  ouroboros_eternal_wyrm: 768 / 684,
  nebula_eternal_whale: 498 / 768,
  nautilus_eternal_emperor: 625 / 768,
  phoenix_eternal_seadragon: 633 / 768,
  behemoth_eternal_leviathan: 561 / 768,
  climbing_perch_rain: 489 / 768,
  mudskipper_zen: 513 / 768,
  silver_pomfret_coin: 549 / 768,
  goby_sleepy_sand: 356 / 768,
  mackerel_rush_hour: 269 / 768,
  red_snapper_lucky: 516 / 768,
  climbing_gourami_tea: 511 / 768,
  spotted_scat_boba: 647 / 768,
  needlefish_dart: 336 / 768,
  mandarin_dragonet_silk: 542 / 768,
  mekong_barbel_king: 533 / 768,
  moon_jelly_lantern: 768 / 665,
  flowerhorn_fengshui: 516 / 768,
  sawfish_carpenter: 341 / 768,
  jade_lotus_carp: 585 / 768,
  whale_shark_starry: 372 / 768,
  coelacanth_timekeeper: 395 / 768,
  giant_freshwater_stingray: 482 / 768,
  imperial_oarfish_dragon: 759 / 768,
  bronze_drum_guardian_fish: 391 / 768,
  clownfish_circus_master: 588 / 768,
  snakehead_ironchef: 509 / 768,
  axolotl_alchemist: 418 / 768,
  anglerfish_neon_streamer: 526 / 768,
  sunfish_solar_emperor: 768 / 666,
  manta_ray_celestial: 501 / 768,
  arowana_crimson_sovereign: 409 / 768,
  narwhal_aurora_lance: 372 / 768,
  beluga_lunar_sovereign: 425 / 768,
  alligator_gar_jade_titan: 331 / 768,
  zhuque_divine_betta: 661 / 768,
  qinglong_divine_sturgeon: 302 / 768,
  yinglong_divine_leviathan: 702 / 768,
  bixi_divine_mosasaur: 375 / 768,
  tianhu_divine_kitsune_koi: 583 / 768,
  chronos_eternal_manta: 628 / 768,
  singularity_eternal_angler: 611 / 768,
  astral_serpent_jormungandr: 695 / 768,
  primordial_lotus_jelly: 768 / 740,
  genesis_crown_dragon_whale: 466 / 768,
};

const images = new Map<string, HTMLImageElement>();
const pending = new Map<string, Promise<void>>();
const revisions = new Map<string, number>();
const listeners = new Set<() => void>();
let revision = 0;
let notifyScheduled = false;
const parents = new Map(FISH.filter((f) => f.variantOf).map((f) => [f.id, f.variantOf!]));

function scheduleNotifyFishArt() {
  if (notifyScheduled || listeners.size === 0) return;
  notifyScheduled = true;
  const flush = () => {
    notifyScheduled = false;
    listeners.forEach((listener) => listener());
  };
  if (typeof requestAnimationFrame === 'function') {
    requestAnimationFrame(flush);
  } else {
    queueMicrotask(flush);
  }
}

function artSpecies(speciesId: string): string {
  return FISH_3D_ASSETS[speciesId] ? speciesId : (parents.get(speciesId) ?? speciesId);
}

export function fishArtRevision(speciesId?: string): number {
  return speciesId ? (revisions.get(artSpecies(speciesId)) ?? 0) : revision;
}

export function subscribeFishArt(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function loadFishArt(speciesId: string): Promise<void> {
  speciesId = artSpecies(speciesId);
  const url = FISH_3D_ASSETS[speciesId];
  if (!url || images.has(speciesId) || typeof Image === 'undefined') return Promise.resolve();
  const existing = pending.get(speciesId);
  if (existing) return existing;
  const promise = new Promise<void>((resolve) => {
    const image = new Image();
    image.onload = () => {
      images.set(speciesId, image);
      revisions.set(speciesId, (revisions.get(speciesId) ?? 0) + 1);
      revision++;
      scheduleNotifyFishArt();
      resolve();
    };
    // A failed asset keeps its illustration fallback without a render/retry loop.
    image.onerror = () => {
      resolve();
    };
    image.src = url;
  });
  pending.set(speciesId, promise);
  return promise;
}

export function loadedFishArt(speciesId: string): HTMLImageElement | undefined {
  return images.get(artSpecies(speciesId));
}

export function preloadFishArt(): Promise<void[]> {
  return Promise.all(Object.keys(FISH_3D_ASSETS).map(loadFishArt));
}
