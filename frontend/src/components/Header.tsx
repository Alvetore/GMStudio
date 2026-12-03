import React from 'react';
import {
  Volume2,
  VolumeX,
  Square,
  Play,
  Smartphone,
  SlidersHorizontal,
  Bookmark,
  FolderPlus,
  Grid,
  Swords,
  Activity,
  Scroll,
  Skull,
  Users,
  Dices,
  Save,
  Palette,
} from 'lucide-react';
import { YoutubeIcon } from './Icons';
import { getSoundEngine } from '../audio/SoundEngine';
import { isAndroidLocalMode } from '../audio/androidBridge';

export type AppTab =
  | 'mixer'
  | 'soundboard'
  | 'library'
  | 'presets'
  | 'combat'
  | 'encounters'
  | 'templates'
  | 'party';

interface TabSpec {
  id: AppTab;
  label: string;
  icon: React.ElementType;
  badge?: string;
  badgeClass?: string;
}

interface HeaderProps {
  masterVolume: number;
  isMasterMuted: boolean;
  onMasterVolumeChange: (vol: number) => void;
  onToggleMasterMute: () => void;
  activeCount: number;
  totalChannels: number;
  libraryCount: number;
  presetCount: number;
  onOpenYoutubeModal: () => void;
  onOpenMobileModal: () => void;
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  // Combat tracker side (hidden on remote sound consoles: their localStorage
  // belongs to the phone, not the GM's machine).
  showCombatTabs: boolean;
  isCombatActive: boolean;
  encounterCount: number;
  templateCount: number;
  partyCount: number;
  onOpenDiceRoller: () => void;
  onOpenDataModal: () => void;
  onOpenThemeModal: () => void;
}

// Layout, widest first. Every row wraps whole buttons, so nothing is ever
// clipped or squeezed at the widths in between:
//   >= lg     row 1: brand | transport | master | tools
//             row 2: [sound tabs] | [combat tabs] .......... stats (xl)
//   md – lg   row 1: brand | transport | master
//             row 2: "Звук" [sound tabs] ................. tools
//             row 3: "Бой"  [combat tabs]
//   < md      grid:  brand | master
//             row 2: transport buttons | tools   (tabs move to MobileNav)
// lg is where all eight tabs (946px) first fit on one line; the content
// column is capped at 1280px, so the stats cluster sits on the tab row,
// where it has room, rather than next to the labelled tools.
export const Header: React.FC<HeaderProps> = ({
  masterVolume,
  isMasterMuted,
  onMasterVolumeChange,
  onToggleMasterMute,
  activeCount,
  totalChannels,
  libraryCount,
  presetCount,
  onOpenYoutubeModal,
  onOpenMobileModal,
  activeTab,
  setActiveTab,
  showCombatTabs,
  isCombatActive,
  encounterCount,
  templateCount,
  partyCount,
  onOpenDiceRoller,
  onOpenDataModal,
  onOpenThemeModal,
}) => {
  const engine = getSoundEngine();
  const androidLocal = isAndroidLocalMode();

  const soundTabs: TabSpec[] = [
    {
      id: 'mixer',
      label: 'Микшер',
      icon: SlidersHorizontal,
      badge: activeCount > 0 ? String(activeCount) : undefined,
      badgeClass: 'bg-amber-400/15 text-amber-300',
    },
    { id: 'soundboard', label: 'Тачпад', icon: Grid },
    { id: 'library', label: 'Библиотека', icon: FolderPlus },
    { id: 'presets', label: 'Сцены', icon: Bookmark },
  ];

  const combatTabs: TabSpec[] = [
    {
      id: 'combat',
      label: 'Бой',
      icon: Swords,
      badge: isCombatActive ? 'АКТИВ' : undefined,
      badgeClass: 'bg-red-500/20 text-red-300',
    },
    {
      id: 'encounters',
      label: 'Энкаунтеры',
      icon: Scroll,
      badge: encounterCount > 0 ? String(encounterCount) : undefined,
    },
    {
      id: 'templates',
      label: 'Монстры',
      icon: Skull,
      badge: templateCount > 0 ? String(templateCount) : undefined,
    },
    {
      id: 'party',
      label: 'Партия',
      icon: Users,
      badge: partyCount > 0 ? String(partyCount) : undefined,
    },
  ];

  const renderTab = (tab: TabSpec) => {
    const Icon = tab.icon;
    const isActive = activeTab === tab.id;
    return (
      <button
        key={tab.id}
        type="button"
        onClick={() => setActiveTab(tab.id)}
        aria-current={isActive ? 'page' : undefined}
        className={`group inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl px-2.5 text-sm font-semibold transition-colors ${
          isActive
            ? 'bg-gradient-to-b from-amber-300 to-amber-500 text-[#221a06]'
            : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-100'
        }`}
      >
        <Icon
          className={`h-4 w-4 shrink-0 ${
            isActive ? 'text-[#221a06]' : 'text-slate-500 group-hover:text-amber-300'
          }`}
        />
        <span>{tab.label}</span>
        {tab.badge && (
          // Fixed-height pill: a badge must not make its tab taller than the others.
          <span
            className={`inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full px-1.5 text-[10px] font-bold leading-none ${
              isActive ? 'bg-black/20 text-black' : tab.badgeClass || 'bg-white/[0.06] text-slate-300'
            }`}
          >
            {tab.badge}
          </span>
        )}
      </button>
    );
  };

  const toolClass =
    'rpg-btn h-8 w-8 px-0 text-slate-300 hover:border-amber-400/40 hover:text-amber-200 sm:h-9 sm:w-9';

  // Rendered twice: on the top row where it has room (phones, >= lg), and on
  // the first tab line in between. Only one copy is visible at a time.
  const tools = (
    <>
      {showCombatTabs && (
        <>
          <button
            type="button"
            onClick={onOpenThemeModal}
            title="Выбрать визуальную тему оформления боя"
            aria-label="Тема оформления"
            className={toolClass}
          >
            <Palette className="h-4 w-4 text-purple-300" />
          </button>
          <button
            type="button"
            onClick={onOpenDiceRoller}
            title="Открыть дайс-роллер"
            aria-label="Кубики"
            className={toolClass}
          >
            <Dices className="h-4 w-4 text-amber-300" />
          </button>
          <button
            type="button"
            onClick={onOpenDataModal}
            title="Экспорт, импорт и резервная копия трекера"
            aria-label="Бэкап"
            className={toolClass}
          >
            <Save className="h-4 w-4 text-sky-300" />
          </button>
          <span className="mx-0.5 hidden h-5 w-px bg-white/10 lg:block" aria-hidden="true" />
        </>
      )}
      <button
        type="button"
        onClick={onOpenMobileModal}
        title="Подключить Android-пульт по Wi-Fi или перенести библиотеку"
        aria-label="Android Пульт"
        className="rpg-btn h-8 w-8 px-0 text-sky-300 hover:border-sky-400/40 hover:text-sky-200 sm:h-9 sm:w-9 xl:w-auto xl:px-3"
      >
        <Smartphone className="h-4 w-4" />
        <span className="hidden xl:inline">Android Пульт</span>
      </button>
      {!androidLocal && (
        <button
          type="button"
          onClick={onOpenYoutubeModal}
          title="Скачать музыку с YouTube"
          aria-label="YouTube"
          className="rpg-btn h-8 w-8 border-red-500/25 bg-red-500/10 px-0 text-red-300 hover:border-red-400/50 hover:bg-red-500/20 hover:text-red-200 sm:h-9 sm:w-9 xl:w-auto xl:px-3"
        >
          <YoutubeIcon className="h-4 w-4" />
          <span className="hidden xl:inline">YouTube</span>
        </button>
      )}
    </>
  );

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-[#090c13]/90 shadow-[0_18px_50px_-30px_rgba(0,0,0,1)] backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-2 sm:px-6">
        {/* Row 1: brand, transport, master volume, tools */}
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 md:flex md:flex-wrap md:items-center">
          <div className="order-1 flex min-w-0 items-center gap-2.5 sm:gap-3">
            <div className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-amber-400/40 bg-[#090c13] shadow-glow-gold">
              <svg viewBox="0 0 64 64" className="h-9 w-9" aria-hidden="true">
                <defs>
                  <linearGradient id="hdr-gm-gold" x1="12" y1="8" x2="52" y2="56" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#fde68a" />
                    <stop offset="50%" stopColor="#f59e0b" />
                    <stop offset="100%" stopColor="#d97706" />
                  </linearGradient>
                </defs>
                <polygon points="32,7 54,19.5 54,44.5 32,57 10,44.5 10,19.5" fill="url(#hdr-gm-gold)" stroke="#090c13" strokeWidth="2" strokeLinejoin="round" />
                <polygon points="32,16 49,32 32,48 15,32" fill="#090c13" stroke="#090c13" strokeWidth="1.5" strokeLinejoin="round" />
                <rect x="20" y="29" width="2.6" height="6" rx="1.3" fill="#fbbf24" />
                <rect x="24.3" y="24" width="2.6" height="16" rx="1.3" fill="#fde68a" />
                <rect x="28.6" y="20" width="2.6" height="24" rx="1.3" fill="#fde68a" />
                <rect x="32.8" y="20" width="2.6" height="24" rx="1.3" fill="#fde68a" />
                <rect x="37.1" y="24" width="2.6" height="16" rx="1.3" fill="#fde68a" />
                <rect x="41.4" y="29" width="2.6" height="6" rx="1.3" fill="#fbbf24" />
                <polygon points="32,27.5 33.6,31 37,32 33.6,33 32,36.5 30.4,33 27,32 30.4,31" fill="#34d399" />
              </svg>
              <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-emerald-400 ring-4 ring-[#090c13]" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate text-lg font-bold tracking-normal text-white font-rpg sm:text-xl sm:tracking-[0.08em]">
                  GM Studio
                </h1>
                <span className="hidden rounded-md border border-amber-400/25 bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-amber-300 xl:inline">
                  16ch
                </span>
              </div>
              <div className="mt-0.5 flex items-center gap-2 whitespace-nowrap text-[11px] text-slate-500">
                <span
                  className={`inline-flex items-center gap-1.5 ${
                    activeCount > 0 ? 'text-emerald-400' : 'text-slate-500'
                  }`}
                >
                  <span
                    className={`h-1.5 w-1.5 rounded-full ${
                      activeCount > 0 ? 'animate-pulse bg-emerald-400' : 'bg-slate-600'
                    }`}
                  />
                  {activeCount > 0 ? `${activeCount} активно` : 'Тишина в эфире'}
                </span>
                <span className="hidden text-slate-700 sm:inline">/</span>
                <span className="hidden sm:inline">{totalChannels} каналов</span>
              </div>
            </div>
          </div>

          <div className="order-2 flex h-9 items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.025] px-2 sm:px-3 md:order-4">
            <button
              type="button"
              onClick={onToggleMasterMute}
              title={isMasterMuted ? 'Включить звук' : 'Заглушить мастер'}
              aria-label={isMasterMuted ? 'Включить звук' : 'Заглушить мастер'}
              aria-pressed={isMasterMuted}
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/[0.05] hover:text-amber-300"
            >
              {isMasterMuted ? (
                <VolumeX className="h-4 w-4 text-red-400" />
              ) : (
                <Volume2 className="h-4 w-4 text-amber-300" />
              )}
            </button>
            <input
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={isMasterMuted ? 0 : masterVolume}
              onChange={(e) => onMasterVolumeChange(parseFloat(e.target.value))}
              className="w-14 min-w-0 sm:w-20"
              aria-label="Общая громкость"
            />
            <span className="hidden w-8 shrink-0 text-right font-mono text-[11px] text-slate-400 sm:inline">
              {Math.round((isMasterMuted ? 0 : masterVolume) * 100)}%
            </span>
          </div>

          {/* Transport and tools share one line on phones. From md the wrapper
              dissolves (display: contents) and both become items of this row. */}
          <div className="order-3 col-span-2 flex flex-wrap items-center gap-x-3 gap-y-2 md:contents">
            <div className="flex flex-auto items-center gap-2 md:order-3 md:ml-auto md:flex-none">
              <button
                type="button"
                onClick={() => engine.playAll()}
                title="Запустить все загруженные звуки"
                className="rpg-btn h-9 flex-1 whitespace-nowrap px-2 text-emerald-300 hover:border-emerald-400/40 hover:text-emerald-200 sm:flex-none sm:px-3"
              >
                <Play className="h-3.5 w-3.5 fill-current" />
                <span>Старт</span>
              </button>
              <button
                type="button"
                onClick={() => engine.stopAll(1.2)}
                title="Плавно остановить все каналы"
                className="rpg-btn h-9 flex-1 whitespace-nowrap border-red-500/25 bg-red-500/10 px-2 text-red-300 hover:border-red-400/50 hover:bg-red-500/20 hover:text-red-200 sm:flex-none sm:px-3"
              >
                <Square className="h-3.5 w-3.5 fill-current" />
                <span>Стоп всё</span>
              </button>
            </div>
            <div className="ml-auto flex items-center justify-end gap-0 sm:gap-1.5 md:order-5 md:hidden lg:flex">
              {tools}
            </div>
          </div>
        </div>

        {/* Row 2: tabs, grouped as sound | combat */}
        <nav aria-label="Разделы" className="hidden flex-wrap items-center gap-x-2 gap-y-1 md:flex">
          <div className="flex items-center gap-1">
            <span className="rpg-kicker mr-2 lg:hidden">Звук</span>
            {soundTabs.map(renderTab)}
          </div>

          {/* Tools ride the first tab line until the top row has room for them */}
          <div className="ml-auto flex items-center justify-end gap-1.5 md:flex lg:hidden">
            {tools}
          </div>

          {showCombatTabs && (
            <>
              <span className="mx-1 hidden h-6 w-px bg-white/10 lg:block" aria-hidden="true" />
              <div className="flex basis-full items-center gap-1 lg:basis-0">
                <span className="rpg-kicker mr-2 lg:hidden">Бой</span>
                {combatTabs.map(renderTab)}
              </div>
            </>
          )}

          <div className="ml-auto hidden items-center gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3 py-1.5 xl:flex">
            <div className="flex items-center gap-1.5" title="Активные каналы">
              <Activity
                className={`h-3.5 w-3.5 ${activeCount > 0 ? 'text-emerald-400' : 'text-slate-600'}`}
              />
              <span className="font-mono text-xs font-semibold text-slate-100">
                {activeCount}
                <span className="text-slate-600">/{totalChannels}</span>
              </span>
            </div>
            <span className="h-4 w-px bg-white/10" />
            <div className="flex items-center gap-1.5" title="Треков в библиотеке">
              <FolderPlus className="h-3.5 w-3.5 text-sky-400" />
              <span className="font-mono text-xs font-semibold text-slate-100">{libraryCount}</span>
            </div>
            <span className="h-4 w-px bg-white/10" />
            <div className="flex items-center gap-1.5" title="Сохранённых сцен">
              <Bookmark className="h-3.5 w-3.5 text-amber-400" />
              <span className="font-mono text-xs font-semibold text-slate-100">{presetCount}</span>
            </div>
          </div>
        </nav>
      </div>
    </header>
  );
};
