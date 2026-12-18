import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { CombatTrackerView } from './CombatTrackerView';
import { ActiveCombatState, Combatant, PartyMember } from '../../types/combat';

function combatant(overrides: Partial<Combatant> & Pick<Combatant, 'id' | 'name'>): Combatant {
  return {
    type: 'enemy',
    initiative: 10,
    initiativeModifier: 0,
    hp: { current: 10, max: 10, temp: 0 },
    armorClass: 10,
    conditions: [],
    notes: '',
    isDefeated: false,
    isDelayed: false,
    ...overrides,
  };
}

function state(overrides: Partial<ActiveCombatState> = {}): ActiveCombatState {
  return {
    isActive: false,
    round: 1,
    currentTurnIndex: 0,
    combatants: [],
    log: [],
    diceSystem: 'd20',
    turnHistory: [],
    ...overrides,
  };
}

function renderTracker(combatState: ActiveCombatState, party: PartyMember[] = []) {
  const onUpdateCombatState = vi.fn();
  render(
    <CombatTrackerView
      combatState={combatState}
      onUpdateCombatState={onUpdateCombatState}
      party={party}
      templates={[]}
      encounters={[]}
    />
  );
  return onUpdateCombatState;
}

const hero: PartyMember = {
  id: 'hero-1',
  name: 'Герой',
  maxHp: 20,
  currentHp: 20,
  armorClass: 15,
  initiativeModifier: 3,
};

describe('combat game mode', () => {
  it('commits typing initiative as one undoable change without auto-sorting', async () => {
    const user = userEvent.setup();
    const onUpdate = renderTracker(state({combatants: [
      combatant({id: 'a', name: 'Огр', initiative: 14}),
      combatant({id: 'b', name: 'Эльф', initiative: 4}),
    ]}));
    const field = screen.getByLabelText('Инициатива Эльф');
    await user.clear(field);
    await user.type(field, '21');
    expect(onUpdate).not.toHaveBeenCalled();
    await user.keyboard('{Enter}');
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate.mock.calls[0][0].combatants[1]).toMatchObject({name: 'Эльф', initiative: 21});
  });

  it('previews per-target saves, protects the dialog and applies a single update', async () => {
    const user = userEvent.setup();
    const ogre = combatant({id: 'a', name: 'Огр', statblock: {savingThrows: 'Лов +20'}});
    const goblin = combatant({id: 'b', name: 'Гоблин'});
    const onUpdate = vi.fn();
    const undo = vi.fn();
    render(<CombatTrackerView gameMode history={{undo, redo: undefined, notice: ''}}
      combatState={state({isActive: true, combatants: [ogre, goblin]})}
      onUpdateCombatState={onUpdate} party={[]} templates={[]} encounters={[]} />);
    await user.click(screen.getByRole('button', {name: /^Огр,/}));
    await user.click(screen.getByRole('button', {name: /^Гоблин,/}));
    await user.click(screen.getByRole('button', {name: 'Спасброски'}));
    const dialog = within(screen.getByRole('dialog'));
    fireEvent.keyDown(document, {code: 'KeyZ', ctrlKey: true});
    expect(undo).not.toHaveBeenCalled();
    expect(dialog.getByText('d20 за всех')).toBeDisabled();
    await user.type(dialog.getByLabelText('Бонус · Гоблин'), '-10');
    await user.click(dialog.getByText('d20 за всех'));
    expect(dialog.getByLabelText('Половина урона · Огр')).toBeChecked();
    expect(dialog.getByLabelText('Половина урона · Гоблин')).not.toBeChecked();
    expect(dialog.getByText('10 → 7 HP')).toBeInTheDocument();
    expect(onUpdate).not.toHaveBeenCalled();
    await user.click(dialog.getByText('Применить урон'));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    const result = onUpdate.mock.calls[0][0] as ActiveCombatState;
    expect(result.combatants.map(c => c.hp.current)).toEqual([7, 4]);
    expect(result.log[0].message).toContain('ЛОВ СЛ 15');
  });
});

describe('CombatTrackerView turn handling', () => {
  it('clears delay markers when combat is reset to preparation', async () => {
    const user = userEvent.setup();
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const delay = combatant({ id: 'a', name: 'Активный', initiative: 30, isDelayed: true });
    const other = combatant({ id: 'b', name: 'Другой', initiative: 20 });
    const onUpdate = renderTracker(
      state({ isActive: true, round: 3, currentTurnIndex: 0, combatants: [delay, other] })
    );

    await user.click(screen.getByTitle('Сбросить бой к фазе подготовки'));

    expect(onUpdate).toHaveBeenCalledWith(
      expect.objectContaining({
        isActive: false,
        round: 1,
        currentTurnIndex: 0,
        turnHistory: [],
      })
    );
    const nextState = onUpdate.mock.calls[0][0] as ActiveCombatState;
    expect(nextState.combatants.every((item) => !item.isDelayed)).toBe(true);
  });

  it('starts on the first eligible combatant and clears prep delay flags', async () => {
    const user = userEvent.setup();
    const defeated = combatant({
      id: 'dead',
      name: 'Поверженный',
      initiative: 30,
      isDefeated: true,
    });
    const delayed = combatant({
      id: 'delayed',
      name: 'Задержанный',
      initiative: 20,
      isDelayed: true,
    });
    const player = combatant({ id: 'player', name: 'Игрок', type: 'player', initiative: 10 });
    const onUpdate = renderTracker(
      state({ combatants: [defeated, delayed, player] })
    );

    await user.click(screen.getByRole('button', { name: /НАЧАТЬ БОЙ/ }));

    const nextState = onUpdate.mock.calls[0][0] as ActiveCombatState;
    expect(nextState.isActive).toBe(true);
    expect(nextState.currentTurnIndex).toBe(1);
    expect(nextState.combatants[1].isDelayed).toBe(false);
  });

  it('disables combat start when every participant is defeated', () => {
    renderTracker(
      state({
        combatants: [
          combatant({ id: 'dead-1', name: 'Мёртвый 1', isDefeated: true }),
          combatant({ id: 'dead-2', name: 'Мёртвый 2', isDefeated: true }),
        ],
      })
    );

    expect(screen.getByRole('button', { name: /НАЧАТЬ БОЙ/ })).toBeDisabled();
  });

  it('delaying the active combatant skips a defeated neighbour', async () => {
    const user = userEvent.setup();
    const active = combatant({ id: 'active', name: 'Активный', initiative: 30 });
    const dead = combatant({ id: 'dead', name: 'Поверженный', initiative: 20, isDefeated: true });
    const alive = combatant({ id: 'alive', name: 'Живой', initiative: 10 });
    const onUpdate = renderTracker(
      state({ isActive: true, round: 1, currentTurnIndex: 0, combatants: [active, dead, alive] })
    );

    const activeCard = screen.getByRole('heading', {
      level: 4,
      name: 'Активный',
    }).closest('.rounded-2xl') as HTMLElement;
    await user.click(
      within(activeCard).getByTitle('Задержать ход: перенести в конец раунда')
    );

    const nextState = onUpdate.mock.calls[0][0] as ActiveCombatState;
    expect(nextState.combatants.map((item) => item.id)).toEqual(['dead', 'alive', 'active']);
    expect(nextState.currentTurnIndex).toBe(1);
    expect(nextState.combatants[2].isDelayed).toBe(true);
    expect(nextState.round).toBe(1);
  });

  it('removing the active combatant passes the turn to the next eligible one', async () => {
    const user = userEvent.setup();
    const active = combatant({ id: 'active', name: 'Активный', initiative: 30 });
    const dead = combatant({ id: 'dead', name: 'Поверженный', initiative: 20, isDefeated: true });
    const alive = combatant({ id: 'alive', name: 'Живой', initiative: 10 });
    const onUpdate = renderTracker(
      state({ isActive: true, round: 1, currentTurnIndex: 0, combatants: [active, dead, alive] })
    );

    const activeCard = screen.getByRole('heading', {
      level: 4,
      name: 'Активный',
    }).closest('.rounded-2xl') as HTMLElement;
    await user.click(within(activeCard).getByTitle('Удалить из боя'));

    const nextState = onUpdate.mock.calls[0][0] as ActiveCombatState;
    expect(nextState.combatants.map((item) => item.id)).toEqual(['dead', 'alive']);
    expect(nextState.currentTurnIndex).toBe(1);
    expect(nextState.round).toBe(1);
  });

  it('rolls initiative when a party hero joins an active combat', async () => {
    const user = userEvent.setup();
    vi.spyOn(Math, 'random').mockReturnValue(0.5); // d20 => 11, +3 => 14
    const onUpdate = renderTracker(
      state({
        isActive: true,
        currentTurnIndex: 0,
        combatants: [combatant({ id: 'enemy', name: 'Враг', initiative: 30 })],
      }),
      [hero]
    );

    await user.click(
      screen.getByTitle('Выбрать персонажей партии для добавления в бой')
    );
    const dialog = screen.getByRole('dialog', { name: 'Добавить героев партии в бой' });
    await user.click(within(dialog).getByRole('button', { name: /В бой/ }));

    const nextState = onUpdate.mock.calls[0][0] as ActiveCombatState;
    const added = nextState.combatants.find((item) => item.sourcePartyMemberId === hero.id);
    expect(added?.initiative).toBe(14);
    expect(added?.initiativeModifier).toBe(3);
  });

  it('opens notes by default when the combatant is configured that way', async () => {
    const user = userEvent.setup();
    const noteText = 'Скрытая атака: 2d6';
    const combatantWithNotes = combatant({
      id: 'notes',
      name: 'Болтливый NPC',
      notes: noteText,
      notesVisibleByDefault: true,
    });
    renderTracker(
      state({ isActive: true, currentTurnIndex: 0, combatants: [combatantWithNotes] })
    );

    expect(screen.getByText(noteText)).toBeInTheDocument();
    await user.click(screen.getByTitle('Заметки (открыты по умолчанию)'));
    expect(screen.queryByText(noteText)).not.toBeInTheDocument();

    await user.click(screen.getByTitle('Заметки (открыты по умолчанию)'));
    expect(screen.getByText(noteText)).toBeInTheDocument();
  });

  it('keeps notes closed by default unless requested', async () => {
    const user = userEvent.setup();
    const noteText = 'Аура страха';
    const combatantWithNotes = combatant({
      id: 'notes',
      name: 'Молчаливый NPC',
      notes: noteText,
    });
    renderTracker(
      state({ isActive: true, currentTurnIndex: 0, combatants: [combatantWithNotes] })
    );

    expect(screen.queryByText(noteText)).not.toBeInTheDocument();
    await user.click(screen.getByTitle('Заметки'));
    expect(screen.getByText(noteText)).toBeInTheDocument();
  });

  it('toggles notes and opens formatted statblock independently without raw actions button', async () => {
    const user = userEvent.setup();
    const noteText = 'Тактика: держится сзади';
    const actionText = 'Короткий лук: +4, 1d6+2';
    const combatantWithDetails = combatant({
      id: 'details',
      name: 'Гоблин',
      notes: noteText,
      actionsAndAttacks: actionText,
    });
    renderTracker(
      state({ isActive: true, currentTurnIndex: 0, combatants: [combatantWithDetails] })
    );

    expect(screen.queryByTitle('Действия и атаки')).not.toBeInTheDocument();
    expect(screen.queryByText(noteText)).not.toBeInTheDocument();
    expect(screen.queryByText('Короткий лук')).not.toBeInTheDocument();

    await user.click(screen.getByTitle('Заметки'));
    expect(screen.getByText(noteText)).toBeInTheDocument();
    expect(screen.queryByText('Короткий лук')).not.toBeInTheDocument();

    await user.click(screen.getByTitle('Открыть статблок'));
    expect(screen.getByText('Короткий лук')).toBeInTheDocument();
    expect(screen.getByTitle('Бросить 1d6+2')).toBeInTheDocument();
    expect(screen.getByText(noteText)).toBeInTheDocument();
  });

  it('labels neutral and hazard combatants distinctly in active combat', () => {
    renderTracker(
      state({
        isActive: true,
        currentTurnIndex: 0,
        combatants: [
          combatant({ id: 'neutral', name: 'Наёмник', type: 'neutral' }),
          combatant({ id: 'hazard', name: 'Лавина', type: 'hazard' }),
        ],
      })
    );

    expect(screen.getByText('Нейтрал')).toBeInTheDocument();
    expect(screen.getByText('Событие')).toBeInTheDocument();
  });

  it('automatically displays the active combatant statblock panel and rolls attack/damage into the log', async () => {
    const user = userEvent.setup();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const dragon = combatant({
      id: 'dragon',
      name: 'Огр-вожак',
      initiative: 18,
      statblock: {
        speed: '40 фт.',
        savingThrows: 'СИЛ +6',
        damageVulnerabilities: 'огонь',
        actions: [
          {
            name: 'Большая дубина',
            description: 'Атака оружием: +6 к попаданию. Попадание: 13 (2к8 + 4) дробящего урона.',
          },
        ],
      },
    });
    const onUpdate = renderTracker(
      state({
        isActive: true,
        currentTurnIndex: 0,
        combatants: [dragon],
      })
    );

    expect(screen.getByText('40 фт.')).toBeInTheDocument();
    expect(screen.getByText(/Уязвимость \(×2\)/)).toBeInTheDocument();
    expect(screen.getByText('Большая дубина')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '2к8 + 4' }));

    const updatedState = onUpdate.mock.calls[0][0] as ActiveCombatState;
    expect(updatedState.log[0].type).toBe('roll');
    expect(updatedState.log[0].message).toContain('Огр-вожак • Большая дубина');
    expect(updatedState.log[0].message).toContain('2к8+4');
  });

  it('does not advance turn on Space when an external dialog is open', () => {
    const first = combatant({ id: 'a', name: 'Первый', initiative: 20 });
    const second = combatant({ id: 'b', name: 'Второй', initiative: 10 });
    const onUpdate = renderTracker(
      state({
        isActive: true,
        currentTurnIndex: 0,
        combatants: [first, second],
      })
    );

    const externalDialog = document.createElement('div');
    externalDialog.setAttribute('role', 'dialog');
    document.body.appendChild(externalDialog);
    try {
      fireEvent.keyDown(document.body, { key: ' ', code: 'Space' });
      expect(onUpdate).not.toHaveBeenCalled();
    } finally {
      externalDialog.remove();
    }
  });

  it('closes open combatant modals when combat is cleared or target combatant disappears', async () => {
    const user = userEvent.setup();
    const target = combatant({ id: 'hero-1', name: 'Герой', initiative: 18 });
    const initialState = state({
      isActive: true,
      currentTurnIndex: 0,
      combatants: [target],
    });
    const onUpdate = vi.fn();

    const { rerender } = render(
      <CombatTrackerView
        combatState={initialState}
        onUpdateCombatState={onUpdate}
        party={[]}
        templates={[]}
        encounters={[]}
      />
    );

    await user.click(screen.getByRole('button', { name: 'Урон/Хил' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    rerender(
      <CombatTrackerView
        combatState={null}
        onUpdateCombatState={onUpdate}
        party={[]}
        templates={[]}
        encounters={[]}
      />
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    const remaining = state({isActive: true, combatants: [
      combatant({id:'b', name:'Второй'}), combatant({id:'c', name:'Третий'}),
    ]});
    rerender(<CombatTrackerView combatState={remaining} onUpdateCombatState={onUpdate}
      party={[]} templates={[]} encounters={[]} />);
    fireEvent.keyDown(document.body, { key: ' ', code: 'Space' });
    expect(onUpdate).toHaveBeenCalledWith(expect.objectContaining({ currentTurnIndex: 1 }));

    rerender(
      <CombatTrackerView
        combatState={initialState}
        onUpdateCombatState={onUpdate}
        party={[]}
        templates={[]}
        encounters={[]}
      />
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Урон/Хил' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    try {
      await user.click(screen.getByRole('button', { name: 'Очистить список боя' }));
    } finally {
      confirmSpy.mockRestore();
    }

    expect(onUpdate).toHaveBeenLastCalledWith(null);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('shows party dossier info (playerName, passive perception, notes with rolls) for player characters in combat', async () => {
    const user = userEvent.setup();
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const partyHero: PartyMember = {
      id: 'hero-elias',
      name: 'Элиас Ночной Ветер',
      playerName: 'Дмитрий',
      maxHp: 21,
      currentHp: 21,
      armorClass: 15,
      initiativeModifier: 4,
      passivePerception: 16,
      notes: 'Плут / Эльф. Скрытая атака (+2d6), Хитрое действие.',
      color: '#10b981',
    };
    const heroCombatant = combatant({
      id: 'comb-hero',
      name: partyHero.name,
      type: 'player',
      initiative: 18,
      initiativeModifier: 4,
      notes: partyHero.notes || '',
      sourcePartyMemberId: partyHero.id,
    });
    const onUpdate = renderTracker(
      state({ isActive: true, currentTurnIndex: 0, combatants: [heroCombatant] }),
      [partyHero]
    );

    // Passive perception chip is visible on the player's combat card
    expect(screen.getByText(/ПП 16/)).toBeInTheDocument();

    // Opening player card modal shows party info and clickable dice formula
    await user.click(screen.getByTitle('Открыть карточку героя'));
    const dialog = screen.getByRole('dialog', { name: `Статблок: ${partyHero.name}` });
    expect(within(dialog).getByText('Дмитрий')).toBeInTheDocument();
    expect(within(dialog).getByText('16')).toBeInTheDocument();
    expect(within(dialog).getByText(/Плут \/ Эльф/)).toBeInTheDocument();

    await user.click(within(dialog).getByTitle('Бросить 2d6'));
    const updatedState = onUpdate.mock.calls[0][0] as ActiveCombatState;
    expect(updatedState.log[0].type).toBe('roll');
    expect(updatedState.log[0].message).toContain('Элиас Ночной Ветер');
  });

  it('keeps row position when editing initiative manually until clicking Сортировать', async () => {
    const user = userEvent.setup();
    const heroRow = combatant({ id: 'hero', name: 'Герой', type: 'player', initiative: 10 });
    const ogreRow = combatant({ id: 'ogre', name: 'Огр', type: 'enemy', initiative: 8 });
    const onUpdate = renderTracker(
      state({ isActive: false, combatants: [heroRow, ogreRow] })
    );

    const ogreInput = screen.getByLabelText('Инициатива Огр');
    await user.clear(ogreInput);
    await user.type(ogreInput, '22');
    await user.tab(); // blur should NOT auto-sort

    const lastBeforeSort = onUpdate.mock.calls[onUpdate.mock.calls.length - 1][0] as ActiveCombatState;
    expect(lastBeforeSort.combatants.map((c) => c.id)).toEqual(['hero', 'ogre']);
    expect(lastBeforeSort.combatants[1].initiative).toBe(22);

    // Explicit "Сортировать" button sorts the list
    onUpdate.mockClear();
    const { unmount } = render(
      <CombatTrackerView
        combatState={lastBeforeSort}
        onUpdateCombatState={onUpdate}
        party={[]}
        templates={[]}
        encounters={[]}
      />
    );
    const sortButtons = screen.getAllByRole('button', { name: /Сортировать/ });
    await user.click(sortButtons[sortButtons.length - 1]);
    unmount();

    const sortedState = onUpdate.mock.calls[0][0] as ActiveCombatState;
    expect(sortedState.combatants.map((c) => c.id)).toEqual(['ogre', 'hero']);
  });

  it('allows grouping monsters and attaching a summon to a player via UI', async () => {
    const user = userEvent.setup();
    const playerRow = combatant({ id: 'p1', name: 'Мира', type: 'player', initiative: 17 });
    const gob1 = combatant({ id: 'g1', name: 'Гоблин 1', type: 'enemy', initiative: 12 });
    const gob2 = combatant({ id: 'g2', name: 'Гоблин 2', type: 'enemy', initiative: 7 });

    const onUpdate = renderTracker(
      state({ isActive: false, combatants: [playerRow, gob1, gob2] })
    );

    // Group identical monsters via the group modal
    await user.click(screen.getByLabelText('Группа инициативы: Гоблин 1'));
    const groupDialog = screen.getByRole('dialog', { name: 'Группа инициативы: Гоблин 1' });
    await user.click(within(groupDialog).getByRole('button', { name: /Объединить всех «Гоблин»/ }));

    const groupedState = onUpdate.mock.calls[0][0] as ActiveCombatState;
    expect(groupedState.combatants[1].initiativeGroupId).toBeTruthy();
    expect(groupedState.combatants[1].initiativeGroupId).toBe(
      groupedState.combatants[2].initiativeGroupId
    );
    expect(groupedState.combatants[2].initiative).toBe(12);

    // Add a summon directly to the player's initiative
    onUpdate.mockClear();
    await user.click(screen.getByLabelText('Призыв для Мира'));
    const addDialog = screen.getByRole('dialog', { name: 'Добавить участника в бой' });
    await user.type(within(addDialog).getByPlaceholderText(/Призванный волк/i), 'Духовное оружие');
    await user.click(within(addDialog).getByRole('button', { name: /Добавить в бой/ }));

    const summonedState = onUpdate.mock.calls[0][0] as ActiveCombatState;
    expect(summonedState.combatants.map((c) => c.name)).toEqual([
      'Мира',
      'Духовное оружие',
      'Гоблин 1',
      'Гоблин 2',
    ]);
    expect(summonedState.combatants[1].initiative).toBe(17);
    expect(summonedState.combatants[0].initiativeGroupId).toBe(
      summonedState.combatants[1].initiativeGroupId
    );
  });
});
