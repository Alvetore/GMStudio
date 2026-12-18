import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { CreatureTemplate, Encounter } from '../../types/combat';
import { TemplatesView } from './TemplatesView';

const goblin: CreatureTemplate = {
  id: 'tpl-goblin',
  name: 'Гоблин-лучник',
  type: 'enemy',
  cr: '1/4',
  maxHp: 7,
  armorClass: 15,
  initiativeModifier: 2,
  tags: ['Гоблиноид'],
  notes: 'Держится на дистанции',
  actionsAndAttacks: 'Короткий лук: +4, 1d6+2',
  createdAt: 1,
};

const sampleEncounter: Encounter = {
  id: 'enc-1',
  title: 'Засада на тракте',
  description: '',
  tags: [],
  monsters: [],
  difficulty: 'medium',
  createdAt: 1,
  updatedAt: 1,
};

function Harness({ initialEncounters = [sampleEncounter] }: { initialEncounters?: Encounter[] }) {
  const [encounters, setEncounters] = useState<Encounter[]>(initialEncounters);
  const onSaveEncounter = (enc: Encounter) => {
    setEncounters((prev) =>
      prev.some((item) => item.id === enc.id)
        ? prev.map((item) => (item.id === enc.id ? enc : item))
        : [enc, ...prev]
    );
  };

  return (
    <TemplatesView
      templates={[goblin]}
      onSaveTemplate={vi.fn()}
      onDeleteTemplate={vi.fn()}
      onDuplicateTemplate={vi.fn()}
      encounters={encounters}
      onSaveEncounter={onSaveEncounter}
    />
  );
}

describe('TemplatesView Hearthstone drag-to-encounter dock', () => {
  it('drags a monster card into the bottom encounter dock and slams it onto the board', () => {
    render(<Harness />);

    const dragHandle = screen.getByLabelText('Перетащить в энкаунтер: Гоблин-лучник');

    // Start dragging from the card handle
    fireEvent.pointerDown(dragHandle, {
      clientX: 200,
      clientY: 160,
      button: 0,
      pointerType: 'mouse',
    });
    // Cross movement threshold -> expands the encounter drop board
    fireEvent.pointerMove(window, { clientX: 220, clientY: 200 });

    const dropDock = screen.getByTestId('encounter-drop-dock');
    vi.spyOn(dropDock, 'getBoundingClientRect').mockReturnValue({
      left: 50,
      right: 900,
      top: 520,
      bottom: 700,
      width: 850,
      height: 180,
      x: 50,
      y: 520,
      toJSON: () => ({}),
    });

    // Hover over the encounter drop zone
    fireEvent.pointerMove(window, { clientX: 360, clientY: 600 });
    expect(within(dropDock).getByText(/Отпустите, чтобы добавить на поле/i)).toBeInTheDocument();

    // Release over the drop zone -> slams monster into encounter
    fireEvent.pointerUp(window, { clientX: 360, clientY: 600 });
    expect(within(dropDock).getByText('Гоблин-лучник')).toBeInTheDocument();
    expect(within(dropDock).getByText('×1')).toBeInTheDocument();

    // Dragging outside the drop zone does not add another copy
    fireEvent.pointerDown(dragHandle, {
      clientX: 200,
      clientY: 160,
      button: 0,
      pointerType: 'mouse',
    });
    fireEvent.pointerMove(window, { clientX: 250, clientY: 220 });
    fireEvent.pointerUp(window, { clientX: 250, clientY: 220 });
    expect(within(dropDock).getByText('×1')).toBeInTheDocument();
  });

  it('supports quick + Сцена button, count controls, and creating a new encounter in the dock', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('button', { name: /\+ Сцена/ }));
    const dropDock = screen.getByTestId('encounter-drop-dock');
    expect(within(dropDock).getByText('×1')).toBeInTheDocument();

    await user.click(within(dropDock).getByLabelText('Увеличить количество: Гоблин-лучник'));
    expect(within(dropDock).getByText('×2')).toBeInTheDocument();

    await user.click(within(dropDock).getByTitle('Создать новый энкаунтер'));
    await user.type(
      within(dropDock).getByPlaceholderText('Название нового энкаунтера...'),
      'Логово дракона'
    );
    await user.click(within(dropDock).getByRole('button', { name: 'Создать' }));

    const select = within(dropDock).getByLabelText('Целевой энкаунтер') as HTMLSelectElement;
    expect(select.options[select.selectedIndex].text).toContain('Логово дракона');
  });
});
