export type GameScreen = 'title' | 'intro' | 'playing' | 'paused' | 'dead';

export type Gender = '男' | '女';

export type ElementType = 'metal' | 'wood' | 'water' | 'fire' | 'earth' | 'yin' | 'yang';

export type SkillSlot = 'normal' | 'power' | 'special';

export type SceneZone = 'overworld' | 'weiyang_interior' | 'changle_interior' | 'test_world';

export type RegionId = 'baling' | 'changan' | 'duling' | 'huaili' | 'weicheng';

export type ItemCategory = 'weapon' | 'raw_food' | 'cooked_food' | 'half_cooked' | 'ration' | 'material' | 'seasoning' | 'swill' | 'special' | 'crop';

export interface ItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  description: string;
  heal?: number;
  baseSpoilRate?: number; // spoilage % per real second
  price?: number;
  weaponType?: 'sword' | 'bow';
  baseDamage?: number;
  buildStructureId?: string;
  testWorldOnly?: boolean;
  color: string;
  icon: string;
}

export interface InventorySlot {
  itemId: string;
  count: number; // 1..999
  spoilage: number; // 0..100 (at 100 converts to swill)
  salted?: boolean;
  halfCooked?: boolean; // cannot stack with uncooked food when heating hits 0
  heatingProgress?: number; // 0..100 for half-cooked
}

export interface KeyBindings {
  forward: string;
  left: string;
  backward: string;
  right: string;
  sprint: string;
  jump: string;
  climb: string;
  interact: string;
  backpack: string;
  map: string;
  menu: string;
  elementWheel: string;
  quests: string;
  attack: string;
  skillNormal: string;
  skillPower: string;
  skillSpecial: string;
  hotbarCycle: string;
}

export interface AudioSettings {
  bgmVolume: number; // 0..1
  creatureVolume: number; // 0..1
  dialogueVolume: number; // 0..1
}

export interface GraphicsSettings {
  waterClarity: 'low' | 'medium' | 'high';
  foliageDetail: 'low' | 'medium' | 'high';
  cloudsEnabled: boolean;
  fpsLimit: 30 | 60 | 120;
  viewDistance: number; // 80..220
  shadowQuality: 'off' | 'low' | 'high';
}

export interface FriendEntry {
  uid: string;
  name: string;
  online: boolean;
  region: string;
}

export interface StatusEffect {
  type:
    | 'weakness'
    | 'slow'
    | 'dizzy'
    | 'swill_dot'
    | 'metal_atk'
    | 'metal_absorb'
    | 'metal_aura'
    | 'wood_root'
    | 'wood_poison'
    | 'water_drown'
    | 'water_freeze'
    | 'fire_burn'
    | 'fire_detonate'
    | 'fire_ramp'
    | 'earth_dr'
    | 'earth_immune'
    | 'earth_reflect'
    | 'yin_dr'
    | 'yin_reckless'
    | 'yin_decoy'
    | 'yang_atk'
    | 'yang_speed'
    | 'yang_empower';
  tier: number;
  remaining: number; // seconds
  elapsed?: number;
  value?: number; // e.g., absorbed damage or stack count
  targetId?: string;
}

export interface QuestObjective {
  id: string;
  text: string;
  done: boolean;
  targetPos: [number, number, number];
  targetZone: SceneZone;
}

export interface QuestDef {
  id: string;
  type: 'main' | 'side';
  chapter: number; // 0 = prologue, 1..3 = chapters
  section?: number; // for side quests
  title: string;
  summary: string;
  triggerHint: string;
  npcName: string;
  status: 'locked' | 'available' | 'active' | 'completed' | 'missed';
  objectives: QuestObjective[];
  rewardCoins: number;
  rewardItems?: { itemId: string; count: number }[];
  grantsPalaceDecree?: boolean;
}

export interface CropPlotState {
  id: string;
  x: number;
  z: number;
  cropItemId: string;
  cropName: string;
  plantedAtMs: number; // real timestamp
  fertilizerBonusMs: number; // +60000ms per swill
  harvested: boolean;
}

export interface RegionInfo {
  id: RegionId;
  name: string;
  yamenName: string;
  center: [number, number];
  bounds: { minX: number; maxX: number; minZ: number; maxZ: number };
  yamenPos: [number, number];
  description: string;
}

export interface CookingSession {
  active: boolean;
  rawItemSlotIndex: number | null;
  rawItemId: string | null;
  addSalt: boolean;
  fireTimeRemaining: number; // seconds
  heatingProgress: number; // 0..100
  spoilageProgress: number; // 0..100 if heating dropped to 0
  degraded: boolean; // became half-cooked with spoilage bar
}

export interface DialogueState {
  active: boolean;
  speaker: string;
  title: string;
  lines: string[];
  currentIndex: number;
  choices?: { label: string; action: string }[];
}

export interface FloatingBarInfo {
  id: string;
  name: string;
  hp: number;
  maxHp: number;
  screenX: number;
  screenY: number;
  visible: boolean;
  isBoss?: boolean;
  statuses: string[];
}

export interface DamagePopup {
  id: number;
  text: string;
  color: string;
  screenX: number;
  screenY: number;
  age: number;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  coins: number;
  playerName: string;
  playerGender: Gender;
  regionId: RegionId;
  regionName: string;
  sceneZone: SceneZone;
  timeOfDay: number; // 0..24 hours
  isNight: boolean;
  isRaining: boolean;
  isSwimming: boolean;
  isClimbing: boolean;
  isSprinting: boolean;
  isDrawingBow: boolean;
  bowCharge: number; // 0..1
  nightSealActive: boolean;
  hasPalaceDecree: boolean;
  activeElement: ElementType;
  primedSkill: SkillSlot | null;
  cooldowns: Record<SkillSlot, number>;
  hotbarIndex: number; // 0..2
  hotbarItems: (InventorySlot | null)[];
  interactPrompt: string | null;
  stolenCount: number;
  swillCount: number;
  activeBuffLabels: { label: string; color: string; remaining?: number }[];
  playerPos: [number, number, number];
  playerYaw: number;
  navTarget: { label: string; screenX: number; screenY: number; distance: number; visible: boolean; worldX: number; worldZ: number } | null;
  enemyBars: FloatingBarInfo[];
  chapterBanner: string | null;
  toastMessage: string | null;
  freezeClicksNeeded: number;
  coopPlayers: number; // 1 = solo, >1 = co-op active
  timeDialCooldown: number;
  teleportCooldown: number;
  isTestWorld: boolean;
  isFlying: boolean;
  testPreventDeath: boolean;
}

export interface SaveData {
  version: number;
  playerName: string;
  playerGender: Gender;
  uid: string;
  hp: number;
  coins: number;
  playerPos: [number, number, number];
  sceneZone: SceneZone;
  inventory: (InventorySlot | null)[];
  hotbarSlotIndices: [number, number, number]; // indices into inventory 0..29
  unlockedRegions: RegionId[];
  quests: QuestDef[];
  activeNavQuestId: string | null;
  hasPalaceDecree: boolean;
  nightSealActive: boolean;
  timeOfDay: number;
  keyBindings: KeyBindings;
  audioSettings: AudioSettings;
  graphicsSettings: GraphicsSettings;
  friends: FriendEntry[];
  stolenCount: number;
  cropPlots: CropPlotState[];
}
