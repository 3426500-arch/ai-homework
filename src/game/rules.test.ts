import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addItemToInventory,
  applyDeathPenalty,
  applySwillFertilizer,
  calculateMoveSpeedMultiplier,
  canTeleportBetweenYamen,
  evaluateTheftPenalty,
  getCropProgress,
  getFoodHealAmount,
  getSwillPenalties,
  stepCooking,
  tickInventorySpoilage,
  validateCharacterName,
} from './rules';
import {
  activateSkill,
  applyIncomingPhysicalDamage,
  computeYangEmpowerBonus,
  createCombatant,
  resolveWeaponStrike,
  tickCombatantStatuses,
  tickSkillCooldowns,
} from './combatRules';
import { CROP_GROW_MS } from './data';
import type { CropPlotState, InventorySlot } from './types';

test('character name validation enforces 3-20 Hanzi only', () => {
  assert.equal(validateCharacterName('漢武俠').valid, true);
  assert.equal(validateCharacterName('長安城中一介布衣游俠').valid, true);
  assert.equal(validateCharacterName('劉徹').valid, false); // < 3
  assert.equal(validateCharacterName('漢武俠123').valid, false); // digits
  assert.equal(validateCharacterName('漢武_俠').valid, false); // symbol
  assert.equal(validateCharacterName('HanWu').valid, false); // Latin
});

test('swill penalties follow exact thresholds and keep highest tier per category', () => {
  assert.deepEqual(getSwillPenalties(50), {
    weaknessTier: 0,
    slowTier: 0,
    dizzy: false,
    dotPercentPer5Min: 0,
  });
  assert.deepEqual(getSwillPenalties(51), {
    weaknessTier: 1,
    slowTier: 0,
    dizzy: false,
    dotPercentPer5Min: 0,
  });
  assert.deepEqual(getSwillPenalties(250), {
    weaknessTier: 2,
    slowTier: 2,
    dizzy: false,
    dotPercentPer5Min: 0,
  });
  assert.deepEqual(getSwillPenalties(450), {
    weaknessTier: 2,
    slowTier: 2,
    dizzy: true,
    dotPercentPer5Min: 5,
  });
  assert.deepEqual(getSwillPenalties(950), {
    weaknessTier: 4,
    slowTier: 4,
    dizzy: true,
    dotPercentPer5Min: 10,
  });
});

test('inventory stacking reduces spoilage, rations never spoil, salt slows spoilage and boosts heal', () => {
  const empty: (InventorySlot | null)[] = Array(30).fill(null);
  let res = addItemToInventory(empty, 'raw_pork', 2, { spoilage: 40 });
  // Stack fresh raw pork on top -> spoilage drops
  res = addItemToInventory(res.inventory, 'raw_pork', 2);
  assert.equal(res.inventory[0]?.count, 4);
  assert.ok((res.inventory[0]?.spoilage ?? 100) < 40);

  // Rations never spoil
  res = addItemToInventory(res.inventory, 'ration', 5);
  const afterTick = tickInventorySpoilage(res.inventory, 500);
  assert.equal(afterTick.inventory[1]?.itemId, 'ration');
  assert.equal(afterTick.inventory[1]?.spoilage, 0);
  // Raw pork spoiled into swill!
  assert.equal(afterTick.newlySpoiledCount, 4);

  // Salted cooked food heals 35% more
  const unsaltedHeal = getFoodHealAmount({ itemId: 'cooked_beef', count: 1, spoilage: 0 });
  const saltedHeal = getFoodHealAmount({
    itemId: 'cooked_beef',
    count: 1,
    spoilage: 0,
    salted: true,
  });
  assert.ok(saltedHeal > unsaltedHeal);
});

test('cooking progresses with fire and degrades to swill if fire dies', () => {
  const heated = stepCooking(
    { fireTimeRemaining: 10, heatingProgress: 90, spoilageProgress: 0, degraded: false },
    1,
  );
  assert.equal(heated.finished, true);

  const cooled = stepCooking(
    { fireTimeRemaining: 0, heatingProgress: 5, spoilageProgress: 0, degraded: false },
    1,
  );
  assert.equal(cooled.heatingProgress, 0);
  assert.equal(cooled.degraded, true);

  const spoiled = stepCooking(
    { fireTimeRemaining: 0, heatingProgress: 0, spoilageProgress: 96, degraded: true },
    1,
  );
  assert.equal(spoiled.turnedToSwill, true);
});

test('crop theft law evaluates <=5, 6-20, and >20 execution tiers', () => {
  const minor = evaluateTheftPenalty(5);
  assert.equal(minor.verdict, 'warn_return');
  assert.equal(minor.fineCoins, 0);
  assert.equal(minor.executePlayer, false);

  const medium = evaluateTheftPenalty(10, 15);
  assert.equal(medium.verdict, 'fine_and_return');
  assert.equal(medium.fineCoins, 150);
  assert.equal(medium.executePlayer, false);

  const capital = evaluateTheftPenalty(21, 15);
  assert.equal(capital.verdict, 'execution');
  assert.equal(capital.executePlayer, true);
});

test('swill fertilizer accelerates crop growth by 1 minute per swill', () => {
  const now = 1_000_000_000;
  let plot: CropPlotState = {
    id: 'p1',
    x: 0,
    z: 0,
    cropItemId: 'crop_millet',
    cropName: '關中嘉禾',
    plantedAtMs: now - (CROP_GROW_MS - 120_000), // 2 mins remaining
    fertilizerBonusMs: 0,
    harvested: false,
  };
  assert.equal(getCropProgress(plot, now).mature, false);
  plot = applySwillFertilizer(plot, 2);
  assert.equal(getCropProgress(plot, now).mature, true);
});

test('movement speed decreases at low HP and while swimming', () => {
  const fullHpWalk = calculateMoveSpeedMultiplier({
    hp: 1000,
    isSwimming: false,
    isSprinting: false,
    slowTier: 0,
    hasYangSpeedBuff: false,
  });
  const lowHpWalk = calculateMoveSpeedMultiplier({
    hp: 100,
    isSwimming: false,
    isSprinting: false,
    slowTier: 0,
    hasYangSpeedBuff: false,
  });
  const swim = calculateMoveSpeedMultiplier({
    hp: 1000,
    isSwimming: true,
    isSprinting: false,
    slowTier: 0,
    hasYangSpeedBuff: false,
  });
  assert.ok(lowHpWalk < fullHpWalk);
  assert.ok(swim < fullHpWalk);
});

test('death penalty loses 50% coins and Yamen teleport checks unlock + cooldown', () => {
  assert.deepEqual(applyDeathPenalty(251), { newCoins: 126, lostCoins: 125 });

  assert.equal(
    canTeleportBetweenYamen({
      nearUnlockedYamenId: 'changan',
      targetRegionId: 'duling',
      unlockedRegions: ['changan', 'duling'],
      teleportCooldownSec: 0,
    }).ok,
    true,
  );
  assert.equal(
    canTeleportBetweenYamen({
      nearUnlockedYamenId: 'changan',
      targetRegionId: 'huaili',
      unlockedRegions: ['changan', 'duling'],
      teleportCooldownSec: 0,
    }).ok,
    false,
  );
  assert.equal(
    canTeleportBetweenYamen({
      nearUnlockedYamenId: 'changan',
      targetRegionId: 'duling',
      unlockedRegions: ['changan', 'duling'],
      teleportCooldownSec: 120,
    }).ok,
    false,
  );
});

test('7-element combat: Wood root + poison, Water drowning 7s delay, Fire burn + detonate', () => {
  const player = createCombatant('player', 1000);
  const enemy = createCombatant('bandit', 400);
  const cds = { normal: 0, power: 0, special: 0 };

  // Wood normal (root) -> primes weapon, triggers on strike
  const p1 = activateSkill({
    caster: player,
    element: 'wood',
    slot: 'normal',
    cooldowns: cds,
    isNight: false,
  });
  assert.equal(p1.primedSlot, 'normal');
  assert.equal(cds.normal, 0); // cooldown starts on strike!

  resolveWeaponStrike({
    attacker: player,
    target: enemy,
    baseDamage: 100,
    element: 'wood',
    primedSkill: p1.primedSlot,
    cooldowns: cds,
  });
  assert.equal(cds.normal, 5);
  assert.equal(enemy.hp, 300);

  // Wood power (poison on rooted target) -> 50% of missing HP (100 -> 50/sec)
  const p2 = activateSkill({
    caster: player,
    element: 'wood',
    slot: 'power',
    cooldowns: cds,
    isNight: false,
  });
  resolveWeaponStrike({
    attacker: player,
    target: enemy,
    baseDamage: 10,
    element: 'wood',
    primedSkill: p2.primedSlot,
    cooldowns: cds,
  });
  const hpBeforePoison = enemy.hp;
  tickCombatantStatuses(enemy, 1.05, false);
  assert.ok(enemy.hp < hpBeforePoison);

  // Water power drowning: 0 dmg during first 7 seconds, 20 dmg on 8th second
  const drownTarget = createCombatant('drown_dummy', 500);
  const cds2 = { normal: 0, power: 0, special: 0 };
  resolveWeaponStrike({
    attacker: player,
    target: drownTarget,
    baseDamage: 10,
    element: 'water',
    primedSkill: 'power',
    cooldowns: cds2,
  });
  const afterHitHp = drownTarget.hp;
  tickCombatantStatuses(drownTarget, 7.0, false);
  assert.equal(drownTarget.hp, afterHitHp);
  tickCombatantStatuses(drownTarget, 1.0, false);
  assert.equal(drownTarget.hp, afterHitHp - 20);

  // Fire burn + detonate clears both and deals 10% current HP
  const fireTarget = createCombatant('fire_dummy', 500);
  const cds3 = { normal: 0, power: 0, special: 0 };
  resolveWeaponStrike({
    attacker: player,
    target: fireTarget,
    baseDamage: 100,
    element: 'fire',
    primedSkill: 'normal',
    cooldowns: cds3,
  });
  const resDet = resolveWeaponStrike({
    attacker: player,
    target: fireTarget,
    baseDamage: 100,
    element: 'fire',
    primedSkill: 'power',
    cooldowns: cds3,
  });
  assert.equal(resDet.detonated, true);
  // 500 - 100 = 400 -> -100 = 300 -> -10% (30) = 270
  assert.equal(fireTarget.hp, 270);
});

test('7-element combat: Metal absorb, Earth reflect, Yin/Yang day-night HP cost, Yang empower formula', () => {
  const player = createCombatant('player', 1000);
  const cds = { normal: 0, power: 0, special: 0 };

  // Metal power absorb 3s -> adds to next hit, consumed even on miss
  activateSkill({ caster: player, element: 'metal', slot: 'power', cooldowns: cds, isNight: false });
  applyIncomingPhysicalDamage(player, 120);
  tickCombatantStatuses(player, 3.1, false);
  assert.equal(player.storedMetalAbsorbBonus, 120);
  // Miss consumes it
  resolveWeaponStrike({
    attacker: player,
    target: null,
    baseDamage: 100,
    element: 'metal',
    primedSkill: null,
    cooldowns: cds,
  });
  assert.equal(player.storedMetalAbsorbBonus, 0);

  // Earth reflect bounces physical hit back
  const defender = createCombatant('def', 1000);
  const attacker = createCombatant('atk', 500);
  const cdsDef = { normal: 0, power: 0, special: 0 };
  activateSkill({ caster: defender, element: 'earth', slot: 'special', cooldowns: cdsDef, isNight: false });
  const strike = resolveWeaponStrike({
    attacker,
    target: defender,
    baseDamage: 150,
    element: 'metal',
    primedSkill: null,
    cooldowns: { normal: 0, power: 0, special: 0 },
  });
  assert.equal(strike.damageDealt, 0);
  assert.equal(strike.reflectedDamage, 150);
  assert.equal(attacker.hp, 350);

  // Yin normal costs 5% at night vs 10% in daytime
  const pNight = createCombatant('pn', 1000);
  activateSkill({ caster: pNight, element: 'yin', slot: 'normal', cooldowns: { normal: 0, power: 0, special: 0 }, isNight: true });
  assert.equal(pNight.hp, 950);

  const pDay = createCombatant('pd', 1000);
  activateSkill({ caster: pDay, element: 'yin', slot: 'normal', cooldowns: { normal: 0, power: 0, special: 0 }, isNight: false });
  assert.equal(pDay.hp, 900);

  // Yang empower formula: >=50% -> 50% maxHp; <50% -> (hp/maxHp)*hp
  assert.equal(computeYangEmpowerBonus(600, 1000), 500);
  assert.equal(computeYangEmpowerBonus(500, 1000), 500);
  assert.equal(computeYangEmpowerBonus(400, 1000), 160); // 0.4 * 400

  // Cooldowns tick down smoothly
  const cdTick = { normal: 5, power: 15, special: 30 };
  tickSkillCooldowns(cdTick, 2);
  assert.deepEqual(cdTick, { normal: 3, power: 13, special: 28 });
});
