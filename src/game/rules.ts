import {
  CROP_GROW_MS,
  INVENTORY_SIZE,
  ITEMS,
  MAX_HP,
  MAX_STACK,
  RAW_TO_COOKED,
  REGIONS,
  TELEPORT_COOLDOWN_SEC,
} from './data';
import type { CropPlotState, InventorySlot, RegionId, RegionInfo } from './types';

/**
 * Validates character name: 3 to 20 Chinese characters (漢字) only, no special symbols/digits/Latin.
 */
export function validateCharacterName(name: string): { valid: boolean; error?: string } {
  const trimmed = name.trim();
  if (trimmed.length < 3) {
    return { valid: false, error: '姓名至少需三個漢字（3至20字）' };
  }
  if (trimmed.length > 20) {
    return { valid: false, error: '姓名不可超過二十個漢字' };
  }
  if (!/^[\u4e00-\u9fff]{3,20}$/.test(trimmed)) {
    return { valid: false, error: '僅能使用漢字，不可包含空格、數字或特殊符號' };
  }
  return { valid: true };
}

/**
 * Computes swill (餿水) holding penalties per Section 3 rules.
 * Same-category effects only keep the highest tier!
 */
export interface SwillPenalties {
  weaknessTier: number; // 0..4 (10%..40% attack dmg reduction)
  slowTier: number; // 0..4 (10%..40% move speed reduction)
  dizzy: boolean; // > 300
  dotPercentPer5Min: number; // 0, 5 (>400), or 10 (>900)
}

export function getSwillPenalties(swillCount: number): SwillPenalties {
  let weaknessTier = 0;
  if (swillCount > 700) weaknessTier = 4;
  else if (swillCount > 500) weaknessTier = 3;
  else if (swillCount > 150) weaknessTier = 2;
  else if (swillCount > 50) weaknessTier = 1;

  let slowTier = 0;
  if (swillCount > 800) slowTier = 4;
  else if (swillCount > 600) slowTier = 3;
  else if (swillCount > 200) slowTier = 2;
  else if (swillCount > 100) slowTier = 1;

  const dizzy = swillCount > 300;

  let dotPercentPer5Min = 0;
  if (swillCount > 900) dotPercentPer5Min = 10;
  else if (swillCount > 400) dotPercentPer5Min = 5;

  return { weaknessTier, slowTier, dizzy, dotPercentPer5Min };
}

/**
 * Counts total items of a specific itemId across the 30-slot inventory.
 */
export function countItemInInventory(
  inventory: (InventorySlot | null)[],
  itemId: string,
): number {
  let total = 0;
  for (const slot of inventory) {
    if (slot && slot.itemId === itemId) total += slot.count;
  }
  return total;
}

/**
 * Adds items into 30-slot inventory (max 999 per stack).
 * Stacking fresh food onto an existing matching stack reduces spoilage slightly!
 * Half-cooked degraded food cannot stack with fresh uncooked food.
 */
export function addItemToInventory(
  inventory: (InventorySlot | null)[],
  itemId: string,
  count: number,
  options?: { salted?: boolean; halfCooked?: boolean; spoilage?: number },
): { inventory: (InventorySlot | null)[]; remaining: number } {
  const next = inventory.map((s) => (s ? { ...s } : null));
  while (next.length < INVENTORY_SIZE) next.push(null);

  let remaining = count;
  const salted = Boolean(options?.salted);
  const halfCooked = Boolean(options?.halfCooked);
  const initSpoil = options?.spoilage ?? 0;

  // 1. Try stacking into existing slots (unless halfCooked)
  if (!halfCooked) {
    for (let i = 0; i < next.length && remaining > 0; i++) {
      const slot = next[i];
      if (
        slot &&
        slot.itemId === itemId &&
        !slot.halfCooked &&
        Boolean(slot.salted) === salted &&
        slot.count < MAX_STACK
      ) {
        const space = MAX_STACK - slot.count;
        const add = Math.min(space, remaining);
        slot.count += add;
        remaining -= add;
        // Fresh stacking reduces spoilage slightly
        if (slot.spoilage > 0) {
          slot.spoilage = Math.max(0, slot.spoilage - Math.min(10, add * 2.5));
        }
      }
    }
  }

  // 2. Put remaining into empty slots
  for (let i = 0; i < next.length && remaining > 0; i++) {
    if (next[i] === null) {
      const add = Math.min(MAX_STACK, remaining);
      next[i] = {
        itemId,
        count: add,
        spoilage: initSpoil,
        salted,
        halfCooked,
      };
      remaining -= add;
    }
  }

  return { inventory: next, remaining };
}

/**
 * Drops 1 item or entire stack from a backpack slot.
 */
export function dropFromSlot(
  inventory: (InventorySlot | null)[],
  slotIndex: number,
  dropAll: boolean,
): (InventorySlot | null)[] {
  const next = inventory.map((s) => (s ? { ...s } : null));
  const slot = next[slotIndex];
  if (!slot) return next;
  if (dropAll || slot.count <= 1) {
    next[slotIndex] = null;
  } else {
    slot.count -= 1;
  }
  return next;
}

/**
 * Advances food spoilage for all inventory slots over dt seconds.
 * Spoiled items convert into 餿水 (swill). Rations never spoil.
 * Salted foods spoil 45% slower.
 */
export function tickInventorySpoilage(
  inventory: (InventorySlot | null)[],
  dtSeconds: number,
): { inventory: (InventorySlot | null)[]; newlySpoiledCount: number } {
  let next = inventory.map((s) => (s ? { ...s } : null));
  let newlySpoiledCount = 0;

  for (let i = 0; i < next.length; i++) {
    const slot = next[i];
    if (!slot) continue;
    const def = ITEMS[slot.itemId];
    if (!def || !def.baseSpoilRate || def.baseSpoilRate <= 0) continue;

    let rate = def.baseSpoilRate;
    if (slot.salted) rate *= 0.55;
    if (slot.halfCooked) rate *= 1.8;

    slot.spoilage += rate * dtSeconds;
    if (slot.spoilage >= 100) {
      const spoiledQty = slot.count;
      next[i] = null;
      newlySpoiledCount += spoiledQty;
    }
  }

  if (newlySpoiledCount > 0) {
    const res = addItemToInventory(next, 'swill', newlySpoiledCount);
    next = res.inventory;
  }

  return { inventory: next, newlySpoiledCount };
}

/**
 * Computes food healing amount (salted food grants +35% extra healing).
 */
export function getFoodHealAmount(slot: InventorySlot): number {
  const def = ITEMS[slot.itemId];
  if (!def || !def.heal || def.heal <= 0) return 0;
  return slot.salted ? Math.round(def.heal * 1.35) : def.heal;
}

/**
 * Cooking step simulation.
 */
export function stepCooking(
  state: {
    fireTimeRemaining: number;
    heatingProgress: number;
    spoilageProgress: number;
    degraded: boolean;
  },
  dt: number,
): {
  fireTimeRemaining: number;
  heatingProgress: number;
  spoilageProgress: number;
  degraded: boolean;
  finished: boolean;
  turnedToSwill: boolean;
} {
  let { fireTimeRemaining, heatingProgress, spoilageProgress, degraded } = state;
  let finished = false;
  let turnedToSwill = false;

  if (fireTimeRemaining > 0) {
    fireTimeRemaining = Math.max(0, fireTimeRemaining - dt);
    heatingProgress = Math.min(100, heatingProgress + dt * 16); // ~6.25s of active fire to finish
    if (heatingProgress >= 100) {
      finished = true;
    }
  } else {
    // Fire out: heating drops; if heating reaches 0, degraded half-cooked spoilage bar rises
    if (heatingProgress > 0) {
      heatingProgress = Math.max(0, heatingProgress - dt * 12);
      if (heatingProgress === 0) {
        degraded = true;
      }
    } else if (degraded) {
      spoilageProgress = Math.min(100, spoilageProgress + dt * 8);
      if (spoilageProgress >= 100) {
        turnedToSwill = true;
      }
    }
  }

  return {
    fireTimeRemaining,
    heatingProgress,
    spoilageProgress,
    degraded,
    finished,
    turnedToSwill,
  };
}

export function getCookedItemId(rawItemId: string): string {
  return RAW_TO_COOKED[rawItemId] ?? 'cooked_chicken';
}

/**
 * Evaluates Han Dynasty law penalty for stealing crops when caught by farmers.
 * <= 5 items: return items, no fine, no execution.
 * 6..20 items: return items + pay shop-value fine.
 * > 20 items: return items + pay fine + execution (極刑).
 */
export function evaluateTheftPenalty(
  stolenCount: number,
  avgCropPrice = 16,
): {
  verdict: 'warn_return' | 'fine_and_return' | 'execution';
  fineCoins: number;
  executePlayer: boolean;
  summary: string;
} {
  if (stolenCount <= 5) {
    return {
      verdict: 'warn_return',
      fineCoins: 0,
      executePlayer: false,
      summary: `盜採 ${stolenCount} 件作物（未逾五件），已悉數歸還農人，免於追究。`,
    };
  }
  const fineCoins = stolenCount * avgCropPrice;
  if (stolenCount <= 20) {
    return {
      verdict: 'fine_and_return',
      fineCoins,
      executePlayer: false,
      summary: `盜採 ${stolenCount} 件作物（逾五件），須歸還所有作物並按市價賠償 ${fineCoins} 錢。`,
    };
  }
  return {
    verdict: 'execution',
    fineCoins,
    executePlayer: true,
    summary: `盜採 ${stolenCount} 件作物（逾二十件），依漢律解送官府判處極刑！`,
  };
}

/**
 * Checks whether a crop plot is mature based on real time + swill fertilizer bonus (+1 min per swill).
 */
export function getCropProgress(plot: CropPlotState, nowMs: number): {
  progress: number; // 0..1
  mature: boolean;
  remainingMinutes: number;
} {
  if (plot.harvested) return { progress: 0, mature: false, remainingMinutes: 120 };
  const elapsed = Math.max(0, nowMs - plot.plantedAtMs) + plot.fertilizerBonusMs;
  const progress = Math.min(1, elapsed / CROP_GROW_MS);
  const remainingMs = Math.max(0, CROP_GROW_MS - elapsed);
  return {
    progress,
    mature: progress >= 1,
    remainingMinutes: Math.ceil(remainingMs / 60000),
  };
}

/**
 * Applies 1 swill fertilizer (+1 real minute = 60,000ms) to a crop plot.
 */
export function applySwillFertilizer(plot: CropPlotState, swillCount = 1): CropPlotState {
  return {
    ...plot,
    fertilizerBonusMs: plot.fertilizerBonusMs + swillCount * 60_000,
  };
}

/**
 * Calculates movement speed multiplier based on HP ratio, swimming, slow tier, and Yang speed buff.
 * Spec: Lower HP makes movement speed slower; swimming slows movement; same-category slow takes highest tier.
 */
export function calculateMoveSpeedMultiplier(params: {
  hp: number;
  maxHp?: number;
  isSwimming: boolean;
  isSprinting: boolean;
  slowTier: number; // 0..4
  hasYangSpeedBuff: boolean;
}): number {
  const maxHp = params.maxHp ?? MAX_HP;
  const hpRatio = Math.max(0, Math.min(1, params.hp / maxHp));
  // Full HP = 1.0, near 0 HP = 0.65
  const hpFactor = 0.65 + 0.35 * hpRatio;
  const sprintFactor = params.isSprinting && !params.isSwimming ? 1.55 : 1.0;
  const swimFactor = params.isSwimming ? 0.52 : 1.0;
  const slowFactor = Math.max(0.4, 1 - params.slowTier * 0.1);
  const yangFactor = params.hasYangSpeedBuff ? 1.2 : 1.0;

  return hpFactor * sprintFactor * swimFactor * slowFactor * yangFactor;
}

/**
 * Death penalty: lose 50% of coins, keep all inventory items, respawn at Chang'an home.
 */
export function applyDeathPenalty(coins: number): { newCoins: number; lostCoins: number } {
  const lostCoins = Math.floor(coins * 0.5);
  return { newCoins: coins - lostCoins, lostCoins };
}

/**
 * Finds which Han county (縣) a world coordinate (x, z) belongs to.
 */
export function getRegionAtPosition(x: number, z: number): RegionInfo {
  for (const r of REGIONS) {
    if (x >= r.bounds.minX && x <= r.bounds.maxX && z >= r.bounds.minZ && z <= r.bounds.maxZ) {
      return r;
    }
  }
  // Nearest region center fallback
  let best = REGIONS[0];
  let bestDist = Infinity;
  for (const r of REGIONS) {
    const dx = x - r.center[0];
    const dz = z - r.center[1];
    const d = dx * dx + dz * dz;
    if (d < bestDist) {
      bestDist = d;
      best = r;
    }
  }
  return best;
}

/**
 * Validates teleport between unlocked Yamen offices with 5-minute cooldown.
 */
export function canTeleportBetweenYamen(params: {
  nearUnlockedYamenId: RegionId | null;
  targetRegionId: RegionId;
  unlockedRegions: RegionId[];
  teleportCooldownSec: number;
}): { ok: boolean; reason?: string; nextCooldown?: number } {
  if (!params.nearUnlockedYamenId) {
    return { ok: false, reason: '必須身處已解鎖的官府附近才可發動傳送' };
  }
  if (!params.unlockedRegions.includes(params.targetRegionId)) {
    return { ok: false, reason: '目標官府尚未解鎖，請先親身到訪' };
  }
  if (params.nearUnlockedYamenId === params.targetRegionId) {
    return { ok: false, reason: '你已身處此縣官府' };
  }
  if (params.teleportCooldownSec > 0) {
    return {
      ok: false,
      reason: `官府傳送冷卻中（尚餘 ${Math.ceil(params.teleportCooldownSec)} 秒）`,
    };
  }
  return { ok: true, nextCooldown: TELEPORT_COOLDOWN_SEC };
}

/**
 * Generates an 8-digit player UID.
 */
export function generateUid(): string {
  return String(Math.floor(10000000 + Math.random() * 90000000));
}

/**
 * Checks if a timeOfDay (0..24h) is considered night (19:00..05:00).
 */
export function isNightHour(timeOfDay: number): boolean {
  const h = ((timeOfDay % 24) + 24) % 24;
  return h >= 19 || h < 5;
}
