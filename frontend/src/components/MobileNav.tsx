import React from 'react';
import {
  SlidersHorizontal,
  Grid,
  FolderPlus,
  Bookmark,
  Swords,
  Scroll,
  Skull,
  Users,
} from 'lucide-react';
import type { AppTab } from './Header';

interface MobileNavProps {
  activeTab: AppTab;
  setActiveTab: (tab: AppTab) => void;
  activeCount: number;
  showCombatTabs: boolean;
}

// Two lines of four on phones (sound above combat), one line of eight from
// sm. Every tab keeps a quarter of the width, so no label is ever squeezed
// into wrapping.
export const MobileNav: React.FC<MobileNavProps> = ({
  activeTab,
  setActiveTab,
  activeCount,
  showCombatTabs,
}) => {
  const tabs: { id: AppTab; label: string; icon: React.ElementType }[] = [
    { id: 'mixer', label: 'Микшер', icon: SlidersHorizontal },
    { id: 'soundboard', label: 'Тачпад', icon: Grid },
    { id: 'library', label: 'Звуки', icon: FolderPlus },
    { id: 'presets', label: 'Сцены', icon: Bookmark },
  ];

  if (showCombatTabs) {
    tabs.push(
      { id: 'combat', label: 'Бой', icon: Swords },
      { id: 'encounters', label: 'Энкаунтеры', icon: Scroll },
      { id: 'templates', label: 'Монстры', icon: Skull },
      { id: 'party', label: 'Партия', icon: Users }
    );
  }

  return (
    <nav
      aria-label="Разделы"
      className="fixed bottom-0 left-0 right-0 z-40 flex flex-wrap items-center border-t border-white/[0.07] bg-[#090c13]/95 px-1 py-1 shadow-[0_-18px_45px_-25px_rgba(0,0,0,1)] backdrop-blur-xl md:hidden"
    >
      {tabs.map((tab, index) => {
        const Icon = tab.icon;
        const isActive = activeTab === tab.id;
        const startsCombatGroup = tab.id === 'combat';

        return (
          <React.Fragment key={tab.id}>
            {startsCombatGroup && (
              <span className="mx-1 hidden h-6 w-px bg-white/10 sm:block" aria-hidden="true" />
            )}
            <button
              type="button"
              onClick={() => setActiveTab(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex basis-1/4 flex-col items-center justify-center gap-0.5 rounded-xl px-1 py-1.5 transition-colors sm:basis-0 sm:flex-1 ${
                isActive ? 'text-amber-300' : 'text-slate-500 hover:text-slate-200'
              }`}
            >
              {isActive && (
                <span
                  className={`absolute inset-x-4 h-px bg-gradient-to-r from-transparent via-amber-300/80 to-transparent ${
                    // Phones show two rows: a top line of a second-row tab lies
                    // on the row boundary and reads as an underline of the tab above.
                    index >= 4 ? 'bottom-0 sm:bottom-auto sm:top-0' : 'top-0'
                  }`}
                />
              )}
              <span className="relative">
                <Icon className={`h-5 w-5 ${isActive ? 'scale-105' : ''}`} />
                {tab.id === 'mixer' && activeCount > 0 && (
                  <span className="absolute -right-2.5 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-amber-400 font-mono text-[9px] font-bold text-[#211906]">
                    {activeCount}
                  </span>
                )}
              </span>
              <span className={`max-w-full truncate text-[10px] tracking-tight ${isActive ? 'font-bold' : ''}`}>
                {tab.label}
              </span>
            </button>
          </React.Fragment>
        );
      })}
    </nav>
  );
};
