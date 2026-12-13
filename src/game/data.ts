import type {
  AudioSettings,
  CropPlotState,
  ElementType,
  GraphicsSettings,
  ItemDef,
  KeyBindings,
  QuestDef,
  RegionInfo,
  SkillSlot,
} from './types';

export const MAX_HP = 1000;
export const INVENTORY_SIZE = 30;
export const MAX_STACK = 999;
export const DAY_DURATION_SECONDS = 24 * 60; // 24 real minutes = 1 game day
export const CROP_GROW_MS = 120 * 60 * 1000; // 120 real minutes = 5 game days
export const TIME_DIAL_COOLDOWN_SEC = 10 * 60; // 10 minutes
export const TELEPORT_COOLDOWN_SEC = 5 * 60; // 5 minutes

export const SKILL_COOLDOWNS: Record<SkillSlot, number> = {
  normal: 5,
  power: 15,
  special: 30,
};

export const ELEMENT_ORDER: ElementType[] = [
  'metal',
  'wood',
  'water',
  'fire',
  'earth',
  'yin',
  'yang',
];

export interface ElementMeta {
  id: ElementType;
  name: string;
  color: string;
  hex: number;
  skills: Record<
    SkillSlot,
    {
      name: string;
      requiresHit: boolean;
      desc: string;
    }
  >;
}

export const ELEMENTS: Record<ElementType, ElementMeta> = {
  metal: {
    id: 'metal',
    name: '金',
    color: '#eab308',
    hex: 0xeab308,
    skills: {
      normal: {
        name: '銳金加持',
        requiresHit: false,
        desc: '基礎傷害上升10%，持續20秒',
      },
      power: {
        name: '蓄勢反刃',
        requiresHit: false,
        desc: '累積接下來3秒所受傷害，結束後疊加於下一擊（落空亦消耗）',
      },
      special: {
        name: '劍氣凌霄',
        requiresHit: false,
        desc: '10秒內距身1公尺內敵人每秒承受當前武器最高傷害（含增益）',
      },
    },
  },
  wood: {
    id: 'wood',
    name: '木',
    color: '#22c55e',
    hex: 0x22c55e,
    skills: {
      normal: {
        name: '藤蔓束縛',
        requiresHit: true,
        desc: '命中目標使其束縛10秒，無法移動',
      },
      power: {
        name: '枯木噬毒',
        requiresHit: true,
        desc: '對已束縛目標施毒，每秒造成已損血量50%傷害（最低5點）',
      },
      special: {
        name: '生機回春',
        requiresHit: false,
        desc: '立即回復自身已損失生命值之50%',
      },
    },
  },
  water: {
    id: 'water',
    name: '水',
    color: '#3b82f6',
    hex: 0x3b82f6,
    skills: {
      normal: {
        name: '寒流遲滯',
        requiresHit: true,
        desc: '命中目標賦予緩速一級，持續15秒',
      },
      power: {
        name: '沉淵溺水',
        requiresHit: true,
        desc: '緩速三級20秒與溺水20秒（前7秒無傷，第8秒起每秒20點傷害）',
      },
      special: {
        name: '玄冰封脈',
        requiresHit: true,
        desc: '冰凍目標20秒，無法回血僅受傷害（玩家中招可連點左鍵破除）',
      },
    },
  },
  fire: {
    id: 'fire',
    name: '火',
    color: '#ef4444',
    hex: 0xef4444,
    skills: {
      normal: {
        name: '赤焰灼燒',
        requiresHit: true,
        desc: '使目標燃燒10秒，每秒受2點傷害（入水即滅）',
      },
      power: {
        name: '業火引爆',
        requiresHit: true,
        desc: '賦予引爆30秒；若目標同時燃燒，清除二者並扣除當前血量10%',
      },
      special: {
        name: '連炎疊勢',
        requiresHit: false,
        desc: '10秒內連續攻擊同一目標，傷害逐次翻倍，最高8倍',
      },
    },
  },
  earth: {
    id: 'earth',
    name: '土',
    color: '#ca8a04',
    hex: 0xca8a04,
    skills: {
      normal: {
        name: '厚土護身',
        requiresHit: false,
        desc: '自身獲得60%傷害減免，持續5秒',
      },
      power: {
        name: '坤元辟邪',
        requiresHit: false,
        desc: '30秒內70%機率觸發免疫，抵禦引爆、燃燒與溺水傷害',
      },
      special: {
        name: '不動反震',
        requiresHit: false,
        desc: '20秒內反彈所有一次性物理傷害（刀砍與箭矢）',
      },
    },
  },
  yin: {
    id: 'yin',
    name: '陰',
    color: '#27272a',
    hex: 0x18181b,
    skills: {
      normal: {
        name: '幽冥護盾',
        requiresHit: false,
        desc: '消耗當前血量10%（夜間僅5%），獲80%減傷40秒',
      },
      power: {
        name: '孤注陰冥',
        requiresHit: false,
        desc: '10秒內傷害+20%並免疫所有傷害，結束時所受傷害雙倍返還',
      },
      special: {
        name: '離魂殘影',
        requiresHit: false,
        desc: '本體佇立原地10秒，自身可自由移動攻擊而不被察覺與受傷',
      },
    },
  },
  yang: {
    id: 'yang',
    name: '陽',
    color: '#f8fafc',
    hex: 0xf8fafc,
    skills: {
      normal: {
        name: '烈陽焚血',
        requiresHit: false,
        desc: '消耗當前血量10%（日間僅5%），獲80%傷害提升40秒',
      },
      power: {
        name: '逐日疾步',
        requiresHit: false,
        desc: '10秒內移動速度提升20%',
      },
      special: {
        name: '天陽增幅',
        requiresHit: false,
        desc: '10秒內依目標血量比例附加額外傷害，最高可達目標最大生命50%',
      },
    },
  },
};

export const ITEMS: Record<string, ItemDef> = {
  han_sword: {
    id: 'han_sword',
    name: '漢環首劍',
    category: 'weapon',
    weaponType: 'sword',
    baseDamage: 110,
    description: '西漢制式環首鐵劍，揮砍方向隨準心所指，可附加五行陰陽屬性。',
    price: 120,
    color: '#cbd5e1',
    icon: 'sword',
  },
  han_bow: {
    id: 'han_bow',
    name: '長安角弓',
    category: 'weapon',
    weaponType: 'bow',
    baseDamage: 95,
    description: '長按蓄力拉弓並鎖定角色瞄準視角，箭矢受重力下墜。',
    price: 140,
    color: '#b45309',
    icon: 'bow',
  },
  firewood: {
    id: 'firewood',
    name: '薪柴',
    category: 'material',
    description: '伐木所得柴薪，於灶台烹煮時需持續添柴以維火勢。',
    price: 8,
    color: '#92400e',
    icon: 'wood',
  },
  salt: {
    id: 'salt',
    name: '食鹽',
    category: 'seasoning',
    description: '官營鹽鐵商店購得。烹煮時加入可提升回血量並減緩腐敗。',
    price: 18,
    color: '#f8fafc',
    icon: 'salt',
  },
  ration: {
    id: 'ration',
    name: '乾糧',
    category: 'ration',
    heal: 25,
    baseSpoilRate: 0, // Never spoils!
    description: '行軍乾餅，永不腐敗，但回血功效極低。',
    price: 12,
    color: '#d6b588',
    icon: 'bread',
  },
  fruit: {
    id: 'fruit',
    name: '關中鮮果',
    category: 'cooked_food',
    heal: 65,
    baseSpoilRate: 0.14,
    description: '自城外果樹採摘之鮮果，清甜可口，可即時充飢回血。',
    price: 15,
    color: '#f97316',
    icon: 'fruit',
  },
  raw_chicken: {
    id: 'raw_chicken',
    name: '生雞肉',
    category: 'raw_food',
    heal: 30,
    baseSpoilRate: 0.25,
    description: '獵殺家雞所得生肉，建議於灶台烹煮後食用。',
    price: 16,
    color: '#fca5a5',
    icon: 'meat',
  },
  raw_pork: {
    id: 'raw_pork',
    name: '生豬肉',
    category: 'raw_food',
    heal: 45,
    baseSpoilRate: 0.25,
    description: '鄉間家豬生肉，生食回血有限且易腐敗。',
    price: 24,
    color: '#f87171',
    icon: 'meat',
  },
  raw_beef: {
    id: 'raw_beef',
    name: '生牛肉',
    category: 'raw_food',
    heal: 60,
    baseSpoilRate: 0.24,
    description: '珍貴牛肉，經灶火炙烤並加鹽後回血極佳。',
    price: 36,
    color: '#dc2626',
    icon: 'meat',
  },
  raw_rabbit: {
    id: 'raw_rabbit',
    name: '生兔肉',
    category: 'raw_food',
    heal: 35,
    baseSpoilRate: 0.26,
    description: '山野家兔肉，肉質鮮嫩，需儘快烹煮。',
    price: 18,
    color: '#fda4af',
    icon: 'meat',
  },
  raw_dog: {
    id: 'raw_dog',
    name: '生狗肉',
    category: 'raw_food',
    heal: 40,
    baseSpoilRate: 0.25,
    description: '漢時常見肉食之一，烹煮後可大幅回復氣血。',
    price: 20,
    color: '#ef4444',
    icon: 'meat',
  },
  cooked_chicken: {
    id: 'cooked_chicken',
    name: '炙雞肉',
    category: 'cooked_food',
    heal: 150,
    baseSpoilRate: 0.08,
    description: '灶火烤熟之雞肉，保鮮更久且回血豐厚。',
    price: 38,
    color: '#d97706',
    icon: 'cooked',
  },
  cooked_pork: {
    id: 'cooked_pork',
    name: '羹豬肉',
    category: 'cooked_food',
    heal: 210,
    baseSpoilRate: 0.08,
    description: '油香四溢之熟豬肉，行旅必備佳餚。',
    price: 52,
    color: '#b45309',
    icon: 'cooked',
  },
  cooked_beef: {
    id: 'cooked_beef',
    name: '太牢炙牛',
    category: 'cooked_food',
    heal: 300,
    baseSpoilRate: 0.07,
    description: '上等熟牛肉，大補氣血。',
    price: 75,
    color: '#9a3412',
    icon: 'cooked',
  },
  cooked_rabbit: {
    id: 'cooked_rabbit',
    name: '烤兔肉',
    category: 'cooked_food',
    heal: 165,
    baseSpoilRate: 0.08,
    description: '外酥內嫩之烤兔肉。',
    price: 42,
    color: '#c2410c',
    icon: 'cooked',
  },
  cooked_dog: {
    id: 'cooked_dog',
    name: '樊噲熟肉',
    category: 'cooked_food',
    heal: 190,
    baseSpoilRate: 0.08,
    description: '仿沛公舊俗所烹之熟肉。',
    price: 46,
    color: '#a16207',
    icon: 'cooked',
  },
  crop_millet: {
    id: 'crop_millet',
    name: '關中嘉禾',
    category: 'crop',
    heal: 45,
    baseSpoilRate: 0.12,
    description: '杜陵農田所產嘉穀，若未經允許盜採將遭農人追捕。',
    price: 14,
    color: '#eab308',
    icon: 'crop',
  },
  crop_melon: {
    id: 'crop_melon',
    name: '東陵青瓜',
    category: 'crop',
    heal: 70,
    baseSpoilRate: 0.16,
    description: '秦漢名產東陵瓜，甘涼解暑。',
    price: 20,
    color: '#16a34a',
    icon: 'crop',
  },
  swill: {
    id: 'swill',
    name: '餿水',
    category: 'swill',
    heal: 0,
    baseSpoilRate: 0,
    description: '食物腐敗所成。持有過多將招致虛弱、緩速與暈眩，但可用於農田施肥加速生長1分鐘。',
    price: 1,
    color: '#65a30d',
    icon: 'swill',
  },
  night_seal: {
    id: 'night_seal',
    name: '夜行符印',
    category: 'special',
    description: '擊殺繡衣直指必掉之令牌。右鍵使用後當晚不受繡衣使者抓捕（調至白天即失效）。',
    color: '#7c3aed',
    icon: 'seal',
  },
  build_changan_city: {
    id: 'build_changan_city',
    name: '建造圖：長安城',
    category: 'special',
    buildStructureId: 'changan_city',
    testWorldOnly: true,
    description: '【僅限實驗世界】右鍵一鍵在前方建造完整長安城（含城牆、南門、宮牆、未央與長樂雙宮、縣衙、西市與民宅）。',
    color: '#d9a74a',
    icon: 'build',
  },
  build_palace_weiyang: {
    id: 'build_palace_weiyang',
    name: '建造圖：未央宮',
    category: 'special',
    buildStructureId: 'palace_weiyang',
    testWorldOnly: true,
    description: '【僅限實驗世界】右鍵一鍵在前方建造雙層重簷未央宮大殿（可按 G 入內）。',
    color: '#9c3a2b',
    icon: 'build',
  },
  build_palace_changle: {
    id: 'build_palace_changle',
    name: '建造圖：長樂宮',
    category: 'special',
    buildStructureId: 'palace_changle',
    testWorldOnly: true,
    description: '【僅限實驗世界】右鍵一鍵在前方建造長樂宮大殿（可按 G 入內）。',
    color: '#b45309',
    icon: 'build',
  },
  build_gate_tower: {
    id: 'build_gate_tower',
    name: '建造圖：長安南門',
    category: 'special',
    buildStructureId: 'gate_tower',
    testWorldOnly: true,
    description: '【僅限實驗世界】右鍵一鍵建造帶雙闕墩台與拱門通道之長安南門城樓。',
    color: '#a16207',
    icon: 'build',
  },
  build_yamen: {
    id: 'build_yamen',
    name: '建造圖：縣衙官府',
    category: 'special',
    buildStructureId: 'yamen',
    testWorldOnly: true,
    description: '【僅限實驗世界】右鍵一鍵建造帶廊柱與門環之西漢縣衙建築。',
    color: '#c49a5c',
    icon: 'build',
  },
  build_shop: {
    id: 'build_shop',
    name: '建造圖：西市商店',
    category: 'special',
    buildStructureId: 'shop',
    testWorldOnly: true,
    description: '【僅限實驗世界】右鍵一鍵建造長安西市商店（可直接按 G 開啟商店買賣）。',
    color: '#b67d3d',
    icon: 'build',
  },
  build_house: {
    id: 'build_house',
    name: '建造圖：長安民宅',
    category: 'special',
    buildStructureId: 'house',
    testWorldOnly: true,
    description: '【僅限實驗世界】右鍵一鍵建造漢式夯土民宅（具外伸屋簷，可測試阻擋攀爬）。',
    color: '#8c7a64',
    icon: 'build',
  },
  build_city_wall: {
    id: 'build_city_wall',
    name: '建造圖：長安城牆',
    category: 'special',
    buildStructureId: 'city_wall',
    testWorldOnly: true,
    description: '【僅限實驗世界】右鍵一鍵建造一段高 6.2 公尺的可攀爬夯土城牆。',
    color: '#6c5d49',
    icon: 'build',
  },
  build_palace_wall: {
    id: 'build_palace_wall',
    name: '建造圖：皇宮朱牆',
    category: 'special',
    buildStructureId: 'palace_wall',
    testWorldOnly: true,
    description: '【僅限實驗世界】右鍵一鍵建造一段可攀爬之皇宮朱紅圍牆。',
    color: '#8c3123',
    icon: 'build',
  },
  build_stove: {
    id: 'build_stove',
    name: '建造圖：漢式灶台',
    category: 'special',
    buildStructureId: 'stove',
    testWorldOnly: true,
    description: '【僅限實驗世界】右鍵一鍵建造可互動烹煮生肉與薪柴的漢式灶台。',
    color: '#ea580c',
    icon: 'build',
  },
  build_tree_pine: {
    id: 'build_tree_pine',
    name: '建造圖：關中松樹',
    category: 'special',
    buildStructureId: 'tree_pine',
    testWorldOnly: true,
    description: '【僅限實驗世界】右鍵一鍵種植松樹（可按 G 砍伐取得薪柴）。',
    color: '#365b33',
    icon: 'build',
  },
  build_tree_fruit: {
    id: 'build_tree_fruit',
    name: '建造圖：關中果樹',
    category: 'special',
    buildStructureId: 'tree_fruit',
    testWorldOnly: true,
    description: '【僅限實驗世界】右鍵一鍵種植果樹（可按 G 採摘關中鮮果）。',
    color: '#4b7738',
    icon: 'build',
  },
  build_bridge_stream: {
    id: 'build_bridge_stream',
    name: '建造圖：石拱橋與溪流',
    category: 'special',
    buildStructureId: 'bridge_stream',
    testWorldOnly: true,
    description: '【僅限實驗世界】右鍵一鍵建造可涉水游泳的溪流與石拱橋。',
    color: '#2c6f82',
    icon: 'build',
  },
  build_lantern: {
    id: 'build_lantern',
    name: '建造圖：長安街燈',
    category: 'special',
    buildStructureId: 'lantern',
    testWorldOnly: true,
    description: '【僅限實驗世界】右鍵一鍵架設夜間自動點亮之木柱街燈。',
    color: '#fbbf24',
    icon: 'build',
  },
};

export interface StructureBlueprintInfo {
  id: string;
  itemId: string;
  name: string;
  category: 'city' | 'building' | 'nature';
  desc: string;
  offsetDist: number;
}

export const STRUCTURE_CATALOG: StructureBlueprintInfo[] = [
  {
    id: 'changan_city',
    itemId: 'build_changan_city',
    name: '長安城（完整城池）',
    category: 'city',
    desc: '於前方建造完整長安城：四面城牆、長安南門、宮牆、未央與長樂雙宮、長安縣衙、西市商店、民宅群與街燈。',
    offsetDist: 44,
  },
  {
    id: 'palace_weiyang',
    itemId: 'build_palace_weiyang',
    name: '未央宮大殿',
    category: 'building',
    desc: '雙層重簷漢宮與廊柱，正門可按 G 進入未央宮大殿內部。',
    offsetDist: 14,
  },
  {
    id: 'palace_changle',
    itemId: 'build_palace_changle',
    name: '長樂宮大殿',
    category: 'building',
    desc: '雙層漢宮與廊柱，正門可按 G 進入長樂宮正殿內部。',
    offsetDist: 14,
  },
  {
    id: 'gate_tower',
    itemId: 'build_gate_tower',
    name: '長安南門城樓',
    category: 'building',
    desc: '兩側城闕墩台加上層重樓，中間通道可自由穿行或攀登。',
    offsetDist: 11,
  },
  {
    id: 'yamen',
    itemId: 'build_yamen',
    name: '縣衙官府',
    category: 'building',
    desc: '帶門前圓形廊柱與銅環大門之漢代縣衙建築。',
    offsetDist: 10,
  },
  {
    id: 'shop',
    itemId: 'build_shop',
    name: '西市商店',
    category: 'building',
    desc: '可於門前按 G 開啟商店選購食材、薪柴與兵刃。',
    offsetDist: 9,
  },
  {
    id: 'house',
    itemId: 'build_house',
    name: '長安民宅',
    category: 'building',
    desc: '白牆灰瓦外伸出簷民宅，具完整碰撞與屋簷阻爬判定。',
    offsetDist: 8,
  },
  {
    id: 'city_wall',
    itemId: 'build_city_wall',
    name: '長安城牆段',
    category: 'building',
    desc: '高 6.2 公尺夯土城牆，可按 C 攀爬並降落牆頂。',
    offsetDist: 7,
  },
  {
    id: 'palace_wall',
    itemId: 'build_palace_wall',
    name: '皇宮朱牆段',
    category: 'building',
    desc: '高 4.4 公尺朱紅宮牆，支援按 C 翻越。',
    offsetDist: 7,
  },
  {
    id: 'stove',
    itemId: 'build_stove',
    name: '漢式灶台',
    category: 'building',
    desc: '附煙囪與鐵鑊的灶台，靠近按 G 即可生火烹煮。',
    offsetDist: 4,
  },
  {
    id: 'tree_pine',
    itemId: 'build_tree_pine',
    name: '關中松樹',
    category: 'nature',
    desc: '雙層針葉松樹，靠近按 G 可砍伐取得薪柴。',
    offsetDist: 5,
  },
  {
    id: 'tree_fruit',
    itemId: 'build_tree_fruit',
    name: '關中果樹',
    category: 'nature',
    desc: '結實纍纍的果樹，靠近按 G 可採摘關中鮮果。',
    offsetDist: 5,
  },
  {
    id: 'bridge_stream',
    itemId: 'build_bridge_stream',
    name: '石拱橋與溪流',
    category: 'nature',
    desc: '打造一條可游泳的清溪與跨溪石橋。',
    offsetDist: 10,
  },
  {
    id: 'lantern',
    itemId: 'build_lantern',
    name: '長安街燈',
    category: 'nature',
    desc: '木柱燈籠，入夜後會自動散發暖黃燈光。',
    offsetDist: 4,
  },
];

export const RAW_TO_COOKED: Record<string, string> = {
  raw_chicken: 'cooked_chicken',
  raw_pork: 'cooked_pork',
  raw_beef: 'cooked_beef',
  raw_rabbit: 'cooked_rabbit',
  raw_dog: 'cooked_dog',
};

export const SHOP_CATALOG: string[] = [
  'salt',
  'firewood',
  'fruit',
  'ration',
  'cooked_chicken',
  'cooked_pork',
  'han_sword',
  'han_bow',
];

export const REGIONS: RegionInfo[] = [
  {
    id: 'baling',
    name: '霸陵縣',
    yamenName: '霸陵縣衙',
    center: [0, 56],
    bounds: { minX: -48, maxX: 48, minZ: 34, maxZ: 92 },
    yamenPos: [20, 52],
    description: '長安南郊大道與溪流所在，文帝霸陵近畿，林木繁茂，家畜成群。',
  },
  {
    id: 'changan',
    name: '長安縣',
    yamenName: '長安縣衙',
    center: [0, 0],
    bounds: { minX: -46, maxX: 46, minZ: -38, maxZ: 34 },
    yamenPos: [-20, 14],
    description: '大漢帝都，未央、長樂雙宮巍峨聳立，街市民宅鱗次櫛比，夜有繡衣巡邏。',
  },
  {
    id: 'duling',
    name: '杜陵縣',
    yamenName: '杜陵縣衙',
    center: [66, 6],
    bounds: { minX: 46, maxX: 96, minZ: -38, maxZ: 56 },
    yamenPos: [62, 18],
    description: '關中沃野良田遍布，農人荷鋤耕作，盜採作物將按漢律究辦。',
  },
  {
    id: 'huaili',
    name: '槐里縣',
    yamenName: '槐里縣衙',
    center: [-66, 6],
    bounds: { minX: -96, maxX: -46, minZ: -38, maxZ: 56 },
    yamenPos: [-62, 16],
    description: '長安西鄙山林險峻，山賊三五成群出沒，行旅須備弓劍防身。',
  },
  {
    id: 'weicheng',
    name: '渭城縣',
    yamenName: '渭城縣衙',
    center: [0, -64],
    bounds: { minX: -64, maxX: 64, minZ: -96, maxZ: -38 },
    yamenPos: [16, -60],
    description: '渭水之濱，古咸陽故地，可涉水渡河，遠眺秦川古道。',
  },
];

export const DEFAULT_KEY_BINDINGS: KeyBindings = {
  forward: 'KeyW',
  left: 'KeyA',
  backward: 'KeyS',
  right: 'KeyD',
  sprint: 'ControlLeft',
  jump: 'Space',
  climb: 'KeyC',
  interact: 'KeyG',
  backpack: 'KeyB',
  map: 'KeyM',
  menu: 'KeyK',
  elementWheel: 'KeyV',
  quests: 'KeyL',
  attack: 'KeyQ',
  skillNormal: 'Digit1',
  skillPower: 'Digit2',
  skillSpecial: 'Digit3',
  hotbarCycle: 'KeyZ',
};

export const DEFAULT_AUDIO: AudioSettings = {
  bgmVolume: 0.45,
  creatureVolume: 0.7,
  dialogueVolume: 0.85,
};

export const DEFAULT_GRAPHICS: GraphicsSettings = {
  waterClarity: 'high',
  foliageDetail: 'high',
  cloudsEnabled: true,
  fpsLimit: 60,
  viewDistance: 170,
  shadowQuality: 'high',
};

export function createInitialQuests(): QuestDef[] {
  return [
    {
      id: 'q_prologue',
      type: 'main',
      chapter: 0,
      title: '序章：長安初行',
      summary:
        '建元元年，漢景帝崩，十六歲太子劉徹即位為漢武帝。你自長安南郊小路歸返城內住屋，沿途拾取兵刃薪柴，熟悉長安世道。',
      triggerHint: '初始主線，走進長安南門並回到城內住屋即可推進。',
      npcName: '里正老伯',
      status: 'active',
      objectives: [
        {
          id: 'obj_pick_gear',
          text: '在城外大道旁拾取「漢環首劍」或任意物資（靠近按 G）',
          done: false,
          targetPos: [2.5, 0, 56],
          targetZone: 'overworld',
        },
        {
          id: 'obj_reach_home',
          text: '穿過長安南門，返回城東民宅住屋並與里正對話（按 G）',
          done: false,
          targetPos: [16, 0, 14],
          targetZone: 'overworld',
        },
      ],
      rewardCoins: 80,
      rewardItems: [
        { itemId: 'ration', count: 3 },
        { itemId: 'firewood', count: 3 },
      ],
    },
    {
      id: 'q_ch1',
      type: 'main',
      chapter: 1,
      title: '第一章：建元新政',
      summary:
        '武帝初登大寶，銳意推行儒術新政，卻與崇尚黃老的竇太后暗潮洶湧。先赴長安縣衙登錄戶籍，再奉詔入未央宮面聖。',
      triggerHint: '完成序章後與長安縣衙書吏對話開啟；同時解鎖第一章支線（張騫、東方朔）。',
      npcName: '長安縣丞',
      status: 'locked',
      objectives: [
        {
          id: 'obj_ch1_yamen',
          text: '前往長安縣衙點亮長安縣地圖並領取入宮詔令（按 G）',
          done: false,
          targetPos: [-20, 0, 14],
          targetZone: 'overworld',
        },
        {
          id: 'obj_ch1_weiyang',
          text: '白日持詔令進入未央宮大殿，謁見漢武帝（殿門按 G）',
          done: false,
          targetPos: [-12, 0, -20],
          targetZone: 'overworld',
        },
      ],
      rewardCoins: 180,
      rewardItems: [{ itemId: 'salt', count: 3 }],
      grantsPalaceDecree: true,
    },
    {
      id: 'q_ch1_s1',
      type: 'side',
      chapter: 1,
      section: 1,
      title: '第一章第一節：張騫西行籌糧',
      summary:
        '郎官張騫奉募出使西域大月氏，臨行前於長安西市置辦乾糧與炙肉，助其備齊行囊可窺見鑿空西域之壯志。',
      triggerHint: '【限時支線】須於第一章完成前在長安西市與張騫對話，進入第二章後無法再觸發。',
      npcName: '張騫',
      status: 'locked',
      objectives: [
        {
          id: 'obj_s1_talk',
          text: '於長安西市與張騫對話（按 G）並協助籌集乾糧或鮮果',
          done: false,
          targetPos: [-12, 0, 2],
          targetZone: 'overworld',
        },
      ],
      rewardCoins: 100,
      rewardItems: [{ itemId: 'cooked_beef', count: 2 }],
    },
    {
      id: 'q_ch1_s2',
      type: 'side',
      chapter: 1,
      section: 2,
      title: '第一章第二節：東方朔宮門諧諫',
      summary:
        '滑稽名士東方朔立於宮道旁，以奇言妙語諷諫興建上林苑之弊。與其論辯，領略《漢書・東方朔傳》風采。',
      triggerHint: '【限時支線】須於第一章與第二章之間與未央宮前東方朔對話。',
      npcName: '東方朔',
      status: 'locked',
      objectives: [
        {
          id: 'obj_s2_talk',
          text: '前往未央宮前廣場與東方朔暢談（按 G）',
          done: false,
          targetPos: [-4, 0, -10],
          targetZone: 'overworld',
        },
      ],
      rewardCoins: 90,
      rewardItems: [{ itemId: 'fruit', count: 4 }],
    },
    {
      id: 'q_ch2',
      type: 'main',
      chapter: 2,
      title: '第二章：繡衣巡夜・槐里剿匪',
      summary:
        '關中豪強與槐里山賊勾結，朝廷派出繡衣使者夜巡長安。深入西鄙槐里山道剿滅山賊，並查探夜巡密令。',
      triggerHint: '完成第一章後與長安縣丞對話觸發。',
      npcName: '長安縣丞',
      status: 'locked',
      objectives: [
        {
          id: 'obj_ch2_huaili',
          text: '前往槐里縣衙解鎖西鄙版圖，並擊敗至少2名槐里山賊',
          done: false,
          targetPos: [-62, 0, 16],
          targetZone: 'overworld',
        },
        {
          id: 'obj_ch2_report',
          text: '返回未央宮覆命（夜間亦可翻牆入宮）',
          done: false,
          targetPos: [-12, 0, -20],
          targetZone: 'overworld',
        },
      ],
      rewardCoins: 260,
      rewardItems: [{ itemId: 'night_seal', count: 1 }],
    },
    {
      id: 'q_ch2_s1',
      type: 'side',
      chapter: 2,
      section: 1,
      title: '第二章第一節：司馬相如賦上林',
      summary:
        '辭賦大家司馬相如遊歷杜陵田疇，感嘆農桑民力，與其交談可獲《漢書》列傳典故。',
      triggerHint: '【限時支線】須於第二章期間赴杜陵縣田畔尋訪司馬相如。',
      npcName: '司馬相如',
      status: 'locked',
      objectives: [
        {
          id: 'obj_ch2_s1_talk',
          text: '赴杜陵縣田畔拜訪司馬相如（按 G）',
          done: false,
          targetPos: [56, 0, 12],
          targetZone: 'overworld',
        },
      ],
      rewardCoins: 120,
      rewardItems: [{ itemId: 'cooked_pork', count: 2 }],
    },
    {
      id: 'q_ch3',
      type: 'main',
      chapter: 3,
      title: '第三章：輪台罪己・漢武暮年',
      summary:
        '連年征伐匈奴與巫蠱餘波之後，海內虛耗。步入長樂宮與未央宮之間，見證漢武帝頒布《輪台罪己詔》，重歸與民休息之道。',
      triggerHint: '完成第二章後於長樂宮殿門前觸發終章。',
      npcName: '漢武帝',
      status: 'locked',
      objectives: [
        {
          id: 'obj_ch3_changle',
          text: '進入長樂宮大殿見證《輪台罪己詔》（長樂宮門按 G）',
          done: false,
          targetPos: [16, 0, -20],
          targetZone: 'overworld',
        },
      ],
      rewardCoins: 500,
      rewardItems: [{ itemId: 'cooked_beef', count: 5 }],
    },
  ];
}

export function createInitialCropPlots(nowMs: number): CropPlotState[] {
  const plots: CropPlotState[] = [];
  const startX = 52;
  const startZ = -14;
  // Create 24 farm plots in Duling County, half already mature so player can harvest/steal immediately, half growing so swill fertilizer works!
  let idx = 0;
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 6; c++) {
      const mature = (r + c) % 2 === 0;
      const isMelon = (r + c) % 3 === 0;
      plots.push({
        id: `crop_${idx++}`,
        x: startX + c * 4.5,
        z: startZ + r * 5.0,
        cropItemId: isMelon ? 'crop_melon' : 'crop_millet',
        cropName: isMelon ? '東陵青瓜' : '關中嘉禾',
        plantedAtMs: mature ? nowMs - CROP_GROW_MS - 1000 : nowMs - CROP_GROW_MS * 0.4,
        fertilizerBonusMs: 0,
        harvested: false,
      });
    }
  }
  return plots;
}
