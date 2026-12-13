import React, { useState } from 'react';
import { ITEMS, STRUCTURE_CATALOG } from '../game/data';
import type { ItemCategory } from '../game/types';
import { ACTOR_CATALOG, type ActorKind } from '../game/world/entities';

interface DesignerPanelProps {
  activeActorCount: number;
  coins: number;
  preventDeath: boolean;
  isFlying: boolean;
  onClose: () => void;
  onGiveItem: (itemId: string, count: number, options?: { salted?: boolean }) => void;
  onGiveAllItems: () => void;
  onGiveCoins: (amount: number) => void;
  onClearInventory: () => void;
  onFullHeal: () => void;
  onTogglePreventDeath: () => void;
  onTestDamage: (amount: number) => void;
  onToggleFlight: () => void;
  onBuildStructure: (structureId: string) => void;
  onClearBuiltStructures: () => void;
  onSummonActor: (kind: ActorKind, count: number) => void;
  onClearActors: () => void;
  onOpenStove: () => void;
  onOpenShop: () => void;
}

type DesignerTab = 'items' | 'build' | 'summon';
type ItemFilter = 'all' | 'weapon' | 'food' | 'material' | 'build';

const CATEGORY_LABEL: Record<ItemCategory, string> = {
  weapon: '兵刃',
  raw_food: '生食',
  cooked_food: '熟食',
  half_cooked: '半熟',
  ration: '乾糧',
  material: '材料',
  seasoning: '調味',
  swill: '餿水',
  special: '特殊',
  crop: '作物',
};

const BUILD_CAT_BADGE: Record<'city' | 'building' | 'nature', { label: string; cls: string }> = {
  city: { label: '城池', cls: 'text-[#fde047] border-[#fde047]/50 bg-[#713f12]/50' },
  building: { label: '建築', cls: 'text-[#fdba74] border-[#fdba74]/40 bg-[#7c2d12]/40' },
  nature: { label: '景物', cls: 'text-[#86efac] border-[#86efac]/40 bg-[#14532d]/40' },
};

const ACTOR_BADGE: Record<'animal' | 'enemy' | 'boss' | 'npc', { label: string; cls: string }> = {
  animal: { label: '動物', cls: 'text-[#86efac] border-[#86efac]/40 bg-[#14532d]/40' },
  enemy: { label: '敵對', cls: 'text-[#fca5a5] border-[#fca5a5]/40 bg-[#7f1d1d]/40' },
  boss: { label: '首領', cls: 'text-[#fde047] border-[#fde047]/50 bg-[#713f12]/50' },
  npc: { label: '人物', cls: 'text-[#93c5fd] border-[#93c5fd]/40 bg-[#1e3a8a]/40' },
};

export const DesignerPanel: React.FC<DesignerPanelProps> = ({
  activeActorCount,
  coins,
  preventDeath,
  isFlying,
  onClose,
  onGiveItem,
  onGiveAllItems,
  onGiveCoins,
  onClearInventory,
  onFullHeal,
  onTogglePreventDeath,
  onTestDamage,
  onToggleFlight,
  onBuildStructure,
  onClearBuiltStructures,
  onSummonActor,
  onClearActors,
  onOpenStove,
  onOpenShop,
}) => {
  const [tab, setTab] = useState<DesignerTab>('items');
  const [itemFilter, setItemFilter] = useState<ItemFilter>('all');
  const [saltedFood, setSaltedFood] = useState(false);

  const allItems = Object.values(ITEMS).filter((def) => {
    if (itemFilter === 'all') return true;
    if (itemFilter === 'build') return Boolean(def.buildStructureId);
    if (itemFilter === 'weapon') return def.category === 'weapon';
    if (itemFilter === 'food') {
      return (
        def.category === 'raw_food' ||
        def.category === 'cooked_food' ||
        def.category === 'ration' ||
        def.category === 'crop'
      );
    }
    return (
      !def.buildStructureId &&
      (def.category === 'material' ||
        def.category === 'seasoning' ||
        def.category === 'swill' ||
        def.category === 'special')
    );
  });

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-6 pointer-events-auto"
      style={{ backgroundColor: 'rgba(10, 8, 6, 0.8)' }}
    >
      <div className="w-full max-w-4xl bg-[#18130f] border-2 border-[#d9a74a]/75 rounded-md p-6 shadow-2xl flex flex-col max-h-[88vh]">
        {/* Header */}
        <div className="flex items-center justify-between mb-3">
          <div>
            <div className="text-[11px] tracking-[0.2em] text-[#d9a74a] font-bold">
              僅供遊戲設計者使用 · 測試世界專用工具
            </div>
            <h2 className="font-han-serif text-xl font-bold text-[#fde68a]">
              設計者控制台
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-xs bg-[#2c2218] hover:bg-[#3d2e21] text-[#f5efe2] border border-[#c49a5c]/40 rounded cursor-pointer"
          >
            關閉 [T]
          </button>
        </div>

        {/* Test-World-Only Rules Banner: Death Immunity Toggle & Flight Control */}
        <div className="mb-4 p-3 rounded bg-[#120e0b] border border-[#c49a5c]/35 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onTogglePreventDeath}
              className={`px-3 py-1.5 text-xs font-bold rounded border cursor-pointer transition-colors ${
                preventDeath
                  ? 'bg-[#14532d] hover:bg-[#166534] text-[#dcfce7] border-[#4ade80]/70'
                  : 'bg-[#7f1d1d]/75 hover:bg-[#991b1b] text-[#fee2e2] border-[#fca5a5]/50'
              }`}
            >
              {preventDeath
                ? '免死保護：已開啟（不會死亡・扣完立即回滿）'
                : '免死保護：已關閉（承受傷害並會正常死亡）'}
            </button>
            <button
              type="button"
              onClick={() => onTestDamage(500)}
              className="px-2.5 py-1.5 text-xs bg-[#2c2218] hover:bg-[#3d2e21] text-[#fca5a5] border border-[#f87171]/40 rounded cursor-pointer"
            >
              測試扣血 -500
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onToggleFlight}
              className={`px-3 py-1.5 text-xs font-bold rounded border cursor-pointer transition-colors ${
                isFlying
                  ? 'bg-[#0c4a6e] hover:bg-[#075985] text-[#e0f2fe] border-[#38bdf8]/70'
                  : 'bg-[#261e16] hover:bg-[#362a1f] text-[#e7dcc8] border-white/15'
              }`}
            >
              {isFlying ? '飛行中（雙擊空白鍵降落）' : '飛行模式：關閉（雙擊空白鍵起飛）'}
            </button>
          </div>
        </div>

        {/* Primary Mode Tabs + Quick Designer Utilities */}
        <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-4 border-b border-white/10">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('items')}
              className={`px-4 py-2 text-xs font-bold rounded cursor-pointer transition-colors ${
                tab === 'items'
                  ? 'bg-[#d9a74a] text-[#1a120b]'
                  : 'bg-[#261e16] text-[#e7dcc8] hover:bg-[#362a1f]'
              }`}
            >
              無條件獲取物品
            </button>
            <button
              type="button"
              onClick={() => setTab('build')}
              className={`px-4 py-2 text-xs font-bold rounded cursor-pointer transition-colors ${
                tab === 'build'
                  ? 'bg-[#d9a74a] text-[#1a120b]'
                  : 'bg-[#261e16] text-[#e7dcc8] hover:bg-[#362a1f]'
              }`}
            >
              一鍵建造結構
            </button>
            <button
              type="button"
              onClick={() => setTab('summon')}
              className={`px-4 py-2 text-xs font-bold rounded cursor-pointer transition-colors ${
                tab === 'summon'
                  ? 'bg-[#d9a74a] text-[#1a120b]'
                  : 'bg-[#261e16] text-[#e7dcc8] hover:bg-[#362a1f]'
              }`}
            >
              招喚特定生物
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onFullHeal}
              className="px-2.5 py-1.5 text-xs bg-[#14532d]/80 hover:bg-[#166534] text-[#dcfce7] border border-[#4ade80]/40 rounded cursor-pointer"
            >
              滿血回氣
            </button>
            <button
              type="button"
              onClick={() => onGiveCoins(1000)}
              className="px-2.5 py-1.5 text-xs bg-[#2c2218] hover:bg-[#3d2e21] text-[#facc15] border border-[#d9a74a]/40 rounded cursor-pointer tabular-nums"
            >
              +1000 錢（目前 {coins}）
            </button>
            <button
              type="button"
              onClick={onOpenStove}
              className="px-2.5 py-1.5 text-xs bg-[#2c2218] hover:bg-[#3d2e21] text-[#fdba74] border border-[#fb923c]/40 rounded cursor-pointer"
            >
              測試灶台
            </button>
            <button
              type="button"
              onClick={onOpenShop}
              className="px-2.5 py-1.5 text-xs bg-[#2c2218] hover:bg-[#3d2e21] text-[#fde68a] border border-[#c49a5c]/40 rounded cursor-pointer"
            >
              測試商店
            </button>
          </div>
        </div>

        {/* TAB 1: Unconditional Item Acquisition */}
        {tab === 'items' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: 'all' as ItemFilter, label: '全部物品' },
                    { id: 'weapon' as ItemFilter, label: '兵刃武器' },
                    { id: 'food' as ItemFilter, label: '食材 / 熟食' },
                    { id: 'material' as ItemFilter, label: '材料 / 特殊' },
                    { id: 'build' as ItemFilter, label: '建造道具' },
                  ]
                ).map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setItemFilter(f.id)}
                    className={`px-3 py-1 text-xs rounded cursor-pointer ${
                      itemFilter === f.id
                        ? 'bg-[#8c241b] text-[#fff6e5] border border-[#d9a74a]'
                        : 'bg-[#120e0b] text-[#c4b59d] border border-white/10 hover:border-[#c49a5c]/50'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs text-[#e7dcc8] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={saltedFood}
                    onChange={(e) => setSaltedFood(e.target.checked)}
                    className="accent-[#d9a74a]"
                  />
                  食物加鹽
                </label>
                <button
                  type="button"
                  onClick={onGiveAllItems}
                  className="px-3 py-1.5 text-xs font-bold bg-[#d9a74a] text-[#1a120b] hover:bg-[#e7ba61] rounded cursor-pointer"
                >
                  全部正常物品各領 ×1
                </button>
                <button
                  type="button"
                  onClick={onClearInventory}
                  className="px-3 py-1.5 text-xs bg-[#5c1c18] hover:bg-[#7a241e] text-white rounded cursor-pointer"
                >
                  清空背包
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-2.5 pr-1">
              {allItems.map((def) => {
                const canSalt = Boolean(def.heal && def.heal > 0);
                const opts = canSalt && saltedFood ? { salted: true } : undefined;
                return (
                  <div
                    key={def.id}
                    className="p-3 bg-[#120e0b] border border-white/10 rounded flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex items-start gap-2.5">
                      <span
                        className="w-5 h-5 rounded-xs shrink-0 mt-0.5 border border-black/50"
                        style={{ backgroundColor: def.color }}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-bold text-[#fde68a] truncate">
                            {def.name}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-white/10 text-[#d9c39b] shrink-0">
                            {def.buildStructureId ? '建造圖' : CATEGORY_LABEL[def.category]}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#bfa98a] line-clamp-2 mt-0.5">
                          {def.description}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onGiveItem(def.id, 1, opts)}
                        className="px-2.5 py-1.5 text-xs font-bold bg-[#d9a74a] text-[#1a120b] hover:bg-[#e7ba61] rounded cursor-pointer tabular-nums"
                      >
                        +1
                      </button>
                      {!def.buildStructureId && (
                        <>
                          <button
                            type="button"
                            onClick={() => onGiveItem(def.id, 10, opts)}
                            className="px-2 py-1.5 text-xs font-bold bg-[#2c2218] text-[#fde68a] hover:bg-[#3d2e21] border border-[#c49a5c]/40 rounded cursor-pointer tabular-nums"
                          >
                            +10
                          </button>
                          <button
                            type="button"
                            onClick={() => onGiveItem(def.id, 99, opts)}
                            className="px-2 py-1.5 text-xs font-bold bg-[#2c2218] text-[#fde68a] hover:bg-[#3d2e21] border border-[#c49a5c]/40 rounded cursor-pointer tabular-nums"
                          >
                            +99
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2: One-Click Structure Building (Test World Only) */}
        {tab === 'build' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div className="text-xs text-[#bfa98a]">
                僅限實驗世界：無條件在角色前方一鍵建造正常遊戲內的結構，亦可領取建造道具至快捷欄按右鍵無限建造。
              </div>
              <button
                type="button"
                onClick={onClearBuiltStructures}
                className="px-3 py-1.5 text-xs font-bold bg-[#7f1d1d] hover:bg-[#991b1b] text-white rounded cursor-pointer"
              >
                清除所有自建結構
              </button>
            </div>

            <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-2.5 pr-1">
              {STRUCTURE_CATALOG.map((entry) => {
                const badge = BUILD_CAT_BADGE[entry.category];
                return (
                  <div
                    key={entry.id}
                    className="p-3 bg-[#120e0b] border border-white/10 rounded flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-[#fde68a]">
                          {entry.name}
                        </span>
                        <span className={`text-[10px] px-1.5 py-0.5 rounded border ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#bfa98a] mt-0.5">
                        {entry.desc}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onBuildStructure(entry.id)}
                        className="px-3 py-1.5 text-xs font-bold bg-[#d9a74a] text-[#1a120b] hover:bg-[#e7ba61] rounded cursor-pointer whitespace-nowrap"
                      >
                        一鍵建造
                      </button>
                      <button
                        type="button"
                        onClick={() => onGiveItem(entry.itemId, 1)}
                        className="px-2.5 py-1.5 text-xs font-bold bg-[#2c2218] text-[#fde68a] hover:bg-[#3d2e21] border border-[#c49a5c]/40 rounded cursor-pointer whitespace-nowrap"
                      >
                        領道具
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 3: Summon Specific Creatures */}
        {tab === 'summon' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            <div className="flex items-center justify-between mb-3">
              <div className="text-xs text-[#bfa98a]">
                將在角色前方空地招喚指定生物（目前場上存活生物：
                <span className="text-[#fde68a] font-bold tabular-nums ml-1">
                  {activeActorCount}
                </span>
                ）
              </div>
              <button
                type="button"
                onClick={onClearActors}
                className="px-3 py-1.5 text-xs font-bold bg-[#7f1d1d] hover:bg-[#991b1b] text-white rounded cursor-pointer"
              >
                清除場上所有生物
              </button>
            </div>

            <div className="flex-1 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-2.5 pr-1">
              {ACTOR_CATALOG.map((entry) => {
                const badge = ACTOR_BADGE[entry.category];
                return (
                  <div
                    key={entry.kind}
                    className="p-3 bg-[#120e0b] border border-white/10 rounded flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-bold text-[#f5efe2]">
                          {entry.name}
                        </span>
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded border ${badge.cls}`}
                        >
                          {badge.label}
                        </span>
                        <span className="text-[11px] text-[#d9c39b] tabular-nums">
                          HP {entry.hp}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#bfa98a] mt-0.5">
                        {entry.desc}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => onSummonActor(entry.kind, 1)}
                        className="px-3 py-1.5 text-xs font-bold bg-[#d9a74a] text-[#1a120b] hover:bg-[#e7ba61] rounded cursor-pointer whitespace-nowrap"
                      >
                        招喚 ×1
                      </button>
                      <button
                        type="button"
                        onClick={() => onSummonActor(entry.kind, 3)}
                        className="px-2.5 py-1.5 text-xs font-bold bg-[#2c2218] text-[#fde68a] hover:bg-[#3d2e21] border border-[#c49a5c]/40 rounded cursor-pointer whitespace-nowrap"
                      >
                        ×3
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

