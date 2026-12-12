import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ISoundEngine } from './audio/SoundEngine';

const mockSoundEngine = vi.hoisted<ISoundEngine>(() => ({
  subscribe: (callback) => {
    callback([]);
    return () => {};
  },
  getStates: () => [],
  loadTrackToSlot: vi.fn(),
  togglePlay: vi.fn(),
  stopSlot: vi.fn(),
  setVolume: vi.fn(),
  setLoop: vi.fn(),
  setPan: vi.fn(),
  setPlaybackRate: vi.fn(),
  seek: vi.fn(),
  toggleMute: vi.fn(),
  toggleSolo: vi.fn(),
  clearSlot: vi.fn(),
  setMasterVolume: vi.fn(),
  getMasterVolume: () => 0.8,
  getMasterMuted: () => false,
  isHostConnected: () => true,
  toggleMasterMute: () => false,
  setSpeechMode: vi.fn(),
  stopAll: vi.fn(),
  playAll: vi.fn(),
  applyPreset: vi.fn(),
  destroy: vi.fn(),
}));

vi.mock('./audio/SoundEngine', () => ({
  getSoundEngine: () => mockSoundEngine,
}));

vi.mock('./audio/useRemoteHostBridge', () => ({
  useRemoteHostBridge: () => {},
}));

import App from './App';

function getPartyHp(name: string): number | undefined {
  const stored = localStorage.getItem('dnd_init_party_v1');
  if (!stored) return undefined;
  const party = JSON.parse(stored) as Array<{ name: string; currentHp: number }>;
  return party.find((member) => member.name === name)?.currentHp;
}

async function openHeaderTab(user: ReturnType<typeof userEvent.setup>, labelPattern: RegExp) {
  const header = screen.getByRole('banner');
  const tabButton = within(header).getAllByRole('button', { name: labelPattern })[0];
  await user.click(tabButton);
}

describe('App integration', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes('/api/presets')) {
          return {
            ok: true, json: async () => [{ id: 'real', name: 'Таверна', slots: [{slotIndex: 2, active: true}] }],
          } as Response;
        }
        if (url.includes('/api/info')) {
          return {
            ok: true,
            json: async () => ({
              version: 'test',
              platform: 'win32',
              ffmpeg_available: false,
              ytdlp_available: false,
              lan_urls: [],
            }),
          } as Response;
        }
        if (url.includes('/api/youtube/cookies')) {
          return {
            ok: true,
            json: async () => ({
              has_cookies_file: false,
              file_size: 0,
              cookie_source: 'auto',
              available_browsers: ['auto', 'none'],
              auth_status: 'none',
            }),
          } as Response;
        }
        return {
          ok: true,
          json: async () => [],
        } as Response;
      })
    );
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('renders the header and opens the empty combat table', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByText('GM Studio')).toBeInTheDocument();
    await openHeaderTab(user, /^Бой/);
    expect(await screen.findByText('Боевой стол пуст')).toBeInTheDocument();
  });

  it.each([true, false])('respects stop on reset = %s when combatants remain', async (enabled) => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    vi.mocked(mockSoundEngine.stopAll).mockClear();
    localStorage.setItem('dnd_init_sound_stop_v1', String(enabled));
    render(<App />);
    await openHeaderTab(user, /^Бой/);
    await user.click(await screen.findByRole('button', {name: /\+ Партия/}));
    await user.click(await screen.findByRole('button', {name: /Добавить всех/}));
    await user.click(await screen.findByRole('button', {name: /НАЧАТЬ БОЙ/}));
    await user.click(screen.getByTitle('Сбросить бой к фазе подготовки'));
    expect(mockSoundEngine.stopAll).toHaveBeenCalledTimes(enabled ? 1 : 0);
    expect(JSON.parse(localStorage.getItem('dnd_init_combat_v1')!).combatants.length).toBeGreaterThan(0);
  });

  it('opens a party modal with focus inside and closes it by Escape', async () => {
    const user = userEvent.setup();
    render(<App />);
    await openHeaderTab(user, /^Бой/);

    await user.click(await screen.findByRole('button', { name: /\+ Партия/ }));

    const dialog = await screen.findByRole('dialog', { name: 'Добавить героев партии в бой' });
    expect(document.body.style.overflow).toBe('hidden');
    await waitFor(() => {
      expect(dialog.contains(document.activeElement)).toBe(true);
    });

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(document.body.style.overflow).toBe('');
  });

  it('starts in game mode on phones, restores party HP and leaves the mixer alone on undo', async () => {
    vi.stubGlobal('innerWidth', 374);
    const user = userEvent.setup();
    const saved = () => JSON.parse(localStorage.getItem('dnd_init_combat_v1')!);
    const stop = vi.mocked(mockSoundEngine.stopAll).mockClear();
    render(<App />);
    await openHeaderTab(user, /^Бой/);
    await user.click(await screen.findByRole('button', { name: /\+ Партия/ }));
    await user.click(await screen.findByRole('button', { name: /Добавить всех/ }));
    await user.click(await screen.findByRole('button', { name: /НАЧАТЬ БОЙ/ }));
    const game = within(await screen.findByRole('region', {name: 'Режим игры'}));
    const rows = game.getAllByRole('button', { name: /инициатива/ });
    const before = saved();
    act(() => { rows[0].click(); rows[1].click(); });
    await user.click(game.getByText('Урон'));
    const hit = saved();
    for (const i of [0, 1]) {
      expect(getPartyHp(before.combatants[i].name)).toBe(before.combatants[i].hp.current - 6);
    }
    expect(hit.log).toHaveLength(before.log.length + 1);
    await user.click(game.getByText('Речь'));
    expect(mockSoundEngine.setSpeechMode).toHaveBeenLastCalledWith(true);
    const apply = vi.mocked(mockSoundEngine.applyPreset).mockClear();
    await user.click(game.getByText('Таверна'));
    expect(apply).toHaveBeenCalledWith([{slotIndex: 2, active: true}], 1.5, []);
    fireEvent.keyDown(game.getByLabelText('Количество HP'), {code: 'KeyZ', ctrlKey: true});
    expect(saved()).toEqual(hit);
    fireEvent.keyDown(document, {code: 'KeyZ', ctrlKey: true});
    expect(saved()).toEqual(before);
    expect(getPartyHp(before.combatants[0].name)).toBe(before.combatants[0].hp.current);
    fireEvent.keyDown(document, {code: 'KeyZ', ctrlKey: true, shiftKey: true});
    expect(saved()).toEqual(hit);
    await user.click(game.getByText('След. ход'));
    expect(game.getByText('Урон')).toBeDisabled();
    await user.click(game.getByLabelText('Отменить действие'));
    expect(saved()).toEqual(hit);
    expect(mockSoundEngine.setSpeechMode).toHaveBeenLastCalledWith(true);
    expect(stop).not.toHaveBeenCalled();
    expect(apply).toHaveBeenCalledTimes(1);
    await user.click(game.getByLabelText('Полный вид'));
    expect(mockSoundEngine.setSpeechMode).toHaveBeenLastCalledWith(false);
    await user.click(screen.getAllByRole('button', { name: '-5' })[0]);
    expect(screen.getByLabelText('Повторить действие')).toBeDisabled();
    act(() => window.dispatchEvent(new StorageEvent('storage', {key: 'dnd_init_combat_v1'})));
    expect(screen.getByLabelText('Отменить действие')).toBeDisabled();
  });

  it('synchronizes party HP with the active combatant', async () => {
    const user = userEvent.setup();
    render(<App />);
    await openHeaderTab(user, /^Бой/);

    await user.click(await screen.findByRole('button', { name: /\+ Партия/ }));
    await user.click(await screen.findByRole('button', { name: /Добавить всех/ }));
    await user.click(await screen.findByRole('button', { name: /НАЧАТЬ БОЙ/ }));

    const damageButtons = await screen.findAllByRole('button', { name: '-5' });
    expect(damageButtons.length).toBeGreaterThan(0);
    await user.click(damageButtons[0]);

    await waitFor(() => {
      expect(getPartyHp('Элиас Ночной Ветер')).toBe(16);
    });

    await openHeaderTab(user, /^Партия/);

    expect(await screen.findByText('16/21')).toBeInTheDocument();
  });

  it('rolls initiative when adding a party hero from the party tab to an active fight', async () => {
    const user = userEvent.setup();
    render(<App />);
    await openHeaderTab(user, /^Бой/);

    await user.click(await screen.findByRole('button', { name: /\+ Партия/ }));
    await user.click(await screen.findByRole('button', { name: /Добавить всех/ }));
    await user.click(await screen.findByRole('button', { name: /НАЧАТЬ БОЙ/ }));

    const before = JSON.parse(localStorage.getItem('dnd_init_combat_v1')!);
    const beforeIds = new Set(before.combatants.map((combatant: { id: string }) => combatant.id));

    await openHeaderTab(user, /^Партия/);

    const addButtons = await screen.findAllByRole('button', { name: /\+ В бой/ });
    await user.click(addButtons[0]);

    await waitFor(() => {
      const after = JSON.parse(localStorage.getItem('dnd_init_combat_v1')!);
      const added = after.combatants.find(
        (combatant: { id: string }) => !beforeIds.has(combatant.id)
      );
      expect(added).toBeDefined();
      expect(added.initiative).toBeGreaterThan(added.initiativeModifier);
    });
    await user.click(await screen.findByLabelText('Отменить действие'));
    expect(JSON.parse(localStorage.getItem('dnd_init_combat_v1')!)).toEqual(before);
    fireEvent.keyDown(document, {code: 'KeyY', ctrlKey: true});
    expect(JSON.parse(localStorage.getItem('dnd_init_combat_v1')!).combatants.length).toBe(before.combatants.length + 1);
  });

  it('applies data changes coming from another tab', async () => {
    render(<App />);

    const header = screen.getByRole('banner');
    expect(within(header).getAllByRole('button', { name: /^Монстры\s*4/ }).length).toBeGreaterThan(0);

    localStorage.setItem('dnd_init_templates_v1', '[]');
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: 'dnd_init_templates_v1',
          newValue: '[]',
          storageArea: localStorage,
        })
      );
    });

    await waitFor(() => {
      expect(within(header).getAllByRole('button', { name: /^Монстры$/ }).length).toBeGreaterThan(0);
    });
  });

  it('restores condition durations after a remount using persisted turn history', async () => {
    const user = userEvent.setup();
    const firstRender = render(<App />);
    await openHeaderTab(user, /^Бой/);

    await user.click(await screen.findByRole('button', { name: /\+ Партия/ }));
    await user.click(await screen.findByRole('button', { name: /Добавить всех/ }));
    await user.click(await screen.findByRole('button', { name: /НАЧАТЬ БОЙ/ }));

    const initialState = JSON.parse(localStorage.getItem('dnd_init_combat_v1')!);
    const targetId = initialState.combatants[initialState.currentTurnIndex].id;

    const statusButtons = await screen.findAllByRole('button', { name: 'Добавить состояние' });
    await user.click(statusButtons[0]);
    const dialog = await screen.findByRole('dialog', { name: /Добавить состояние/ });
    await user.click(within(dialog).getByRole('button', { name: /Отравлен/ }));
    await user.click(within(dialog).getByRole('button', { name: /2 раунда/ }));
    await user.click(within(dialog).getByRole('button', { name: /Наложить статус/ }));

    await user.click(screen.getByRole('button', { name: /След\. ход/ }));

    await waitFor(() => {
      const state = JSON.parse(localStorage.getItem('dnd_init_combat_v1')!);
      expect(state.turnHistory).toHaveLength(1);
      const previous = state.combatants.find((combatant: { id: string }) => combatant.id === targetId);
      expect(previous.conditions[0].roundsRemaining).toBe(1);
    });

    firstRender.unmount();
    render(<App />);
    await openHeaderTab(user, /^Бой/);

    const previousTurn = await screen.findByTitle('Предыдущий ход');
    await user.click(previousTurn);

    await waitFor(() => {
      const state = JSON.parse(localStorage.getItem('dnd_init_combat_v1')!);
      const current = state.combatants[state.currentTurnIndex];
      expect(current.id).toBe(targetId);
      expect(current.conditions[0].roundsRemaining).toBe(2);
    });
  });

  it('heals out-of-combat party members during long rest even while another hero is fighting', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    localStorage.setItem(
      'dnd_init_party_v1',
      JSON.stringify([
        {
          id: 'hero-a',
          name: 'Торин',
          maxHp: 28,
          currentHp: 10,
          armorClass: 18,
          initiativeModifier: 0,
        },
        {
          id: 'hero-b',
          name: 'Элиас',
          maxHp: 21,
          currentHp: 5,
          armorClass: 15,
          initiativeModifier: 4,
        },
      ])
    );

    render(<App />);
    await openHeaderTab(user, /^Бой/);

    // Add only Торин to combat
    await user.click(await screen.findByRole('button', { name: /\+ Партия/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Добавить героев партии в бой' });
    const rowButtons = within(dialog).getAllByRole('button', { name: /В бой/ });
    await user.click(rowButtons[0]);
    const closeButtons = within(dialog).getAllByRole('button', { name: 'Закрыть' });
    await user.click(closeButtons[closeButtons.length - 1]);

    // Switch to Party tab and click "Хил всех"
    await openHeaderTab(user, /^Партия/);

    await user.click(await screen.findByRole('button', { name: /Хил всех/ }));

    await waitFor(() => {
      expect(getPartyHp('Торин')).toBe(28);
      expect(getPartyHp('Элиас')).toBe(21);
    });
  });

  it('preserves text armorClass when adding a creature from the bestiary to combat', async () => {
    const user = userEvent.setup();
    localStorage.setItem(
      'dnd_init_templates_v1',
      JSON.stringify([
        {
          id: 'tpl-shielded',
          name: 'Латник со щитом',
          type: 'enemy',
          maxHp: 22,
          armorClass: '18 (щит)',
          initiativeModifier: 1,
          tags: ['Гуманоид'],
          notes: '',
          createdAt: 1,
        },
      ])
    );

    render(<App />);
    await openHeaderTab(user, /^Монстры/);

    await user.click(await screen.findByRole('button', { name: /\+ В бой/ }));
    const dialog = await screen.findByRole('dialog', { name: /Добавить в бой/ });
    await user.click(within(dialog).getByRole('button', { name: /Добавить в бой/ }));

    await waitFor(() => {
      const combat = JSON.parse(localStorage.getItem('dnd_init_combat_v1')!);
      expect(combat.combatants[0].armorClass).toBe('18 (щит)');
    });
  });

  it('destroys the sound engine when the window unloads', () => {
    vi.mocked(mockSoundEngine.destroy).mockClear();
    render(<App />);

    fireEvent(window, new Event('pagehide'));
    expect(mockSoundEngine.destroy).toHaveBeenCalledTimes(1);
  });

  it('closes YouTube and Mobile modals on Escape with focus inside without stopping audio', async () => {
    const user = userEvent.setup();
    vi.mocked(mockSoundEngine.stopAll).mockClear();
    render(<App />);

    const header = screen.getByRole('banner');
    await user.click(within(header).getAllByRole('button', { name: 'YouTube' })[0]);

    const ytDialog = await screen.findByRole('dialog', {
      name: 'Загрузчик звуков и музыки с YouTube',
    });
    await waitFor(() => {
      expect(ytDialog.contains(document.activeElement)).toBe(true);
    });
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(mockSoundEngine.stopAll).not.toHaveBeenCalled();

    await user.click(within(header).getAllByRole('button', { name: 'Android Пульт' })[0]);
    const mobileDialog = await screen.findByRole('dialog', {
      name: 'Android Пульт и перенос библиотеки',
    });
    await waitFor(() => {
      expect(mobileDialog.contains(document.activeElement)).toBe(true);
    });
    fireEvent.keyDown(document, { key: 'Escape' });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(mockSoundEngine.stopAll).not.toHaveBeenCalled();
  });
});
