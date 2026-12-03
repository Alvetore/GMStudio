/** Event the Android shell dispatches once its "Save as" dialog is done. */
export const ANDROID_SAVED_EVENT = 'rpg-android-saved';

interface AndroidSavedDetail {
  id?: string;
  ok?: boolean;
}

/**
 * Saves a text file. Desktop browsers download it through a Blob link. The
 * Android WebView cannot download Blob or data: links, so there the file goes
 * to the native "Save as" dialog and the promise resolves with its outcome.
 */
export function saveTextFile(
  filename: string,
  content: string,
  mimeType = 'application/json'
): Promise<boolean> {
  const bridge = typeof window !== 'undefined' ? window.RPGAndroid : undefined;
  if (bridge?.saveFile) {
    return new Promise((resolve) => {
      const id = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
      const onSaved = (event: Event) => {
        const detail = (event as CustomEvent<AndroidSavedDetail>).detail;
        if (detail?.id !== id) return;
        window.removeEventListener(ANDROID_SAVED_EVENT, onSaved);
        resolve(Boolean(detail.ok));
      };
      window.addEventListener(ANDROID_SAVED_EVENT, onSaved);
      try {
        bridge.saveFile(id, filename, mimeType, content);
      } catch {
        window.removeEventListener(ANDROID_SAVED_EVENT, onSaved);
        resolve(false);
      }
    });
  }
  try {
    const url = URL.createObjectURL(new Blob([content], { type: mimeType }));
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return Promise.resolve(true);
  } catch {
    return Promise.resolve(false);
  }
}
