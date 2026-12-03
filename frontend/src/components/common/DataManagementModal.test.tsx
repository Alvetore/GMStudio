import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DataManagementModal } from './DataManagementModal';
import { Storage } from '../../utils/storage';
import { CreatureTemplate } from '../../types/combat';

const importedTemplate: CreatureTemplate = {
  id: 'tpl-imported',
  name: 'Импортированный гоблин',
  englishName: 'Imported Goblin',
  type: 'enemy',
  maxHp: 7,
  armorClass: 15,
  initiativeModifier: 2,
  tags: ['Гоблиноид'],
  notes: 'Скимитар',
  cr: '1/4',
  edition: '5e14',
  createdAt: 1,
};

function backupFile(payload: unknown) {
  return new File([JSON.stringify(payload)], 'backup.json', { type: 'application/json' });
}

function renderModal(onDataReloaded = vi.fn()) {
  const utils = render(
    <DataManagementModal isOpen onClose={() => {}} onDataReloaded={onDataReloaded} />
  );
  const input = utils.container.querySelector('input[type="file"]') as HTMLInputElement;
  return { ...utils, input, onDataReloaded };
}

describe('DataManagementModal import', () => {
  it('imports a valid backup and reloads application data', async () => {
    const user = userEvent.setup();
    Storage.saveTemplates([]);
    const confirmSpy = vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { input, onDataReloaded } = renderModal();

    await user.upload(
      input,
      backupFile({
        version: 1,
        exportDate: '2026-01-01T00:00:00.000Z',
        templates: [importedTemplate],
        party: [],
        encounters: [],
        activeCombat: null,
      })
    );

    expect(await screen.findByText('Данные успешно импортированы и обновлены!')).toBeInTheDocument();
    await waitFor(() => expect(onDataReloaded).toHaveBeenCalledTimes(1));
    expect(Storage.getTemplates()).toEqual([importedTemplate]);
    expect(confirmSpy).toHaveBeenCalled();
  });

  it('shows an error and keeps existing data for an invalid backup', async () => {
    const user = userEvent.setup();
    Storage.saveTemplates([importedTemplate]);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    const { input, onDataReloaded } = renderModal();

    await user.upload(input, backupFile({ hello: 'world' }));

    expect(
      await screen.findByText(/нет ни одного известного раздела/)
    ).toBeInTheDocument();
    expect(onDataReloaded).not.toHaveBeenCalled();
    expect(Storage.getTemplates()).toEqual([importedTemplate]);
  });

  it('does nothing when the confirmation is declined', async () => {
    const user = userEvent.setup();
    Storage.saveTemplates([]);
    vi.spyOn(window, 'confirm').mockReturnValue(false);
    const { input, onDataReloaded } = renderModal();

    await user.upload(
      input,
      backupFile({
        templates: [importedTemplate],
        party: [],
        encounters: [],
        activeCombat: null,
      })
    );

    await waitFor(() => expect(window.confirm).toHaveBeenCalled());
    expect(onDataReloaded).not.toHaveBeenCalled();
    expect(Storage.getTemplates()).toEqual([]);
  });
});

describe('DataManagementModal export', () => {
  function prepareDownload() {
    const createObjectURL = vi.fn((_blob: Blob) => 'blob:backup');
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = vi.fn();
    // Remember what the export appends, but still let it reach the body
    // (the rendered container goes there too).
    const appended: Node[] = [];
    const appendChild = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node) => {
      appended.push(node);
      return appendChild(node);
    });
    vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(() => {});
    return { createObjectURL, appended };
  }

  function installAndroidShell() {
    const saveFile = vi.fn();
    window.RPGAndroid = {
      getMode: () => 'local',
      getVersion: () => '2.0.0',
      scanRemote: () => {},
      scanTransfer: () => {},
      connectRemote: () => {},
      openLocal: () => {},
      saveFile,
    };
    return saveFile;
  }

  function readBlob(blob: Blob) {
    return new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.readAsText(blob);
    });
  }

  afterEach(() => {
    delete window.RPGAndroid;
    vi.restoreAllMocks();
  });

  it('downloads a dated JSON backup with all data on the desktop', async () => {
    const user = userEvent.setup();
    Storage.saveTemplates([importedTemplate]);
    const { createObjectURL, appended } = prepareDownload();
    renderModal();

    await user.click(screen.getByRole('button', { name: /Экспорт всех данных в JSON/ }));

    expect(await screen.findByText('Данные успешно экспортированы в JSON-файл!')).toBeInTheDocument();
    const blob = createObjectURL.mock.calls[0][0] as Blob;
    expect(blob.type).toBe('application/json');
    expect(JSON.parse(await readBlob(blob)).templates).toEqual([importedTemplate]);
    const link = appended.find((node): node is HTMLAnchorElement => node instanceof HTMLAnchorElement);
    expect(link?.download).toMatch(/^ttrpg_initiative_backup_\d{4}-\d{2}-\d{2}\.json$/);
  });

  it('waits for the Android save dialog and reports when it is cancelled', async () => {
    const user = userEvent.setup();
    const saveFile = installAndroidShell();
    const { createObjectURL } = prepareDownload();
    renderModal();

    await user.click(screen.getByRole('button', { name: /Экспорт всех данных в JSON/ }));

    await waitFor(() => expect(saveFile).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Данные успешно экспортированы в JSON-файл!')).not.toBeInTheDocument();
    expect(saveFile.mock.calls[0][1]).toMatch(/^ttrpg_initiative_backup_/);
    window.dispatchEvent(
      new CustomEvent('rpg-android-saved', { detail: { id: saveFile.mock.calls[0][0], ok: false } })
    );

    expect(await screen.findByText('Сохранение файла отменено')).toBeInTheDocument();
    expect(createObjectURL).not.toHaveBeenCalled();
  });
});
