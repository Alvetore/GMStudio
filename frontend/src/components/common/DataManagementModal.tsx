import React, { useEffect, useState, useRef } from 'react';
import { Storage } from '../../utils/storage';
import { saveTextFile } from '../../utils/fileDownload';
import { useDialogAccessibility } from '../../utils/useDialogAccessibility';
import { X, Download, Upload, RotateCcw, AlertTriangle, Check, FileJson, Copy } from 'lucide-react';

interface Props {
  isOpen: boolean;
  onClose: () => void;
  onDataReloaded: () => void;
}

export const DataManagementModal: React.FC<Props> = ({ isOpen, onClose, onDataReloaded }) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [statusMsg, setStatusMsg] = useState<{ text: string; error?: boolean } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setStatusMsg(null);
    }
  }, [isOpen]);

  const dialogRef = useDialogAccessibility(isOpen, onClose);

  if (!isOpen) return null;

  const handleExport = async () => {
    try {
      const dataStr = Storage.exportAll();
      const dateStr = new Date().toISOString().slice(0, 10);
      const saved = await saveTextFile(`ttrpg_initiative_backup_${dateStr}.json`, dataStr);
      setStatusMsg(
        saved
          ? { text: 'Данные успешно экспортированы в JSON-файл!' }
          : { text: 'Сохранение файла отменено', error: true }
      );
    } catch {
      setStatusMsg({ text: 'Не удалось экспортировать данные', error: true });
    }
  };

  const handleCopyJson = async () => {
    try {
      const dataStr = Storage.exportAll();
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(dataStr);
        setStatusMsg({ text: 'Резервная копия JSON скопирована в буфер обмена!' });
      } else {
        setStatusMsg({ text: 'Буфер обмена недоступен в этом браузере', error: true });
      }
    } catch {
      setStatusMsg({ text: 'Не удалось скопировать данные в буфер обмена', error: true });
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (!content) {
        setStatusMsg({ text: 'Выбранный файл пуст', error: true });
        return;
      }

      if (
        !window.confirm(
          'Импорт заменит текущие шаблоны, партию, энкаунтеры, библиотеку состояний и активный бой данными из файла. Продолжить?'
        )
      ) {
        return;
      }

      const res = Storage.importAll(content);
      if (res.success) {
        setStatusMsg({ text: 'Данные успешно импортированы и обновлены!' });
        onDataReloaded();
      } else {
        setStatusMsg({ text: res.error || 'Ошибка при чтении файла', error: true });
      }
    };
    reader.onerror = () => {
      setStatusMsg({ text: 'Не удалось прочитать выбранный файл', error: true });
    };
    reader.readAsText(file);
    // Reset file input
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleResetToDefaults = () => {
    if (confirm('Сбросить базу к базовым шаблонам и энкаунтерам по умолчанию? Текущие данные будут заменены.')) {
      const result = Storage.resetToDefaults();
      if (!result.success) {
        setStatusMsg({ text: result.error || 'Не удалось сбросить данные', error: true });
        return;
      }
      setStatusMsg({ text: 'База сброшена к исходным данным!' });
      onDataReloaded();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm animate-in fade-in duration-150">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Управление данными и резервная копия"
        tabIndex={-1}
        className="flex max-h-full flex-col bg-slate-900 border border-slate-700/80 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden focus:outline-none"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-800 bg-slate-900/90">
          <div className="flex items-center gap-2">
            <FileJson className="w-5 h-5 text-amber-400" />
            <h3 className="text-sm sm:text-base font-bold text-white font-rpg">Управление данными и Бэкап</h3>
          </div>
          <button
            onClick={onClose}
            aria-label="Закрыть"
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 space-y-3.5 overflow-y-auto p-4 sm:space-y-4 sm:p-5">
          {statusMsg && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center gap-2 ${
                statusMsg.error
                  ? 'bg-red-950/60 border border-red-800 text-red-300'
                  : 'bg-emerald-950/60 border border-emerald-800 text-emerald-300'
              }`}
            >
              {statusMsg.error ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <Check className="w-4 h-4 shrink-0" />}
              <span>{statusMsg.text}</span>
            </div>
          )}

          <p className="text-xs text-slate-400 leading-relaxed">
            Все ваши партии, существа, энкаунтеры, библиотека состояний и активный бой автоматически сохраняются в браузере (LocalStorage). Вы можете экспортировать их в единый JSON-файл для переноса на другое устройство или создания резервной копии. Импорт полностью заменяет текущие данные содержимым файла.
          </p>

          <div className="space-y-2.5">
            {/* Export */}
            <button
              type="button"
              onClick={handleExport}
              className="w-full py-3 px-4 bg-slate-800 hover:bg-slate-700 hover:border-amber-500/50 border border-slate-700 rounded-xl text-xs font-bold text-white transition flex items-center justify-between group"
            >
              <div className="flex items-center gap-2.5">
                <Download className="w-4 h-4 text-amber-400 group-hover:scale-110 transition" />
                <div className="text-left">
                  <div>Экспорт всех данных в JSON</div>
                  <div className="text-[10px] text-slate-400 font-normal">Скачать резервную копию на диск</div>
                </div>
              </div>
              <span className="text-[10px] bg-slate-900 text-slate-300 px-2 py-1 rounded">.json</span>
            </button>

            {/* Copy JSON fallback (handy on mobile WebViews) */}
            <button
              type="button"
              onClick={() => void handleCopyJson()}
              className="w-full py-2.5 px-4 bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-amber-500/40 rounded-xl text-xs font-semibold text-slate-300 hover:text-white transition flex items-center justify-between"
            >
              <div className="flex items-center gap-2.5">
                <Copy className="w-4 h-4 text-amber-400" />
                <span>Скопировать JSON в буфер обмена</span>
              </div>
              <span className="text-[10px] text-slate-500">для телефона</span>
            </button>

            {/* Import */}
            <div>
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileChange}
                accept=".json,application/json"
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="w-full py-3 px-4 bg-slate-800 hover:bg-slate-700 hover:border-blue-500/50 border border-slate-700 rounded-xl text-xs font-bold text-white transition flex items-center justify-between group"
              >
                <div className="flex items-center gap-2.5">
                  <Upload className="w-4 h-4 text-blue-400 group-hover:scale-110 transition" />
                  <div className="text-left">
                    <div>Импорт данных из JSON</div>
                    <div className="text-[10px] text-slate-400 font-normal">Восстановить из файла или перенести с телефона</div>
                  </div>
                </div>
                <span className="text-[10px] bg-slate-900 text-slate-300 px-2 py-1 rounded">Выбрать</span>
              </button>
            </div>

            {/* Reset */}
            <button
              type="button"
              onClick={handleResetToDefaults}
              className="w-full py-2.5 px-4 bg-slate-900 hover:bg-red-950/40 border border-slate-800 hover:border-red-900/50 rounded-xl text-xs font-semibold text-slate-400 hover:text-red-300 transition flex items-center gap-2.5"
            >
              <RotateCcw className="w-4 h-4 text-slate-500" />
              <span>Сбросить к демонстрационным данным</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
