import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EditCombatantModal } from './EditCombatantModal';
import { Combatant } from '../../types/combat';

const combatant: Combatant = {
  id: 'c-1',
  name: 'Стражник',
  type: 'enemy',
  initiative: 12,
  initiativeModifier: 2,
  hp: { current: 10, max: 10, temp: 0 },
  armorClass: 15,
  conditions: [],
  notes: '',
  isDefeated: false,
  isDelayed: false,
};

function renderModal(onSave = vi.fn()) {
  const onClose = vi.fn();
  render(
    <EditCombatantModal
      isOpen
      onClose={onClose}
      combatant={combatant}
      diceSystem="d20"
      onSave={onSave}
    />
  );
  return { onSave, onClose };
}

describe('EditCombatantModal', () => {
  it('clamps current HP to the new maximum and keeps text armor class', async () => {
    const user = userEvent.setup();
    const { onSave, onClose } = renderModal();

    const maxHpInput = screen.getByLabelText('Максимальные HP');
    fireEvent.change(maxHpInput, { target: { value: '5' } });

    const armorClassInput = screen.getByLabelText('Класс доспеха');
    fireEvent.change(armorClassInput, { target: { value: '15 (щит)' } });

    await user.click(screen.getByRole('button', { name: /Сохранить изменения/ }));

    expect(onSave).toHaveBeenCalledWith(
      'c-1',
      expect.objectContaining({
        armorClass: '15 (щит)',
        hp: { current: 5, max: 5, temp: 0 },
        isDefeated: false,
      })
    );
    expect(onClose).toHaveBeenCalled();
  });

  it('turns a negative current HP into zero and marks the combatant defeated', async () => {
    const user = userEvent.setup();
    const { onSave } = renderModal();

    const currentHpInput = screen.getByLabelText('Текущие HP');
    fireEvent.change(currentHpInput, { target: { value: '-3' } });

    await user.click(screen.getByRole('button', { name: /Сохранить изменения/ }));

    expect(onSave).toHaveBeenCalledWith(
      'c-1',
      expect.objectContaining({
        hp: { current: 0, max: 10, temp: 0 },
        isDefeated: true,
      })
    );
  });

  it('saves whether notes should be open by default', async () => {
    const user = userEvent.setup();
    const { onSave } = renderModal();

    await user.click(screen.getByLabelText('Показывать заметку сразу'));
    await user.click(screen.getByRole('button', { name: /Сохранить изменения/ }));

    expect(onSave).toHaveBeenCalledWith(
      'c-1',
      expect.objectContaining({ notesVisibleByDefault: true })
    );
  });

  it('saves notes and actions separately', async () => {
    const user = userEvent.setup();
    const { onSave } = renderModal();

    await user.type(screen.getByLabelText('Заметки'), 'Сидят в укрытии');
    await user.type(screen.getByLabelText('Действия и атаки'), 'Короткий лук: +4');

    await user.click(screen.getByRole('button', { name: /Сохранить изменения/ }));

    expect(onSave).toHaveBeenCalledWith(
      'c-1',
      expect.objectContaining({
        notes: 'Сидят в укрытии',
        actionsAndAttacks: 'Короткий лук: +4',
      })
    );
  });

  it('allows entering a negative initiative without snapping back to zero', async () => {
    const user = userEvent.setup();
    const { onSave } = renderModal();

    const initInput = screen.getByLabelText('Текущая инициатива');
    await user.clear(initInput);
    await user.type(initInput, '-2');
    await user.click(screen.getByRole('button', { name: /Сохранить изменения/ }));

    expect(onSave).toHaveBeenCalledWith('c-1', expect.objectContaining({ initiative: -2 }));
  });
});
