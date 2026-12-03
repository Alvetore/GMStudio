import { afterEach, describe, expect, it, vi } from 'vitest';
import { ANDROID_SAVED_EVENT, saveTextFile } from './fileDownload';

function installUrlObjectApi(createObjectURL = vi.fn((_blob: Blob) => 'blob:backup')) {
  URL.createObjectURL = createObjectURL;
  URL.revokeObjectURL = vi.fn();
  return createObjectURL;
}

function installAndroidShell(saveFile = vi.fn()) {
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

function reportSaved(id: string, ok: boolean) {
  window.dispatchEvent(new CustomEvent(ANDROID_SAVED_EVENT, { detail: { id, ok } }));
}

const flushMicrotasks = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  delete window.RPGAndroid;
  vi.restoreAllMocks();
});

describe('saveTextFile', () => {
  it('downloads through a Blob link where no Android shell is present', async () => {
    vi.useFakeTimers();
    try {
      const createObjectURL = installUrlObjectApi();
      const click = vi.spyOn(HTMLElement.prototype, 'click').mockImplementation(() => {});
      // Remember the link, but still append it: the export removes it afterwards.
      const appended: Node[] = [];
      const appendChild = document.body.appendChild.bind(document.body);
      vi.spyOn(document.body, 'appendChild').mockImplementation((node) => {
        appended.push(node);
        return appendChild(node);
      });

      await expect(saveTextFile('backup.json', '{"a":1}')).resolves.toBe(true);

      expect((createObjectURL.mock.calls[0][0] as Blob).type).toBe('application/json');
      const link = appended[0] as HTMLAnchorElement;
      expect(link.href).toBe('blob:backup');
      expect(link.download).toBe('backup.json');
      expect(click).toHaveBeenCalledTimes(1);
      expect(document.body.contains(link)).toBe(false);
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:backup');
    } finally {
      vi.useRealTimers();
    }
  });

  it('resolves false when the download cannot be started', async () => {
    installUrlObjectApi(vi.fn(() => {
      throw new Error('no blob storage');
    }));

    await expect(saveTextFile('backup.json', '{}')).resolves.toBe(false);
  });

  it('hands the file to the Android shell and resolves with the dialog outcome', async () => {
    const saveFile = installAndroidShell();
    const createObjectURL = installUrlObjectApi();
    const removeEventListener = vi.spyOn(window, 'removeEventListener');

    const pending = saveTextFile('backup.json', '{"a":1}', 'text/plain');
    expect(saveFile).toHaveBeenCalledTimes(1);
    const [id, name, mimeType, content] = saveFile.mock.calls[0];
    expect(name).toBe('backup.json');
    expect(mimeType).toBe('text/plain');
    expect(content).toBe('{"a":1}');
    expect(id).toBeTruthy();

    // Another export's result must not settle this one.
    reportSaved('another-export', true);
    await flushMicrotasks();
    let settled = false;
    void pending.then(() => {
      settled = true;
    });
    await flushMicrotasks();
    expect(settled).toBe(false);

    reportSaved(id, true);
    await expect(pending).resolves.toBe(true);
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(removeEventListener).toHaveBeenCalledWith(ANDROID_SAVED_EVENT, expect.any(Function));
  });

  it('resolves false when the Android save dialog is cancelled', async () => {
    const saveFile = installAndroidShell();

    const pending = saveTextFile('backup.json', '{}');
    reportSaved(saveFile.mock.calls[0][0], false);

    await expect(pending).resolves.toBe(false);
  });

  it('resolves false and stops listening when the shell call throws', async () => {
    const saveFile = installAndroidShell(
      vi.fn(() => {
        throw new Error('bridge gone');
      })
    );
    const removeEventListener = vi.spyOn(window, 'removeEventListener');

    await expect(saveTextFile('backup.json', '{}')).resolves.toBe(false);

    expect(saveFile).toHaveBeenCalledTimes(1);
    expect(removeEventListener).toHaveBeenCalledWith(ANDROID_SAVED_EVENT, expect.any(Function));
  });
});
