import { ELEMENTS, SKILL_COOLDOWNS } from './data';
import type { ElementType, SkillSlot, StatusEffect } from './types';

export interface CombatantState {
  id: string;
  hp: number;
  maxHp: number;
  effects: StatusEffect[];
  storedMetalAbsorbBonus: number; // Next single hit bonus damage
  fireLastTargetId: string | null;
  fireRampMultiplier: number; // 1, 2, 4, 8
}

export function createCombatant(id: string, maxHp: number): CombatantState {
  return {
    id,
    hp: maxHp,
    maxHp,
    effects: [],
    storedMetalAbsorbBonus: 0,
    fireLastTargetId: null,
    fireRampMultiplier: 1,
  };
}

/**
 * Adds or refreshes a status effect. Same effect type keeps highest tier & longest duration.
 */
export function applyStatusEffect(
  combatant: CombatantState,
  effect: StatusEffect,
): void {
  const existingIdx = combatant.effects.findIndex((e) => e.type === effect.type);
  if (existingIdx >= 0) {
    const existing = combatant.effects[existingIdx];
    if (effect.tier >= existing.tier) {
      combatant.effects[existingIdx] = {
        ...effect,
        remaining: Math.max(existing.remaining, effect.remaining),
      };
    }
  } else {
    combatant.effects.push({ ...effect });
  }
}

export function hasStatus(combatant: CombatantState, type: StatusEffect['type']): StatusEffect | undefined {
  return combatant.effects.find((e) => e.type === type && e.remaining > 0);
}

export function removeStatus(combatant: CombatantState, type: StatusEffect['type']): void {
  combatant.effects = combatant.effects.filter((e) => e.type !== type);
}

/**
 * Computes highest slow tier across statuses + optional swill slow tier.
 */
export function getEffectiveSlowTier(combatant: CombatantState, swillSlowTier = 0): number {
  const statusSlow = combatant.effects
    .filter((e) => e.type === 'slow' && e.remaining > 0)
    .reduce((max, e) => Math.max(max, e.tier), 0);
  return Math.max(statusSlow, swillSlowTier);
}

/**
 * Computes player outgoing damage multiplier (metal_atk +10%, yang_atk +80%, yin_reckless +20%, weakness -10%..-40%).
 */
export function getOutgoingDamageMultiplier(
  attacker: CombatantState,
  swillWeaknessTier = 0,
): number {
  let mult = 1.0;
  if (hasStatus(attacker, 'metal_atk')) mult += 0.1;
  if (hasStatus(attacker, 'yang_atk')) mult += 0.8;
  if (hasStatus(attacker, 'yin_reckless')) mult += 0.2;
  const weaknessPenalty = Math.min(0.4, swillWeaknessTier * 0.1);
  mult *= 1 - weaknessPenalty;
  return Math.max(0.1, mult);
}

/**
 * Computes Yang Special (增幅) extra damage per exact spec formula:
 * - If target hp / maxHp >= 0.5 => extra = 0.5 * maxHp
 * - Else => extra = (hp / maxHp) * hp
 */
export function computeYangEmpowerBonus(targetHp: number, targetMaxHp: number): number {
  if (targetMaxHp <= 0 || targetHp <= 0) return 0;
  const ratio = targetHp / targetMaxHp;
  if (ratio >= 0.5) {
    return targetMaxHp * 0.5;
  }
  return ratio * targetHp;
}

/**
 * Casts an instant (non-hit) skill OR primes a weapon-hit skill.
 * Returns whether cooldown starts immediately and any combat log message.
 */
export function activateSkill(params: {
  caster: CombatantState;
  element: ElementType;
  slot: SkillSlot;
  cooldowns: Record<SkillSlot, number>;
  isNight: boolean;
}): {
  startedCooldown: boolean;
  primedSlot: SkillSlot | null;
  log: string;
} {
  const { caster, element, slot, cooldowns, isNight } = params;
  if (cooldowns[slot] > 0) {
    return { startedCooldown: false, primedSlot: null, log: '技能冷卻中' };
  }

  const skillMeta = ELEMENTS[element].skills[slot];
  if (skillMeta.requiresHit) {
    return {
      startedCooldown: false,
      primedSlot: slot,
      log: `武器已附著【${ELEMENTS[element].name}・${skillMeta.name}】，下次攻擊觸發`,
    };
  }

  // Instant self/aura skill -> trigger now & start cooldown
  cooldowns[slot] = SKILL_COOLDOWNS[slot];

  switch (`${element}_${slot}`) {
    case 'metal_normal':
      applyStatusEffect(caster, { type: 'metal_atk', tier: 1, remaining: 20 });
      return { startedCooldown: true, primedSlot: null, log: '銳金加持：傷害提升10%（20秒）' };

    case 'metal_power':
      applyStatusEffect(caster, { type: 'metal_absorb', tier: 1, remaining: 3, value: 0 });
      return { startedCooldown: true, primedSlot: null, log: '蓄勢反刃：開始累積3秒所受傷害' };

    case 'metal_special':
      applyStatusEffect(caster, { type: 'metal_aura', tier: 1, remaining: 10, elapsed: 0 });
      return { startedCooldown: true, primedSlot: null, log: '劍氣凌霄：近身1公尺內敵人持續受重創（10秒）' };

    case 'wood_special': {
      const missing = Math.max(0, caster.maxHp - caster.hp);
      const heal = Math.round(missing * 0.5);
      caster.hp = Math.min(caster.maxHp, caster.hp + heal);
      return { startedCooldown: true, primedSlot: null, log: `生機回春：回復 ${heal} 點生命值` };
    }

    case 'fire_special':
      caster.fireLastTargetId = null;
      caster.fireRampMultiplier = 1;
      applyStatusEffect(caster, { type: 'fire_ramp', tier: 1, remaining: 10 });
      return { startedCooldown: true, primedSlot: null, log: '連炎疊勢：10秒內連擊同一目標傷害倍增（最高8倍）' };

    case 'earth_normal':
      applyStatusEffect(caster, { type: 'earth_dr', tier: 1, remaining: 5 });
      return { startedCooldown: true, primedSlot: null, log: '厚土護身：獲得60%減傷（5秒）' };

    case 'earth_power':
      applyStatusEffect(caster, { type: 'earth_immune', tier: 1, remaining: 30 });
      return { startedCooldown: true, primedSlot: null, log: '坤元辟邪：30秒內70%機率免疫異常傷害' };

    case 'earth_special':
      applyStatusEffect(caster, { type: 'earth_reflect', tier: 1, remaining: 20 });
      return { startedCooldown: true, primedSlot: null, log: '不動反震：20秒內反彈一次性物理傷害' };

    case 'yin_normal': {
      const costRatio = isNight ? 0.05 : 0.1;
      const cost = Math.max(1, Math.round(caster.hp * costRatio));
      caster.hp = Math.max(1, caster.hp - cost);
      applyStatusEffect(caster, { type: 'yin_dr', tier: 1, remaining: 40 });
      return {
        startedCooldown: true,
        primedSlot: null,
        log: `幽冥護盾：消耗 ${cost} 血量，獲80%減傷（40秒）`,
      };
    }

    case 'yin_power':
      applyStatusEffect(caster, { type: 'yin_reckless', tier: 1, remaining: 10, value: 0 });
      return { startedCooldown: true, primedSlot: null, log: '孤注陰冥：10秒免疫且增傷20%，結束後雙倍返還所受傷害' };

    case 'yin_special':
      applyStatusEffect(caster, { type: 'yin_decoy', tier: 1, remaining: 10 });
      return { startedCooldown: true, primedSlot: null, log: '離魂殘影：本體留影原地，10秒內敵軍無法察覺' };

    case 'yang_normal': {
      const costRatio = isNight ? 0.1 : 0.05;
      const cost = Math.max(1, Math.round(caster.hp * costRatio));
      caster.hp = Math.max(1, caster.hp - cost);
      applyStatusEffect(caster, { type: 'yang_atk', tier: 1, remaining: 40 });
      return {
        startedCooldown: true,
        primedSlot: null,
        log: `烈陽焚血：消耗 ${cost} 血量，獲80%增傷（40秒）`,
      };
    }

    case 'yang_power':
      applyStatusEffect(caster, { type: 'yang_speed', tier: 1, remaining: 10 });
      return { startedCooldown: true, primedSlot: null, log: '逐日疾步：移速提升20%（10秒）' };

    case 'yang_special':
      applyStatusEffect(caster, { type: 'yang_empower', tier: 1, remaining: 10 });
      return { startedCooldown: true, primedSlot: null, log: '天陽增幅：10秒內攻擊附帶目標血量比例重創' };

    default:
      return { startedCooldown: false, primedSlot: null, log: '' };
  }
}

/**
 * Resolves a weapon attack from attacker onto target (or empty air if target === null).
 * Consumes metal absorb bonus even on miss; triggers primed weapon-hit elemental skill and starts its cooldown.
 */
export function resolveWeaponStrike(params: {
  attacker: CombatantState;
  target: CombatantState | null;
  baseDamage: number;
  element: ElementType;
  primedSkill: SkillSlot | null;
  cooldowns: Record<SkillSlot, number>;
  swillWeaknessTier?: number;
  rng?: () => number;
}): {
  damageDealt: number;
  reflectedDamage: number;
  triggeredEffect: string | null;
  detonated: boolean;
} {
  const {
    attacker,
    target,
    baseDamage,
    element,
    primedSkill,
    cooldowns,
    swillWeaknessTier = 0,
    rng = Math.random,
  } = params;

  // Metal power bonus is consumed on next single attack, hit or miss!
  const metalBonus = attacker.storedMetalAbsorbBonus;
  attacker.storedMetalAbsorbBonus = 0;

  // Primed skill enters cooldown once the attack is unleashed
  if (primedSkill) {
    cooldowns[primedSkill] = SKILL_COOLDOWNS[primedSkill];
  }

  if (!target) {
    return { damageDealt: 0, reflectedDamage: 0, triggeredEffect: null, detonated: false };
  }

  let dmg = baseDamage * getOutgoingDamageMultiplier(attacker, swillWeaknessTier) + metalBonus;

  // Fire special: consecutive attacks on same target double damage up to 8x
  if (hasStatus(attacker, 'fire_ramp')) {
    if (attacker.fireLastTargetId === target.id) {
      attacker.fireRampMultiplier = Math.min(8, attacker.fireRampMultiplier * 2);
    } else {
      attacker.fireLastTargetId = target.id;
      attacker.fireRampMultiplier = 1;
    }
    dmg *= attacker.fireRampMultiplier;
  }

  // Yang special: extra damage based on target HP ratio
  if (hasStatus(attacker, 'yang_empower')) {
    dmg += computeYangEmpowerBonus(target.hp, target.maxHp);
  }

  // Apply target defense & reflection
  const incoming = applyIncomingPhysicalDamage(target, dmg, rng);
  let triggeredEffect: string | null = null;
  let detonated = false;

  // Apply primed elemental hit effects
  if (primedSkill) {
    const immune = hasStatus(target, 'earth_immune') && rng() < 0.7;
    if (!immune) {
      const key = `${element}_${primedSkill}`;
      if (key === 'wood_normal') {
        applyStatusEffect(target, { type: 'wood_root', tier: 1, remaining: 10 });
        triggeredEffect = '束縛';
      } else if (key === 'wood_power') {
        if (hasStatus(target, 'wood_root')) {
          applyStatusEffect(target, { type: 'wood_poison', tier: 1, remaining: 10, elapsed: 0 });
          triggeredEffect = '中毒';
        }
      } else if (key === 'water_normal') {
        applyStatusEffect(target, { type: 'slow', tier: 1, remaining: 15 });
        triggeredEffect = '緩速I';
      } else if (key === 'water_power') {
        applyStatusEffect(target, { type: 'slow', tier: 3, remaining: 20 });
        applyStatusEffect(target, { type: 'water_drown', tier: 1, remaining: 20, elapsed: 0 });
        triggeredEffect = '溺水';
      } else if (key === 'water_special') {
        applyStatusEffect(target, { type: 'water_freeze', tier: 1, remaining: 20 });
        triggeredEffect = '冰凍';
      } else if (key === 'fire_normal') {
        applyStatusEffect(target, { type: 'fire_burn', tier: 1, remaining: 10, elapsed: 0 });
        triggeredEffect = '燃燒';
      } else if (key === 'fire_power') {
        if (hasStatus(target, 'fire_burn')) {
          removeStatus(target, 'fire_burn');
          removeStatus(target, 'fire_detonate');
          const burst = Math.max(1, Math.round(target.hp * 0.1));
          target.hp = Math.max(0, target.hp - burst);
          detonated = true;
          triggeredEffect = `引爆 -${burst}`;
        } else {
          applyStatusEffect(target, { type: 'fire_detonate', tier: 1, remaining: 30 });
          triggeredEffect = '引爆標記';
        }
      }
    } else {
      triggeredEffect = '免疫';
    }
  }

  // Also check if target already had detonate and just received burn!
  if (
    !detonated &&
    hasStatus(target, 'fire_burn') &&
    hasStatus(target, 'fire_detonate') &&
    !(hasStatus(target, 'earth_immune') && rng() < 0.7)
  ) {
    removeStatus(target, 'fire_burn');
    removeStatus(target, 'fire_detonate');
    const burst = Math.max(1, Math.round(target.hp * 0.1));
    target.hp = Math.max(0, target.hp - burst);
    detonated = true;
    triggeredEffect = `引爆 -${burst}`;
  }

  if (incoming.reflectedDamage > 0) {
    attacker.hp = Math.max(0, attacker.hp - incoming.reflectedDamage);
  }

  return {
    damageDealt: incoming.actualDamage,
    reflectedDamage: incoming.reflectedDamage,
    triggeredEffect,
    detonated,
  };
}

/**
 * Applies physical damage to a defender, respecting decoy, earth reflect, earth DR, yin DR, yin reckless, and metal absorb.
 */
export function applyIncomingPhysicalDamage(
  defender: CombatantState,
  rawDamage: number,
  _rng: () => number = Math.random,
): { actualDamage: number; reflectedDamage: number } {
  if (rawDamage <= 0) return { actualDamage: 0, reflectedDamage: 0 };

  // Yin special decoy: player cannot take damage
  if (hasStatus(defender, 'yin_decoy')) {
    return { actualDamage: 0, reflectedDamage: 0 };
  }

  // Earth special: reflect single-hit physical damage
  if (hasStatus(defender, 'earth_reflect')) {
    return { actualDamage: 0, reflectedDamage: Math.round(rawDamage) };
  }

  // Yin power: immune for 10s, accumulates damage to rebound x2 at expiration
  const yinReckless = hasStatus(defender, 'yin_reckless');
  if (yinReckless) {
    yinReckless.value = (yinReckless.value ?? 0) + rawDamage;
    return { actualDamage: 0, reflectedDamage: 0 };
  }

  // Damage reduction: highest of earth_dr (60%) or yin_dr (80%)
  let dr = 0;
  if (hasStatus(defender, 'earth_dr')) dr = Math.max(dr, 0.6);
  if (hasStatus(defender, 'yin_dr')) dr = Math.max(dr, 0.8);

  const actualDamage = Math.max(1, Math.round(rawDamage * (1 - dr)));
  defender.hp = Math.max(0, defender.hp - actualDamage);

  // Metal power: accumulate damage taken over 3s
  const metalAbsorb = hasStatus(defender, 'metal_absorb');
  if (metalAbsorb) {
    metalAbsorb.value = (metalAbsorb.value ?? 0) + actualDamage;
  }

  return { actualDamage, reflectedDamage: 0 };
}

/**
 * Ticks combatant status effects over dt seconds (burning, poison, drowning, metal absorb end, yin reckless rebound).
 */
export function tickCombatantStatuses(
  combatant: CombatantState,
  dt: number,
  isInWater: boolean,
  rng: () => number = Math.random,
): { dotDamage: number; reboundDamage: number } {
  let dotDamage = 0;
  let reboundDamage = 0;

  if (isInWater) {
    removeStatus(combatant, 'fire_burn');
  }

  const nextEffects: StatusEffect[] = [];

  for (const eff of combatant.effects) {
    const prevElapsed = eff.elapsed ?? 0;
    const newElapsed = prevElapsed + dt;
    const prevSec = Math.floor(prevElapsed);
    const newSec = Math.floor(newElapsed);
    const ticks = newSec - prevSec;

    eff.elapsed = newElapsed;
    eff.remaining -= dt;

    if (ticks > 0 && combatant.hp > 0) {
      const immune = hasStatus(combatant, 'earth_immune') && rng() < 0.7;

      if (eff.type === 'fire_burn' && !immune) {
        const d = 2 * ticks;
        combatant.hp = Math.max(0, combatant.hp - d);
        dotDamage += d;
      } else if (eff.type === 'wood_poison' && !immune) {
        for (let t = 0; t < ticks; t++) {
          const missing = Math.max(0, combatant.maxHp - combatant.hp);
          const d = Math.max(5, Math.round(missing * 0.5));
          combatant.hp = Math.max(0, combatant.hp - d);
          dotDamage += d;
        }
      } else if (eff.type === 'water_drown' && !immune) {
        // First 7 seconds deal 0 damage; starting from 8th second deal 20 dmg/sec
        for (let s = prevSec + 1; s <= newSec; s++) {
          if (s >= 8) {
            combatant.hp = Math.max(0, combatant.hp - 20);
            dotDamage += 20;
          }
        }
      }
    }

    if (eff.remaining <= 0) {
      if (eff.type === 'metal_absorb') {
        combatant.storedMetalAbsorbBonus += Math.round(eff.value ?? 0);
      } else if (eff.type === 'yin_reckless') {
        const rebound = Math.round((eff.value ?? 0) * 2);
        if (rebound > 0) {
          combatant.hp = Math.max(0, combatant.hp - rebound);
          reboundDamage += rebound;
        }
      }
    } else {
      nextEffects.push(eff);
    }
  }

  combatant.effects = nextEffects;
  return { dotDamage, reboundDamage };
}

/**
 * Ticks skill cooldowns regardless of current element.
 */
export function tickSkillCooldowns(
  cooldowns: Record<SkillSlot, number>,
  dt: number,
): void {
  cooldowns.normal = Math.max(0, cooldowns.normal - dt);
  cooldowns.power = Math.max(0, cooldowns.power - dt);
  cooldowns.special = Math.max(0, cooldowns.special - dt);
}
