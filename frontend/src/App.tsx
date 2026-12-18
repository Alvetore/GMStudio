import React, { lazy, Suspense, useState, useEffect, useCallback } from 'react';
import { UploadCloud, CheckCircle2, Loader2, AlertCircle } from 'lucide-react';
import { Header, AppTab } from './components/Header';
import { MixerPanel } from './components/MixerPanel';
import { TouchSoundboard } from './components/TouchSoundboard';
import { LibraryPanel } from './components/LibraryPanel';
import { PresetPanel } from './components/PresetPanel';
import { MobileNav } from './components/MobileNav';
import { YoutubeModal } from './components/YoutubeModal';
import { MobileConnectModal } from './components/MobileConnectModal';
import { DiceRollerModal } from './components/common/DiceRollerModal';
import { DataManagementModal } from './components/common/DataManagementModal';
import { ThemePickerModal } from './components/common/ThemePickerModal';
import { getSoundEngine, ChannelState } from './audio/SoundEngine';
import { getClientRole } from './audio/clientRole';
import { apiFetch, isAndroidLocalMode } from './audio/androidBridge';
import { useRemoteHostBridge } from './audio/useRemoteHostBridge';
import { AudioTrack, Preset, PresetSlot, AppInfo } from './types';
import {
  CreatureTemplate,
  PartyMember,
  Encounter,
  ActiveCombatState,
  Combatant,
} from './types/combat';
import { CatalogMonster } from './types/bestiary';
import { Storage, STORAGE_KEYS, onStorageSaveError } from './utils/storage';
import { rollInitiativeForSystem } from './utils/dice';
import { convertCatalogMonsterToTemplate } from './utils/catalogToTemplate';
import {
  createCombatantsFromEncounter,
  getMaxExistingCombatantNumber,
  sortCombatantsForPreparation,
  sortCombatantsPreservingTurn,
} from './utils/combatUtils';
import { syncPartyHpWithCombat, syncCombatHpWithMember } from './utils/partySync';
import { cloneStatblock } from './utils/statblock';
import { makeLogId } from './utils/turnEngine';
import { useCombatHistory } from './utils/useCombatHistory';
import { isPreset } from './utils/presetValidation';
import { ENCOUNTER_SOUND_CROSSFADE_DEFAULT, resolveEncounterSound, shouldAutoPlayEncounterSound } from './utils/encounterSound';
import { AddToCombatOptions } from './components/combat/AddToCombatModal';
import { CombatSoundtrack, GameSoundtrack } from './components/combat/CombatSoundtrack';
import { THEMES, ThemeId } from './types/theme';

// Combat views are heavy (the bestiary chunk alone is megabytes), so they
// stay behind lazy imports exactly like they were in IniTracker.
const TemplatesView = lazy(() =>
  import('./components/templates/TemplatesView').then((module) => ({ default: module.TemplatesView }))
);
const PartyView = lazy(() =>
  import('./components/party/PartyView').then((module) => ({ default: module.PartyView }))
);
const EncountersView = lazy(() =>
  import('./components/encounters/EncountersView').then((module) => ({
    default: module.EncountersView,
  }))
);
const CombatTrackerView = lazy(() =>
  import('./components/combat/CombatTrackerView').then((module) => ({
    default: module.CombatTrackerView,
  }))
);

const SOUND_STOP_ON_COMBAT_END_KEY = 'dnd_init_sound_stop_v1';
const THEME_STORAGE_KEY = 'ttrpg_theme_v1';

function readStoredTheme(): ThemeId {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    return THEMES.some((theme) => theme.id === stored) ? (stored as ThemeId) : 'fantasy';
  } catch {
    return 'fantasy';
  }
}

function readStoredStopOnCombatEnd(): boolean {
  try {
    return localStorage.getItem(SOUND_STOP_ON_COMBAT_END_KEY) === 'true';
  } catch {
    return false;
  }
}

export const App: React.FC = () => {
  const engine = getSoundEngine();
  const isRemote = getClientRole() === 'remote';

  // ==================== Sound player state (RPGMusic) ====================
  const [channels, setChannels] = useState<ChannelState[]>([]);
  const [library, setLibrary] = useState<AudioTrack[]>([]);
  const [presets, setPresets] = useState<Preset[]>([]);
  const [brokenPresetIds, setBrokenPresetIds] = useState<string[]>([]);
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);

  const [masterVolume, setMasterVolume] = useState<number>(0.8);
  const [isMasterMuted, setIsMasterMuted] = useState<boolean>(false);
  const [hostConnected, setHostConnected] = useState<boolean>(true);

  const handleMasterVolumeChange = useCallback((volume: number) => {
    setMasterVolume(volume);
    engine.setMasterVolume(volume);
  }, [engine]);

  const handleToggleMasterMute = useCallback(() => {
    setIsMasterMuted(engine.toggleMasterMute());
  }, [engine]);

  const [activeTab, setActiveTab] = useState<AppTab>('mixer');
  const [isYoutubeModalOpen, setIsYoutubeModalOpen] = useState(false);
  const [isMobileModalOpen, setIsMobileModalOpen] = useState(false);
  const [selectedSlotForAssign, setSelectedSlotForAssign] = useState<number | null>(null);

  // Use the ID for selection even when two presets share a name.
  const [lastPreset, setLastPreset] = useState<Preset | null>(null);

  // Global Drag & Drop audio state
  const [isDraggingFile, setIsDraggingFile] = useState(false);
  const [isUploadingDropped, setIsUploadingDropped] = useState(false);
  const [dropToastMessage, setDropToastMessage] = useState<string | null>(null);
  const [dropToastIsError, setDropToastIsError] = useState(false);

  const showInfoToast = useCallback((message: string, isError: boolean = false) => {
    setDropToastIsError(isError);
    setDropToastMessage(message);
    setTimeout(() => setDropToastMessage(null), 4000);
  }, []);

  const handleGlobalDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer.types.includes('Files')) {
      setIsDraggingFile(true);
    }
  };

  const handleGlobalDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.currentTarget === e.target) {
      setIsDraggingFile(false);
    }
  };

  const handleGlobalDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDraggingFile(false);

    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;

    const audioExtensions = ['.mp3', '.wav', '.ogg', '.flac', '.m4a', '.webm', '.aac', '.opus'];
    const validFiles = Array.from(files).filter((file) => {
      const ext = '.' + file.name.split('.').pop()?.toLowerCase();
      return audioExtensions.includes(ext);
    });

    if (validFiles.length === 0) return;

    setIsUploadingDropped(true);
    let uploaded = 0;
    try {
      for (const file of validFiles) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('filename', file.name);
        formData.append('category', 'Local');
        formData.append('tags', 'upload,dragdrop');
        const res = await apiFetch('/api/upload', {
          method: 'POST',
          body: formData,
        });
        if (!res.ok) {
          let detail = '';
          try {
            detail = (await res.json()).detail || '';
          } catch {
            // ignore non-JSON error body
          }
          throw new Error(detail || `Ошибка загрузки (HTTP ${res.status})`);
        }
        uploaded += 1;
      }
      await fetchLibrary();
      showInfoToast(`Добавлено треков в библиотеку: ${uploaded}`);
    } catch (err) {
      console.error('Drag & Drop upload failed:', err);
      showInfoToast(err instanceof Error ? err.message : 'Не удалось загрузить файлы', true);
    } finally {
      setIsUploadingDropped(false);
    }
  };

  // Subscribe to SoundEngine channels state
  useEffect(() => {
    const unsubscribe = engine.subscribe((newStates) => {
      setChannels([...newStates]);
      setMasterVolume(engine.getMasterVolume());
      setIsMasterMuted(engine.getMasterMuted());
      setHostConnected(engine.isHostConnected());
    });
    return () => unsubscribe();
  }, [engine]);

  // Stop Web Audio / cancel VU animation / close remote WebSocket when closing
  // the tab or Electron window (kept off React StrictMode unmount).
  useEffect(() => {
    const handlePageHide = () => {
      engine.destroy();
    };
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('beforeunload', handlePageHide);
    return () => {
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('beforeunload', handlePageHide);
    };
  }, [engine]);

  // Fetch initial data
  const fetchLibrary = useCallback(async () => {
    try {
      const res = await apiFetch('/api/library');
      if (res.ok) {
        const data = await res.json();
        setLibrary(data);
      } else {
        showInfoToast('Не удалось прочитать библиотеку. Проверьте файл library.json.', true);
      }
    } catch (e) {
      console.warn('Could not fetch library:', e);
    }
  }, [showInfoToast]);

  const fetchPresets = useCallback(async () => {
    try {
      const res = await apiFetch('/api/presets');
      if (res.ok) {
        const data: unknown[] = await res.json();
        const valid = data.filter((p): p is Preset => isPreset(p) && !!p.id);
        setPresets(valid);
        const broken = data.filter((p) => !isPreset(p) || !p.id);
        setBrokenPresetIds(broken.flatMap((p) =>
          p && typeof p === 'object' && 'id' in p && typeof p.id === 'string' && p.id &&
          !valid.some((preset) => preset.id === p.id) ? [p.id] : []
        ));
        if (broken.length) showInfoToast(`Повреждённых сцен пропущено: ${broken.length}`, true);
      } else {
        showInfoToast('Не удалось прочитать сцены. Проверьте файл presets.json.', true);
      }
    } catch (e) {
      console.warn('Could not fetch presets:', e);
    }
  }, [showInfoToast]);

  const fetchInfo = useCallback(async () => {
    try {
      const res = await apiFetch('/api/info');
      if (res.ok) {
        const data = await res.json();
        setAppInfo(data);
      }
    } catch (e) {
      console.warn('Could not fetch app info:', e);
    }
  }, []);

  // Stable callback: YoutubeModal keeps its 1-second status polling interval
  // alive instead of restarting it on every App render.
  const handleDownloaded = useCallback(() => {
    fetchLibrary();
  }, [fetchLibrary]);

  useEffect(() => {
    fetchLibrary();
    fetchPresets();
    fetchInfo();
  }, [fetchLibrary, fetchPresets, fetchInfo]);

  // The native Android shell emits this after a QR-initiated library
  // transfer has been downloaded and unpacked on the phone.
  useEffect(() => {
    const handleAndroidLibraryUpdated = (event: Event) => {
      const detail = (event as CustomEvent<{ tracks?: number }>).detail || {};
      fetchLibrary();
      fetchPresets();
      showInfoToast(
        typeof detail.tracks === 'number'
          ? `Перенесено треков с ПК: ${detail.tracks}`
          : 'Библиотека обновлена'
      );
    };

    const handleAndroidOpenLibrary = () => setActiveTab('library');

    window.addEventListener('rpg-android-library-updated', handleAndroidLibraryUpdated);
    window.addEventListener('rpg-android-open-library', handleAndroidOpenLibrary);
    return () => {
      window.removeEventListener('rpg-android-library-updated', handleAndroidLibraryUpdated);
      window.removeEventListener('rpg-android-open-library', handleAndroidOpenLibrary);
    };
  }, [fetchLibrary, fetchPresets, showInfoToast]);

  // Keyboard hotkeys for Game Master (Keys 1-9 toggle play on slots 1-9,
  // Esc stops all, M toggles master mute). Combat hotkeys (Space = next
  // turn) live inside CombatTrackerView, which is only mounted on the
  // combat tab. While any tracker modal is open its own Escape handling
  // wins, so music hotkeys step aside.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Don't trigger while typing, but keep hotkeys working after the user
      // touched a volume/seek slider (those are INPUT[type=range]).
      const target = e.target as HTMLElement;
      const tag = target.tagName;
      const isTextInput =
        tag === 'INPUT' &&
        !['range', 'checkbox', 'radio', 'button', 'submit'].includes(
          (target as HTMLInputElement).type
        );
      if (isTextInput || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) {
        return;
      }
      if (e.repeat) return;
      if (document.querySelector('[role="dialog"]')) return;

      if (e.key === 'Escape') {
        engine.stopAll(1.0);
      } else if (e.key >= '1' && e.key <= '9') {
        const slotIdx = parseInt(e.key, 10) - 1;
        engine.togglePlay(slotIdx);
      } else if (e.key.toLowerCase() === 'm' && !e.ctrlKey) {
        const muted = engine.toggleMasterMute();
        setIsMasterMuted(muted);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [engine]);

  // Slot track assign
  const handleAssignTrackToSlot = (track: AudioTrack, slotIndex: number) => {
    engine.loadTrackToSlot(slotIndex, track, false);
    setActiveTab('mixer');
  };

  const handleSelectTrackForSlot = (slotIndex: number) => {
    setSelectedSlotForAssign(slotIndex);
    setActiveTab('library');
  };

  const handleDropTrack = (slotIndex: number, track: AudioTrack) => {
    engine.loadTrackToSlot(slotIndex, track, false);
  };

  const handleTrackDeleted = useCallback((trackId: string) => {
    engine.getStates().forEach((channel) => {
      if (channel.trackId === trackId) {
        engine.clearSlot(channel.id);
      }
    });
  }, [engine]);

  // Preset execution with crossfade
  const handleApplyPreset = (preset: Preset, crossfadeSec: number) => {
    engine.applyPreset(preset.slots, crossfadeSec, library);
    setLastPreset(preset);
  };

  useRemoteHostBridge({
    engine,
    library,
    isMasterMuted,
    onMasterVolumeChange: handleMasterVolumeChange,
    setIsMasterMuted,
  });

  // ==================== Combat tracker state (IniTracker) ====================
  const [templates, setTemplates] = useState<CreatureTemplate[]>([]);
  const [party, setParty] = useState<PartyMember[]>([]);
  const [encounters, setEncounters] = useState<Encounter[]>([]);
  const [combatState, setCombatState] = useState<ActiveCombatState | null>(null);
  const [gameMode, setGameMode] = useState(false);

  const saveCombat = (state: ActiveCombatState | null, synced: PartyMember[] | null) => {
    setCombatState(state);
    Storage.saveCombatState(state);
    if (synced) handleSaveParty(synced);
  };
  const { record, clearHistory, controls } = useCombatHistory(combatState, party, saveCombat);

  // Theme state (applies to the combat tab container only — the sound half
  // keeps its obsidian & gold look)
  const [currentTheme, setCurrentTheme] = useState<ThemeId>(readStoredTheme);
  const [isThemeOpen, setIsThemeOpen] = useState(false);

  // Remember the choice across restarts; other open tabs pick it up through
  // the storage listener below.
  useEffect(() => {
    try {
      localStorage.setItem(THEME_STORAGE_KEY, currentTheme);
    } catch {
      // Storage is full or blocked: the theme then lasts for this session.
    }
  }, [currentTheme]);

  // Global modals
  const [isDiceOpen, setIsDiceOpen] = useState(false);
  const [isDataModalOpen, setIsDataModalOpen] = useState(false);

  // localStorage quota overflow: saves stop working, so tell the user instead
  // of failing silently while they keep playing.
  const [storageWarning, setStorageWarning] = useState<string | null>(null);

  // Optional: fade the music out when an active combat is fully cleared.
  const [stopOnCombatEnd, setStopOnCombatEnd] = useState<boolean>(readStoredStopOnCombatEnd);

  useEffect(() => {
    try {
      localStorage.setItem(SOUND_STOP_ON_COMBAT_END_KEY, stopOnCombatEnd ? 'true' : 'false');
    } catch {
      // Storage is full or blocked: the preference still applies for this session.
    }
  }, [stopOnCombatEnd]);

  useEffect(() => {
    return onStorageSaveError(() => {
      setStorageWarning(
        'Часть изменений осталась только в памяти. Скачайте резервную копию до перезагрузки приложения.'
      );
    });
  }, []);

  // Load initial data (host only: a remote sound console has its own
  // localStorage that belongs to the phone, not the GM's machine)
  const loadAllData = useCallback(() => {
    clearHistory();
    setGameMode(false);
    setTemplates(Storage.getTemplates());
    setParty(Storage.getParty());
    setEncounters(Storage.getEncounters());
    setCombatState(Storage.getCombatState());
  }, [clearHistory]);

  useEffect(() => {
    if (!isRemote) {
      loadAllData();
    }
  }, [isRemote, loadAllData]);

  // Keep multiple open tabs in sync. The storage event is only fired in other tabs.
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key === 'ttrpg_theme_v1' && event.newValue) {
        if (THEMES.some((theme) => theme.id === event.newValue)) {
          setCurrentTheme((previous) =>
            previous === event.newValue ? previous : (event.newValue as ThemeId)
          );
        }
        return;
      }

      if (isRemote) return;
      if (event.key === STORAGE_KEYS.PARTY || event.key === STORAGE_KEYS.COMBAT) clearHistory();
      switch (event.key) {
        case STORAGE_KEYS.TEMPLATES: setTemplates(Storage.getTemplates()); break;
        case STORAGE_KEYS.PARTY: setParty(Storage.getParty()); break;
        case STORAGE_KEYS.ENCOUNTERS: setEncounters(Storage.getEncounters()); break;
        case STORAGE_KEYS.COMBAT: setCombatState(Storage.getCombatState()); break;
        case SOUND_STOP_ON_COMBAT_END_KEY: setStopOnCombatEnd(event.newValue === 'true'); break;
      }
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [isRemote, clearHistory]);

  // Sync to Storage on changes
  const handleSaveTemplates = (newTemplates: CreatureTemplate[]) => {
    setTemplates(newTemplates);
    Storage.saveTemplates(newTemplates);
  };

  const handleSaveParty = (newParty: PartyMember[]) => {
    setParty(newParty);
    Storage.saveParty(newParty);
  };

  const handleSaveEncounters = (newEncounters: Encounter[]) => {
    setEncounters(newEncounters);
    Storage.saveEncounters(newEncounters);
  };

  const handleUpdateCombatState = (
    newState: ActiveCombatState | null,
    options?: { partyOverride?: PartyMember[]; preparingEncounter?: boolean }
  ) => {
    if (newState === combatState) return;
    // Keep the journal bounded: every HP click rewrites the whole combat state to localStorage.
    const normalizedState = newState
      ? { ...newState, log: newState.log.slice(0, 200) }
      : null;
    const synced = normalizedState
      ? syncPartyHpWithCombat(options?.partyOverride ?? party, normalizedState.combatants)
      : null;
    const starting = normalizedState?.isActive && !combatState?.isActive;
    // Removing the final participant remains undoable. Reset retains the roster.
    const resetting = combatState?.isActive && !normalizedState?.isActive && !!normalizedState?.combatants.length;
    if (starting || resetting || !normalizedState || options?.preparingEncounter || options?.partyOverride) {
      clearHistory();
      if (!options?.partyOverride) setGameMode(!!starting && (isAndroidLocalMode() || window.innerWidth < 768));
    } else {
      record(normalizedState, synced);
    }
    saveCombat(normalizedState, synced);

    // Reset retains participants. Replacing the encounter owns its own music.
    if (combatState?.isActive && !normalizedState?.isActive && !options?.preparingEncounter && stopOnCombatEnd) {
      engine.stopAll(1.5);
      setLastPreset(null);
    }
  };

  // --- Templates Actions ---
  const handleSaveSingleTemplate = (tpl: CreatureTemplate) => {
    const existingIndex = templates.findIndex((t) => t.id === tpl.id);
    let updated: CreatureTemplate[];
    if (existingIndex !== -1) {
      updated = templates.map((t) => (t.id === tpl.id ? tpl : t));
    } else {
      updated = [tpl, ...templates];
    }
    handleSaveTemplates(updated);
  };

  const handleDeleteTemplate = (id: string) => {
    handleSaveTemplates(templates.filter((t) => t.id !== id));
  };

  const handleDuplicateTemplate = (tpl: CreatureTemplate) => {
    const duplicated: CreatureTemplate = {
      ...tpl,
      id: `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${tpl.name} (Копия)`,
      tags: [...tpl.tags],
      statblock: cloneStatblock(tpl.statblock),
      createdAt: Date.now(),
    };
    handleSaveTemplates([duplicated, ...templates]);
  };

  // --- Party Actions ---
  const handleSavePartyMember = (member: PartyMember) => {
    const existingIndex = party.findIndex((p) => p.id === member.id);
    let updated: PartyMember[];
    if (existingIndex !== -1) {
      updated = party.map((p) => (p.id === member.id ? member : p));
    } else {
      updated = [...party, member];
    }
    handleSaveParty(updated);
    if (existingIndex !== -1 && combatState) {
      const combatants = syncCombatHpWithMember(combatState.combatants, party[existingIndex], member);
      if (combatants) {
        handleUpdateCombatState({ ...combatState, combatants }, { partyOverride: updated });
      }
    }
  };

  const handleDeletePartyMember = (id: string) => {
    handleSaveParty(party.filter((p) => p.id !== id));
  };

  const handleHealAllParty = () => {
    const healed = party.map((p) => ({ ...p, currentHp: p.maxHp }));
    handleSaveParty(healed);

    if (!combatState) return;

    const healedById = new Map(healed.map((member) => [member.id, member]));
    let changed = false;
    const updatedCombatants = combatState.combatants.map((combatant) => {
      if (!combatant.sourcePartyMemberId) return combatant;
      const member = healedById.get(combatant.sourcePartyMemberId);
      if (!member) return combatant;
      if (combatant.hp.current === member.maxHp && combatant.hp.temp === 0 && !combatant.isDefeated) {
        return combatant;
      }
      changed = true;
      return {
        ...combatant,
        hp: { ...combatant.hp, current: member.maxHp, temp: 0 },
        isDefeated: false,
      };
    });

    if (!changed) return;

    handleUpdateCombatState(
      {
        ...combatState,
        combatants: updatedCombatants,
        log: [
          {
            id: makeLogId('heal-all'),
            timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            round: combatState.round,
            message: 'Долгий отдых: партия восстановила здоровье',
            type: 'heal',
          },
          ...combatState.log,
        ],
      },
      { partyOverride: healed }
    );
  };

  // --- Encounters Actions ---
  const handleSaveSingleEncounter = (enc: Encounter) => {
    const existingIndex = encounters.findIndex((e) => e.id === enc.id);
    let updated: Encounter[];
    if (existingIndex !== -1) {
      updated = encounters.map((e) => (e.id === enc.id ? enc : e));
    } else {
      updated = [enc, ...encounters];
    }
    handleSaveEncounters(updated);
  };

  const handleDeleteEncounter = (id: string) => {
    handleSaveEncounters(encounters.filter((e) => e.id !== id));
  };

  const handleDuplicateEncounter = (enc: Encounter) => {
    const duplicated: Encounter = {
      ...enc,
      id: `enc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: `${enc.title} (Копия)`,
      tags: [...enc.tags],
      monsters: enc.monsters.map((monster) => ({
        ...monster,
        statblock: cloneStatblock(monster.statblock),
      })),
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    handleSaveEncounters([duplicated, ...encounters]);
  };

  // --- Encounter sound integration ---
  // Snapshot the current mixer into a new server-side preset and return it,
  // so EncounterFormModal can link it to the encounter in one click.
  const handleCreatePresetFromMixer = useCallback(
    async (name: string): Promise<Preset | null> => {
      const slotsSnapshot: PresetSlot[] = channels
        .filter((ch) => ch.trackId !== null)
        .map((ch) => ({
          slotIndex: ch.id,
          trackId: ch.trackId,
          title: ch.title,
          filename: ch.filename || undefined,
          volume: ch.volume,
          loop: ch.loop,
          active: ch.isPlaying,
          pan: ch.pan,
          playbackRate: ch.playbackRate,
        }));

      if (slotsSnapshot.length === 0) {
        showInfoToast('В микшере нет загруженных звуков для снимка пресета', true);
        return null;
      }

      try {
        const res = await apiFetch('/api/presets', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: name.trim(),
            description: 'Снят с микшера из формы энкаунтера',
            category: 'Encounter',
            icon: 'swords',
            slots: slotsSnapshot,
          }),
        });
        if (!res.ok) {
          let detail = '';
          try {
            detail = (await res.json()).detail || '';
          } catch {
            // ignore non-JSON error body
          }
          throw new Error(detail || `HTTP ${res.status}`);
        }
        const created: Preset = await res.json();
        await fetchPresets();
        return created;
      } catch (err) {
        console.error('Failed to save preset from mixer:', err);
        showInfoToast(
          `Ошибка при сохранении пресета: ${err instanceof Error ? err.message : ''}`,
          true
        );
        return null;
      }
    },
    [channels, fetchPresets, showInfoToast]
  );

  // Play the encounter's linked preset without starting the combat
  // (the ▶ "atmosphere" button on the encounter card).
  const handlePlayEncounterPreset = useCallback(
    (enc: Encounter) => {
      const { preset, crossfadeSec } = resolveEncounterSound(enc, presets);
      if (!preset) {
        showInfoToast('У энкаунтера нет доступного звукового пресета', true);
        return;
      }
      engine.applyPreset(preset.slots, crossfadeSec, library);
      setLastPreset(preset);
    },
    [engine, library, presets, showInfoToast]
  );

  // Launch Encounter: adds Party + Monsters from encounter, switches to Combat tab.
  // If the encounter has a linked sound preset with autoplay on, it starts
  // together with the combat — one click runs the whole scene.
  const handleStartCombatFromEncounter = (enc: Encounter) => {
    if (combatState && combatState.combatants.length > 0) {
      const warning = combatState.isActive
        ? 'Сейчас идёт активный бой. Запуск нового энкаунтера заменит текущий бой (HP, статусы и журнал будут потеряны). Продолжить?'
        : 'В подготовке уже есть участники. Запуск энкаунтера заменит их. Продолжить?';
      if (!window.confirm(warning)) return;
    }

    const combatants: Combatant[] = [];
    const diceSystem = combatState?.diceSystem || 'd20';

    // 1. Add Party members if available
    party.forEach((hero) => {
      combatants.push({
        id: `hero-${hero.id}-${Date.now()}`,
        name: hero.name,
        type: 'player',
        initiative: hero.initiativeModifier,
        initiativeModifier: hero.initiativeModifier,
        hp: {
          current: hero.currentHp,
          max: hero.maxHp,
          temp: 0,
        },
        armorClass: hero.armorClass,
        conditions: [],
        notes: hero.notes || '',
        isDefeated: hero.currentHp <= 0,
        isDelayed: false,
        sourcePartyMemberId: hero.id,
      });
    });

    // 2. Add Monsters from Encounter
    combatants.push(
      ...createCombatantsFromEncounter(enc, templates, diceSystem, combatants, 'enc-m')
    );

    const preparedCombatants = sortCombatantsForPreparation(combatants, templates);

    // 3. Resolve the linked soundtrack before building the log entry.
    const { preset: soundPreset, crossfadeSec } = resolveEncounterSound(enc, presets);
    const autoplaySound =
      soundPreset !== null && shouldAutoPlayEncounterSound(enc) && !isRemote;

    const newCombatState: ActiveCombatState = {
      isActive: false, // Pre-combat phase so GM can review initiative rolls
      round: 1,
      currentTurnIndex: 0,
      combatants: preparedCombatants,
      log: [
        {
          id: makeLogId('enc-start'),
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          round: 1,
          message: `Подготовлен энкаунтер: "${enc.title}". Партия (${party.length}) + Противники (${enc.monsters.reduce((acc, m) => acc + m.count, 0)})`,
          type: 'system',
        },
        ...(autoplaySound
          ? [
              {
                id: makeLogId('sound'),
                timestamp: new Date().toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                }),
                round: 1,
                message: `♪ Звуковая сцена: "${soundPreset!.name}"`,
                type: 'system' as const,
              },
            ]
          : []),
      ],
      diceSystem,
      encounterTitle: enc.title,
      encounterId: enc.id,
      turnHistory: [],
    };

    handleUpdateCombatState(newCombatState, { preparingEncounter: true });

    if (autoplaySound) {
      engine.applyPreset(soundPreset!.slots, crossfadeSec, library);
      setLastPreset(soundPreset);
    }

    setActiveTab('combat');
  };

  // Add Encounter as Reinforcements to ongoing combat (soundtrack is not
  // touched — the original scene keeps playing).
  const handleAddAsReinforcement = (enc: Encounter) => {
    if (!combatState) return;

    const newCombatants = createCombatantsFromEncounter(
      enc,
      templates,
      combatState.diceSystem,
      combatState.combatants,
      'reinf'
    );

    const { sortedCombatants, nextTurnIndex } = sortCombatantsPreservingTurn(
      [...combatState.combatants, ...newCombatants],
      combatState.currentTurnIndex,
      combatState.isActive
    );

    const newLog = [
      {
        id: makeLogId('reinf'),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        round: combatState.round,
        message: `Подкрепление: прибыл энкаунтер "${enc.title}" (+${newCombatants.length} существ)!`,
        type: 'system' as const,
      },
      ...combatState.log,
    ];

    handleUpdateCombatState({
      ...combatState,
      combatants: sortedCombatants,
      currentTurnIndex: nextTurnIndex,
      log: newLog,
    });
    setActiveTab('combat');
  };

  const combatantPartyIds = new Set(
    (combatState?.combatants || []).map((c) => c.sourcePartyMemberId).filter(Boolean) as string[]
  );

  const handleAddHeroToCombat = (hero: PartyMember) => {
    const state = combatState || {
      isActive: false,
      round: 1,
      currentTurnIndex: 0,
      combatants: [],
      log: [],
      diceSystem: 'd20',
    };

    const newCombatant: Combatant = {
      id: `hero-${hero.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: hero.name,
      type: 'player',
      initiative:
        state.isActive && state.diceSystem !== 'manual'
          ? rollInitiativeForSystem(state.diceSystem, hero.initiativeModifier).total
          : hero.initiativeModifier,
      initiativeModifier: hero.initiativeModifier,
      hp: {
        current: hero.currentHp,
        max: hero.maxHp,
        temp: 0,
      },
      armorClass: hero.armorClass,
      conditions: [],
      notes: hero.notes || '',
      isDefeated: hero.currentHp <= 0,
      isDelayed: false,
      sourcePartyMemberId: hero.id,
    };

    const combinedCombatants = [...state.combatants, newCombatant];
    const { sortedCombatants, nextTurnIndex } = state.isActive
      ? sortCombatantsPreservingTurn(
          combinedCombatants,
          state.currentTurnIndex,
          state.isActive
        )
      : {
          sortedCombatants: sortCombatantsForPreparation(combinedCombatants, templates),
          nextTurnIndex: 0,
        };

    const newLog = [
      {
        id: String(Date.now()),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        round: state.round,
        message: `Герой ${hero.name} добавлен в бой из вкладки партии`,
        type: 'system' as const,
      },
      ...state.log,
    ];

    handleUpdateCombatState({
      ...state,
      combatants: sortedCombatants,
      currentTurnIndex: nextTurnIndex,
      log: newLog,
    });
    setActiveTab('combat');
  };

  const handleAddCreatureToCombatWithOptions = (options: AddToCombatOptions) => {
    const diceSystem = combatState?.diceSystem || 'd20';
    const state = combatState || {
      isActive: false,
      round: 1,
      currentTurnIndex: 0,
      combatants: [],
      log: [],
      diceSystem,
    };

    const tpl: CreatureTemplate =
      'stats' in options.creature
        ? convertCatalogMonsterToTemplate(options.creature as CatalogMonster)
        : (options.creature as CreatureTemplate);

    const count = Math.min(50, Math.max(1, options.count));
    const newCombatants: Combatant[] = [];
    const baseName = tpl.name.trim();
    const maxExistingNumber = getMaxExistingCombatantNumber(state.combatants, baseName);

    // Calculate group roll in advance if in auto mode
    let groupRollVal: number;
    if (options.initiativeMode === 'manual') {
      groupRollVal = options.manualInitiative;
    } else if (typeof options.previewInitiative === 'number') {
      groupRollVal = options.previewInitiative;
    } else {
      const { total } = rollInitiativeForSystem(diceSystem, tpl.initiativeModifier);
      groupRollVal = total;
    }

    const sharedGroupId =
      count > 1 && options.groupInitiative
        ? `grp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        : undefined;

    for (let i = 1; i <= count; i++) {
      const num = maxExistingNumber + i;
      const name = maxExistingNumber > 0 || count > 1 ? `${baseName} ${num}` : baseName;

      let initVal: number;
      if (options.initiativeMode === 'manual') {
        initVal = options.manualInitiative;
      } else if (options.groupInitiative) {
        initVal = groupRollVal;
      } else {
        const { total } = rollInitiativeForSystem(diceSystem, tpl.initiativeModifier);
        initVal = total;
      }

      newCombatants.push({
        id: `combatant-${Date.now()}-${Math.random().toString(36).slice(2, 6)}-${i}`,
        name,
        type: tpl.type,
        initiative: initVal,
        initiativeModifier: tpl.initiativeModifier,
        hp: {
          current: tpl.maxHp,
          max: tpl.maxHp,
          temp: 0,
        },
        armorClass: tpl.armorClass,
        conditions: [],
        notes: tpl.notes || '',
        actionsAndAttacks: tpl.actionsAndAttacks,
        statblock: cloneStatblock(tpl.statblock),
        catalogId: tpl.catalogId,
        cr: tpl.cr,
        sourceUrl: tpl.sourceUrl,
        notesVisibleByDefault: Boolean(tpl.notesVisibleByDefault),
        isDefeated: false,
        isDelayed: false,
        templateId: tpl.id,
        initiativeGroupId: sharedGroupId,
      });
    }

    const combined = [...state.combatants, ...newCombatants];
    const { sortedCombatants, nextTurnIndex } = state.isActive
      ? sortCombatantsPreservingTurn(combined, state.currentTurnIndex, state.isActive)
      : {
          sortedCombatants: sortCombatantsForPreparation(combined, templates),
          nextTurnIndex: 0,
        };

    const modeText =
      options.initiativeMode === 'manual'
        ? `ручная иниц. ${options.manualInitiative}`
        : `авто-бросок (${options.groupInitiative ? 'общий' : 'раздельный'})`;

    const newLog = [
      {
        id: makeLogId('add-tpl'),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        round: state.round,
        message: `Существо "${tpl.name}" добавлено в бой из бестиария (+${count}, ${modeText})`,
        type: 'system' as const,
      },
      ...state.log,
    ];

    handleUpdateCombatState({
      ...state,
      combatants: sortedCombatants,
      currentTurnIndex: nextTurnIndex,
      log: newLog,
    });

    if (options.navigateNow) {
      setActiveTab('combat');
    }
  };

  const handleAddCreatureToCombat = (tpl: CreatureTemplate, count: number = 1) => {
    handleAddCreatureToCombatWithOptions({
      creature: tpl,
      count,
      initiativeMode: 'auto',
      groupInitiative: true,
      manualInitiative: 10,
      navigateNow: false,
    });
  };

  const activeCount = channels.filter((c) => c.isPlaying).length;
  const showCombatTabs = !isRemote;
  const isCombatTab = activeTab === 'combat';
  const inGame = isCombatTab && !!combatState?.isActive && gameMode && showCombatTabs;
  const stopMusic = () => {
    engine.stopAll(1.2);
    setLastPreset(null);
  };
  // Tracker tabs render modals, and the entrance animation transforms this
  // wrapper: a transformed ancestor turns the modals' "fixed" overlays into
  // ones bound to the tab content and traps them below the sticky header.
  // The sound tabs carry no modals and keep the animation.
  const isTrackerTab =
    activeTab === 'combat' ||
    activeTab === 'encounters' ||
    activeTab === 'templates' ||
    activeTab === 'party';

  return (
    <div
      className="min-h-screen flex flex-col bg-rpg-bg text-slate-100 relative isolate"
      onDragOver={handleGlobalDragOver}
      onDragLeave={handleGlobalDragLeave}
      onDrop={handleGlobalDrop}
    >
      <div className="rpg-ambient -z-10" aria-hidden="true" />

      {/* Visual Drag & Drop Overlay */}
      {isDraggingFile && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex flex-col items-center justify-center pointer-events-none p-6 animate-in fade-in duration-150">
          <div className="w-full max-w-xl p-8 rounded-3xl border-2 border-dashed border-amber-500 bg-amber-500/10 flex flex-col items-center text-center space-y-4 shadow-2xl">
            <div className="w-20 h-20 rounded-2xl bg-amber-500/20 text-amber-400 flex items-center justify-center animate-bounce">
              <UploadCloud className="w-10 h-10" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-white font-rpg">
                Перетащите аудиофайлы сюда
              </h2>
              <p className="text-sm text-slate-300 mt-1">
                Поддерживаются .mp3, .wav, .ogg, .flac, .m4a — треки сразу добавятся в вашу оффлайн-библиотеку
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Floating Uploading Toast */}
      {isUploadingDropped && (
        <div className="fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl bg-slate-900 border border-amber-500/50 shadow-2xl flex items-center gap-3 text-sm font-semibold text-amber-300 animate-in slide-in-from-bottom duration-200">
          <Loader2 className="w-5 h-5 animate-spin text-amber-400" />
          <span>Добавление файлов в библиотеку...</span>
        </div>
      )}

      {/* Floating Success Toast */}
      {dropToastMessage && (
        <div className={`fixed bottom-6 right-6 z-50 px-4 py-3 rounded-xl border shadow-2xl flex items-center gap-3 text-sm font-semibold animate-in slide-in-from-bottom duration-200 ${
          dropToastIsError
            ? 'bg-rose-950/90 border-rose-500/60 text-rose-300'
            : 'bg-emerald-950/90 border-emerald-500/60 text-emerald-300'
        }`}>
          {dropToastIsError ? (
            <AlertCircle className="w-5 h-5 text-rose-400" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-400" />
          )}
          <span>{dropToastMessage}</span>
        </div>
      )}

      {/* Header with Navigation and Master Controls */}
      {!inGame && <Header
        masterVolume={masterVolume}
        isMasterMuted={isMasterMuted}
        onMasterVolumeChange={handleMasterVolumeChange}
        onToggleMasterMute={handleToggleMasterMute}
        activeCount={activeCount}
        totalChannels={channels.length || 16}
        libraryCount={library.length}
        presetCount={presets.length}
        onOpenYoutubeModal={() => setIsYoutubeModalOpen(true)}
        onOpenMobileModal={() => setIsMobileModalOpen(true)}
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        showCombatTabs={showCombatTabs}
        isCombatActive={combatState?.isActive || false}
        encounterCount={encounters.length}
        templateCount={templates.length}
        partyCount={party.length}
        onOpenDiceRoller={() => setIsDiceOpen(true)}
        onOpenDataModal={() => setIsDataModalOpen(true)}
        onOpenThemeModal={() => setIsThemeOpen(true)}
      />}

      {isRemote && !hostConnected && (
        <div className="bg-amber-500/15 border-b border-amber-500/40 text-amber-300 text-xs text-center py-2 px-4">
          Ожидание подключения к звуковому движку на ПК. Проверьте, что приложение запущено на компьютере.
        </div>
      )}

      {/* Storage quota warning */}
      {storageWarning && (
        <div
          role="alert"
          className="bg-red-950/80 border-b border-red-800 px-3 sm:px-6 py-2.5 text-xs text-red-200 flex items-center justify-between gap-3"
        >
          <span className="min-w-0">{storageWarning}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsDataModalOpen(true)}
              className="px-2.5 py-1.5 bg-red-900/60 hover:bg-red-900 border border-red-800 rounded-lg text-[11px] font-bold transition"
            >
              Бэкап
            </button>
            <button
              type="button"
              onClick={() => setStorageWarning(null)}
              aria-label="Закрыть предупреждение"
              className="p-1.5 hover:bg-red-900/60 rounded-lg transition"
            >
              ✕
            </button>
          </div>
        </div>
      )}

      {/* Themed combat tracker area: [data-theme] recolors the tracker views
          and their modals, while the sound half keeps its obsidian theme.
          It deliberately carries no z-index: a stacking context here would
          trap the tracker's modals underneath the sticky header and footer. */}
      <div data-theme={currentTheme} className="flex flex-1 flex-col">
        {/* Main Content View. Phones get a two-line bottom navigation when the
            combat tabs are present, so clear it with a taller bottom padding. */}
        <main
          className={inGame ? 'w-full max-w-7xl mx-auto' : `relative flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 md:pb-8 ${
            showCombatTabs ? 'pb-[6.75rem]' : 'pb-20'
          }`}
        >
          <div
            key={activeTab}
            className={isTrackerTab ? undefined : 'animate-in fade-in slide-in-from-bottom-2 duration-200'}
          >
            {activeTab === 'mixer' && (
              <MixerPanel
                channels={channels}
                onSelectTrackForSlot={handleSelectTrackForSlot}
                onDropTrack={handleDropTrack}
                library={library}
              />
            )}

            {activeTab === 'soundboard' && (
              <TouchSoundboard
                channels={channels}
                onSelectTrackForSlot={handleSelectTrackForSlot}
              />
            )}

            {activeTab === 'library' && (
              <LibraryPanel
                library={library}
                onRefreshLibrary={fetchLibrary}
                onOpenYoutubeModal={() => setIsYoutubeModalOpen(true)}
                onAssignTrackToSlot={handleAssignTrackToSlot}
                onTrackDeleted={handleTrackDeleted}
                selectedSlotForAssign={selectedSlotForAssign}
                setSelectedSlotForAssign={setSelectedSlotForAssign}
              />
            )}

            {activeTab === 'presets' && (
              <PresetPanel
                presets={presets}
                brokenPresetIds={brokenPresetIds}
                channels={channels}
                library={library}
                onRefreshPresets={fetchPresets}
                onApplyPreset={handleApplyPreset}
              />
            )}

            {showCombatTabs && (
              <Suspense
                fallback={
                  <div className="flex items-center justify-center py-20 text-sm text-slate-400">
                    Загрузка раздела…
                  </div>
                }
              >
                {isCombatTab && (
                  <CombatTrackerView
                    combatState={combatState}
                    onUpdateCombatState={handleUpdateCombatState}
                    history={controls}
                    gameMode={inGame}
                    onGameModeChange={setGameMode}
                    onOpenDice={() => setIsDiceOpen(true)}
                    party={party}
                    templates={templates}
                    encounters={encounters}
                    soundtrack={
                      inGame ? <GameSoundtrack
                        presets={presets}
                        current={activeCount ? lastPreset : null}
                        playing={activeCount > 0}
                        muted={isMasterMuted}
                        volume={masterVolume}
                        engine={engine}
                        onApply={(preset) => handleApplyPreset(preset, ENCOUNTER_SOUND_CROSSFADE_DEFAULT)}
                        onStop={stopMusic}
                      /> : <CombatSoundtrack
                        activeCount={activeCount}
                        presetName={lastPreset?.name ?? null}
                        stopOnEnd={stopOnCombatEnd}
                        onStop={stopMusic}
                        onStopOnEndChange={setStopOnCombatEnd}
                      />
                    }
                  />
                )}

                {activeTab === 'encounters' && (
                  <EncountersView
                    encounters={encounters}
                    templates={templates}
                    isCombatActive={combatState?.isActive || false}
                    onSaveEncounter={handleSaveSingleEncounter}
                    onDeleteEncounter={handleDeleteEncounter}
                    onDuplicateEncounter={handleDuplicateEncounter}
                    onStartCombat={handleStartCombatFromEncounter}
                    onAddAsReinforcement={handleAddAsReinforcement}
                    onPlayPreset={handlePlayEncounterPreset}
                    soundPresets={presets}
                    onCreatePresetFromMixer={handleCreatePresetFromMixer}
                  />
                )}

                {activeTab === 'templates' && (
                  <TemplatesView
                    templates={templates}
                    onSaveTemplate={handleSaveSingleTemplate}
                    onDeleteTemplate={handleDeleteTemplate}
                    onDuplicateTemplate={handleDuplicateTemplate}
                    onAddToCombat={handleAddCreatureToCombat}
                    onAddToCombatWithOptions={handleAddCreatureToCombatWithOptions}
                    onNavigateToCombat={() => setActiveTab('combat')}
                    encounters={encounters}
                    onSaveEncounter={handleSaveSingleEncounter}
                    onStartEncounterCombat={handleStartCombatFromEncounter}
                    onNavigateToEncounters={() => setActiveTab('encounters')}
                    diceSystem={combatState?.diceSystem || 'd20'}
                  />
                )}

                {activeTab === 'party' && (
                  <PartyView
                    party={party}
                    onSaveMember={handleSavePartyMember}
                    onDeleteMember={handleDeletePartyMember}
                    onHealAll={handleHealAllParty}
                    onAddToCombat={handleAddHeroToCombat}
                    combatantPartyIds={combatantPartyIds}
                  />
                )}
              </Suspense>
            )}
          </div>
        </main>

        {/* Combat tracker modals (inside the themed container so themes
            apply to them too) */}
        {showCombatTabs && (
          <>
            <ThemePickerModal
              isOpen={isThemeOpen}
              onClose={() => setIsThemeOpen(false)}
              currentTheme={currentTheme}
              onSelectTheme={setCurrentTheme}
            />

            <DiceRollerModal
              isOpen={isDiceOpen}
              onClose={() => setIsDiceOpen(false)}
            />

            <DataManagementModal
              isOpen={isDataModalOpen}
              onClose={() => setIsDataModalOpen(false)}
              onDataReloaded={() => {
                setStorageWarning(null);
                loadAllData();
              }}
            />
          </>
        )}
      </div>

      {/* Mobile Bottom Navigation (Visible on Android / Small screens) */}
      {!inGame && <MobileNav
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        activeCount={activeCount}
        showCombatTabs={showCombatTabs}
      />}

      {/* Footer Info (Hidden on mobile to save space) */}
      {!inGame && <footer className="relative z-10 hidden md:block border-t border-white/[0.06] py-4 px-4 text-xs text-slate-500 bg-[#0a0d14]/70 backdrop-blur">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-40 animate-ping" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
            </span>
            <span className="text-slate-400">Web Audio API</span>
            <span className="text-slate-700">•</span>
            <span>16 каналов</span>
            <span className="text-slate-700">•</span>
            <span>трекер инициативы</span>
            <span className="text-slate-700">•</span>
            <span>оффлайн-движок</span>
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className="rpg-kicker text-slate-600">Shortcuts</span>
            {[
              ['1–9', 'старт/пауза'],
              ['Space', 'след. ход'],
              ['Esc', 'стоп музыку'],
              ['M', 'mute'],
            ].map(([key, label]) => (
              <span key={key} className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.025] px-2 py-1">
                <kbd className="rounded border border-white/10 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-amber-300">
                  {key}
                </kbd>
                <span className="text-[11px] text-slate-500">{label}</span>
              </span>
            ))}
          </div>
        </div>
      </footer>}

      {/* Modals */}
      <YoutubeModal
        isOpen={isYoutubeModalOpen}
        onClose={() => setIsYoutubeModalOpen(false)}
        onDownloaded={handleDownloaded}
      />

      <MobileConnectModal
        isOpen={isMobileModalOpen}
        onClose={() => setIsMobileModalOpen(false)}
        appInfo={appInfo}
      />
    </div>
  );
};

export default App;
