import React, { useState } from 'react';
import { validateCharacterName } from '../game/rules';
import type { Gender } from '../game/types';

interface TitleScreenProps {
  hasSave: boolean;
  onStartNew: () => void;
  onContinue: () => void;
  onEnterTestWorld: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  hasSave,
  onStartNew,
  onContinue,
  onEnterTestWorld,
}) => {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between p-10 md:p-14">
      {/* Subtle dark ink scrim on left third for crisp typography over live 3D Chang'an flyover */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(105deg, rgba(14,11,8,0.82) 0%, rgba(14,11,8,0.48) 38%, rgba(14,11,8,0.08) 72%, rgba(14,11,8,0.35) 100%)',
        }}
      />

      {/* Top-Left Title Emblem & Primary CTA in negative space */}
      <div className="relative z-10 max-w-md pt-6 pointer-events-auto">
        {/* Custom inline SVG Han Imperial Seal + Brushstroke Title Lockup */}
        <svg
          viewBox="0 0 380 148"
          className="w-[320px] md:w-[370px] h-auto mb-6"
          role="img"
          aria-label="漢武長安錄"
        >
          {/* Imperial vermilion jade seal crest */}
          <rect
            x="4"
            y="14"
            width="54"
            height="54"
            rx="4"
            fill="#8c241b"
            stroke="#d9a74a"
            strokeWidth="2.5"
          />
          <rect
            x="9"
            y="19"
            width="44"
            height="44"
            rx="2"
            fill="none"
            stroke="#f4d898"
            strokeWidth="1"
            opacity="0.7"
          />
          <text
            x="31"
            y="49"
            textAnchor="middle"
            fill="#f7e7c4"
            fontSize="24"
            fontWeight="900"
            className="font-han-serif"
          >
            漢
          </text>

          {/* Horizontal bronze cloud-scroll motif */}
          <path
            d="M 72 24 L 352 24 M 72 96 L 310 96"
            stroke="#c49a5c"
            strokeWidth="1.5"
            opacity="0.7"
          />
          <path
            d="M 352 24 C 362 24, 366 32, 358 38 C 350 44, 342 36, 348 30"
            fill="none"
            stroke="#d9a74a"
            strokeWidth="1.6"
          />

          {/* Main title calligraphy */}
          <text
            x="72"
            y="78"
            fill="#f7f0e1"
            fontSize="50"
            fontWeight="900"
            letterSpacing="6"
            className="font-han-serif"
            style={{
              paintOrder: 'stroke fill',
              stroke: '#1a120b',
              strokeWidth: '5px',
            }}
          >
            漢武長安錄
          </text>

          {/* Subtle era subtitle */}
          <text
            x="74"
            y="124"
            fill="#d9c39b"
            fontSize="14"
            letterSpacing="4"
            className="font-han-serif"
          >
            建元元年 · 西漢三維開放世界冒險
          </text>
        </svg>

        <div className="flex flex-col gap-3 w-64">
          <button
            type="button"
            data-start="true"
            onClick={onStartNew}
            className="px-6 py-3.5 text-base font-bold tracking-widest text-[#1a120b] bg-[#d9a74a] hover:bg-[#e7ba61] active:scale-[0.99] transition-all rounded border border-[#f5d896] shadow-lg cursor-pointer whitespace-nowrap"
          >
            遊戲開始
          </button>

          {hasSave && (
            <button
              type="button"
              onClick={onContinue}
              className="px-6 py-3 text-sm font-medium tracking-widest text-[#f5efe2] bg-[rgba(24,18,13,0.88)] hover:bg-[rgba(42,31,22,0.95)] transition-colors rounded border border-[#c49a5c]/50 cursor-pointer whitespace-nowrap"
            >
              繼續旅途
            </button>
          )}

          <button
            type="button"
            data-test-world="true"
            onClick={onEnterTestWorld}
            className="px-6 py-3 text-sm font-bold tracking-widest text-[#fde68a] bg-[rgba(42,24,20,0.9)] hover:bg-[rgba(63,36,30,0.96)] transition-colors rounded border border-[#d9a74a]/65 cursor-pointer whitespace-nowrap flex items-center justify-center gap-2"
          >
            <span>測試世界</span>
            <span className="text-[10px] font-normal text-[#c49a5c]">設計者專用</span>
          </button>
        </div>
      </div>

      {/* Flat borderless bottom control hint with clean legibility */}
      <div className="relative z-10 text-xs tracking-wider text-[#f3e6cf] drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
        WASD 移動 · Ctrl / 雙擊W 奔跑 · Space 跳躍 · C 攀爬 · G 互動 · Q 攻擊 · 1/2/3 五行陰陽技能 · V 切換屬性 · B 背包 · M 地圖 · K 常用功能 · L 任務
      </div>
    </div>
  );
};

interface IntroCreationProps {
  onConfirm: (name: string, gender: Gender) => void;
  onCancel: () => void;
}

const PROLOGUE_STEPS = [
  '後元三年春，漢景帝駕崩於未央宮，十六歲太子劉徹承繼大統，改元「建元」，史稱漢武帝。',
  '此時關中承文景之餘烈，街市繁華、豪強並起；未央宮與長樂宮之間，新政儒臣與黃老舊貴暗流湧動，西鄙山賊窺伺，長安入夜更有繡衣使者巡行街巷。',
  '你乃一介身懷五行陰陽武藝之行者，身無長物，正沿長安南郊霸陵古道歸返城內住屋。啟程前，請先定下你的名號。',
];

export const IntroCreationModal: React.FC<IntroCreationProps> = ({
  onConfirm,
  onCancel,
}) => {
  const [step, setStep] = useState(0);
  const [gender, setGender] = useState<Gender>('男');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);

  const isCreationStep = step >= PROLOGUE_STEPS.length;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateCharacterName(name);
    if (!check.valid) {
      setError(check.error || '姓名格式不符');
      return;
    }
    setError(null);
    onConfirm(name.trim(), gender);
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-6"
      style={{ backgroundColor: 'rgba(11, 9, 7, 0.86)' }}
    >
      <div className="w-full max-w-xl bg-[#18130f] border border-[#c49a5c]/50 rounded-md p-8 shadow-2xl">
        <div className="text-xs tracking-[0.25em] text-[#c49a5c] mb-2">
          序章引導 · 《漢書》建元元年
        </div>

        {!isCreationStep ? (
          <div>
            <h2 className="font-han-serif text-2xl font-bold text-[#f5efe2] mb-5">
              大漢風雲起長安
            </h2>
            <p className="text-[#e7dcc8] text-base leading-relaxed min-h-[104px]">
              {PROLOGUE_STEPS[step]}
            </p>
            <div className="mt-8 flex items-center justify-between">
              <button
                type="button"
                onClick={onCancel}
                className="px-4 py-2 text-sm text-[#c2b299] hover:text-[#f5efe2] cursor-pointer"
              >
                返回標題
              </button>
              <button
                type="button"
                onClick={() => setStep((s) => s + 1)}
                className="px-6 py-2.5 text-sm font-bold tracking-widest bg-[#d9a74a] text-[#1a120b] hover:bg-[#e7ba61] rounded cursor-pointer"
              >
                {step < PROLOGUE_STEPS.length - 1 ? '繼續閱讀' : '創建角色'}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit}>
            <h2 className="font-han-serif text-2xl font-bold text-[#f5efe2] mb-2">
              定名入關中
            </h2>
            <p className="text-xs text-[#bfa98a] mb-6">
              所選性別不影響劇情體驗。初入長安時身無任何道具，皆須沿途親手拾取。
            </p>

            <div className="mb-5">
              <div className="text-sm text-[#e7dcc8] mb-2">選擇性別</div>
              <div className="grid grid-cols-2 gap-3">
                {(['男', '女'] as Gender[]).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setGender(g)}
                    className={`py-2.5 text-sm font-bold rounded border transition-colors cursor-pointer ${
                      gender === g
                        ? 'bg-[#8c241b] border-[#d9a74a] text-[#fff6e5]'
                        : 'bg-[#211a14] border-[#524333] text-[#c4b59d] hover:border-[#c49a5c]'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div className="mb-6">
              <label
                htmlFor="character-name-input"
                className="block text-sm text-[#e7dcc8] mb-2"
              >
                角色名稱（不分姓名字，3 至 20 個漢字）
              </label>
              <input
                id="character-name-input"
                type="text"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="例如：長安游俠兒"
                maxLength={20}
                className="w-full px-4 py-2.5 bg-[#0f0c09] border border-[#6e5940] focus:border-[#d9a74a] focus:outline-none rounded text-[#f5efe2] text-base"
              />
              {error && (
                <p role="alert" className="mt-2 text-xs text-[#f87171]">
                  {error}
                </p>
              )}
            </div>

            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => setStep(0)}
                className="px-4 py-2 text-sm text-[#c2b299] hover:text-[#f5efe2] cursor-pointer"
              >
                重讀序幕
              </button>
              <button
                type="submit"
                className="px-7 py-2.5 text-sm font-bold tracking-widest bg-[#d9a74a] text-[#1a120b] hover:bg-[#e7ba61] rounded cursor-pointer"
              >
                踏入長安城外小路
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
