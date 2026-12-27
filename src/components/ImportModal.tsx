/**
 * Import dialog: file, drag and drop, URL or pasted text.
 *
 * All four go through the same reader (`importParse`) and the same sorter
 * (`importCollect`), so the preview shows exactly what the Import button saves.
 * Data that gives no clue about its kind goes to the list of the open tab.
 */
import React, { useRef, useState } from "react";
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';
import { safeText } from '../i18n/safeText';
import { AlertTriangle, Clipboard, Download, FileText, Globe, Upload, X } from "lucide-react";
import { MCPServer, Model, Skill } from "../types";
import { useTheme } from "../context/ThemeContext";
import { useEntityType } from "../context/EntityTypeContext";
import { useBodyScrollLock } from "../hooks/useBodyScrollLock";
import { useDialog } from '../hooks/useDialog';
import { isHostedBuild } from "../utils/hosted";
import { collectImport, ImportBatch } from "../utils/importCollect";
import { assertImportSize, ImportError, parseImportBytes, parseImportText } from "../utils/importParse";
import { fetchImportSource } from "../utils/importSource";

interface ImportModalProps {
  isOpen: boolean;
  onClose: () => void;
  onImport: (models: Model[]) => void;
  /** Merges imported MCP servers and skills into their own lists. */
  onImportEntities: (mcpServers: MCPServer[], skills: Skill[]) => void;
  addConsoleLog: (msg: string) => void;
}

type ImportTab = "file" | "url" | "paste";

const PREVIEW_ROWS = 5;
const PREVIEW_CHARS = 300;

function readFileBytes(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error(safeText('import.errors.unreadable', 'Could not read the file')));
    reader.readAsArrayBuffer(file);
  });
}

/** A sentence that says why nothing can be imported. */
function describeError(t: TFunction, error: unknown, fallbackKey: string): string {
  if (!(error instanceof ImportError)) {
    return t(fallbackKey, { error: error instanceof Error ? error.message : String(error) });
  }
  const { code, detail } = error;
  switch (code) {
    case 'empty': return t('import.errors.empty', { defaultValue: 'There is no data to import.' });
    case 'tooLarge': return t('import.errors.tooLarge', { limit: detail, defaultValue: 'This is larger than the import limit of {{limit}}.' });
    case 'tooMany': return t('import.errors.tooMany', { limit: detail, defaultValue: 'This holds more than {{limit}} records. Split it and import it in parts.' });
    case 'badJson': return t('import.errors.badJson', { error: detail, defaultValue: 'This JSON is not valid: {{error}}' });
    case 'webPage': return t('import.errors.webPage', { defaultValue: 'This is a web page, not a data file. Use the link to the raw file.' });
    case 'binary': return t('import.errors.binary', { defaultValue: 'This file type is not supported. Use JSON, CSV, TSV or XLSX.' });
    case 'unrecognised': return t('import.errors.unrecognised', { defaultValue: 'This JSON has no list of models, MCP servers or skills.' });
    case 'noNames': return t('import.errors.noNames', { total: detail, defaultValue: 'Found {{total}} rows, but none could be read. Each row needs a name, for example in a column called "name" or "Model Name".' });
  }
}

export function ImportModal({ isOpen, ...props }: ImportModalProps) {
  // Mounted only while open, so an old preview or error never shows up next time.
  return isOpen ? <ImportDialog {...props} /> : null;
}

function ImportDialog({ onClose, onImport, onImportEntities, addConsoleLog }: Omit<ImportModalProps, 'isOpen'>) {
  const { t } = useTranslation();
  const dialogProps = useDialog(undefined, onClose);
  const { theme } = useTheme();
  const { activeEntity } = useEntityType();
  useBodyScrollLock(true);

  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState("");
  const [pasteText, setPasteText] = useState("");
  const [error, setError] = useState("");
  const [batch, setBatch] = useState<ImportBatch | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [activeTab, setActiveTab] = useState<ImportTab>("file");
  const fileInput = useRef<HTMLInputElement>(null);
  const latestRun = useRef(0);

  /** Reads, sorts and previews. Only the newest run may show its result. */
  const load = async (read: () => unknown, fallbackKey: string) => {
    const run = ++latestRun.current;
    setBatch(null);
    setError("");
    setBusy(true);
    try {
      const result = collectImport(await read(), activeEntity);
      if (run === latestRun.current) setBatch(result);
    } catch (err) {
      if (run === latestRun.current) setError(describeError(t, err, fallbackKey));
    } finally {
      if (run === latestRun.current) setBusy(false);
    }
  };

  const reset = () => {
    latestRun.current++;
    setBatch(null);
    setError("");
    setBusy(false);
  };

  const loadFile = (next: File) => {
    setFile(next);
    return load(async () => {
      assertImportSize(next.size);
      return parseImportBytes(await readFileBytes(next), next.name);
    }, 'errors.parseFile');
  };

  const loadUrl = () => load(async () => {
    const source = await fetchImportSource(url);
    return parseImportBytes(source.data, source.name);
  }, 'errors.fetchError');

  const loadPaste = () => load(() => parseImportText(pasteText), 'errors.parsePaste');

  const holdsFiles = (event: React.DragEvent) => Array.from(event.dataTransfer.types).includes('Files');

  // The whole dialog takes the drop: a file that misses the box would otherwise
  // make the window navigate to it.
  const dropProps = {
    onDragOver: (event: React.DragEvent) => {
      if (!holdsFiles(event)) return;
      event.preventDefault();
      setDragging(true);
    },
    onDragLeave: (event: React.DragEvent) => {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
    },
    onDrop: (event: React.DragEvent) => {
      if (!holdsFiles(event)) return;
      event.preventDefault();
      setDragging(false);
      const dropped = event.dataTransfer.files[0];
      if (!dropped) return;
      setActiveTab("file");
      void loadFile(dropped);
    },
  };

  const listName = activeEntity === 'models' ? null : t(`entityTabs.${activeEntity}`);
  const records = batch ? [...batch.models, ...batch.mcpServers, ...batch.skills] : [];
  const entityCount = batch ? batch.mcpServers.length + batch.skills.length : 0;

  const handleConfirmImport = () => {
    if (!batch) return;
    addConsoleLog(`ImportModal: Importing ${batch.models.length} models, ${batch.mcpServers.length} MCP servers, ${batch.skills.length} skills`);
    if (batch.models.length > 0) onImport(batch.models);
    if (entityCount > 0) onImportEntities(batch.mcpServers, batch.skills);
    onClose();
  };

  const bgInput = "border border-border bg-input text-text";
  const tabStyle = theme === "dark"
    ? "px-4 py-2 hover:bg-zinc-800 cursor-pointer"
    : "px-4 py-2 hover:bg-gray-100 cursor-pointer";
  const tabActiveStyle = "border-b-2 border-violet-500 font-medium";
  const actionStyle = `rounded-xl ${bgInput} px-4 py-2 w-full flex items-center justify-center gap-1 hover:bg-zinc-800 disabled:opacity-50`;

  const tabs: { id: ImportTab; label: string; icon: React.ElementType }[] = [
    { id: "file", label: t('import.tabs.file'), icon: FileText },
    ...(isHostedBuild() ? [] : [{ id: "url" as const, label: t('import.tabs.url'), icon: Globe }]),
    { id: "paste", label: t('import.tabs.paste'), icon: Clipboard },
  ];

  const counts = batch ? [
    [t('entityTabs.models'), batch.models.length],
    [t('entityTabs.mcp'), batch.mcpServers.length],
    [t('entityTabs.skills'), batch.skills.length],
  ].filter(([, count]) => count) : [];

  return (
    <div {...dialogProps} {...dropProps} className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-2 sm:p-4" onClick={onClose}>
      <div className="w-full max-w-3xl max-h-[85vh] overflow-y-auto rounded-2xl border p-4 border-border bg-bg text-text" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Download size={18} />
            <h3 className="text-base font-semibold">{listName ? `${t('common.import')}: ${listName}` : t('import.title')}</h3>
          </div>
          <button onClick={onClose} className={`rounded-xl ${bgInput} px-3 py-1 text-xs`}>{t('common.close')}</button>
        </div>

        <div className="space-y-4">
          <p className="mb-4 text-sm text-gray-600 dark:text-gray-400">
            {listName
              ? t('import.listDescription', { list: listName, defaultValue: 'The data decides which list each record joins. Rows that could be anything join this one: {{list}}.' })
              : t('import.description')}
          </p>

          <div className="flex border-b mb-4 border-border">
            {tabs.map(tab => (
              <button
                key={tab.id}
                className={`${tabStyle} ${activeTab === tab.id ? tabActiveStyle : ""} flex items-center gap-1`}
                aria-pressed={activeTab === tab.id}
                onClick={() => {
                  if (tab.id === activeTab) return;
                  setActiveTab(tab.id);
                  reset();
                }}
              >
                <tab.icon size={16} />
                {tab.label}
              </button>
            ))}
          </div>

          {activeTab === "file" && (
            <div className="rounded-xl border p-4 border-border bg-card">
              <div className="flex items-center gap-2 mb-3">
                <input
                  ref={fileInput}
                  type="file"
                  id="file-upload"
                  accept=".csv,.tsv,.json,.xlsx,.xls,.ods,.txt"
                  onChange={(e) => {
                    const chosen = e.target.files?.[0];
                    e.target.value = ''; // so the same file can be chosen again after a fix
                    if (chosen) void loadFile(chosen);
                  }}
                  className="hidden"
                />
                <div className="flex-1">
                  {file ? (
                    <div className={`rounded-lg ${bgInput} p-2 flex items-center justify-between ${dragging ? 'border-violet-500' : ''}`}>
                      <span>{file.name}</span>
                      <button
                        onClick={() => { setFile(null); reset(); }}
                        aria-label={t('common.remove')}
                        className="text-red-500 hover:text-red-600"
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => fileInput.current?.click()}
                      className={`w-full rounded-lg ${bgInput} border-dashed p-4 text-center ${dragging ? 'border-violet-500' : ''}`}
                    >
                      <span className="block mb-2">{t('import.dropzone')}</span>
                      <span className="block text-xs text-gray-500 dark:text-gray-400">{t('import.supportedFormats')}</span>
                    </button>
                  )}
                </div>
                <button
                  className={`rounded-xl ${bgInput} px-3 py-2 flex items-center gap-1 whitespace-nowrap hover:bg-zinc-800`}
                  onClick={() => fileInput.current?.click()}
                >
                  <Upload size={16} />
                  {t('import.browse')}
                </button>
              </div>

              {file && (
                <button className={actionStyle} onClick={() => loadFile(file)} disabled={busy}>
                  <Upload size={16} />
                  {t('import.process')}
                </button>
              )}
            </div>
          )}

          {activeTab === "url" && (
            <div className="rounded-xl border p-4 border-border bg-card">
              <div className="mb-2">
                <label htmlFor="import-url" className="block text-xs mb-1">{t('import.enterUrl')}</label>
                <input
                  id="import-url"
                  type="text"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="https://example.com/models.json"
                  className={`w-full rounded-lg ${bgInput} px-2 py-1.5 text-sm`}
                />
              </div>
              <p className="text-xs mb-3 text-gray-500 dark:text-gray-400">
                {t('import.supportedFormats')}
              </p>
              <button className={actionStyle} onClick={loadUrl} disabled={busy || !url.trim()}>
                <Globe size={16} />
                {t('import.fetch')}
              </button>
            </div>
          )}

          {activeTab === "paste" && (
            <div className="rounded-xl border p-4 border-border bg-card">
              <div className="mb-3">
                <label htmlFor="import-paste" className="block text-xs mb-1">{t('import.pasteData')}</label>
                <textarea
                  id="import-paste"
                  value={pasteText}
                  onChange={(e) => setPasteText(e.target.value)}
                  placeholder={t('import.pastePlaceholder')}
                  className={`w-full rounded-lg ${bgInput} px-2 py-1.5 text-sm h-40 font-mono`}
                />
              </div>
              <button className={actionStyle} onClick={loadPaste} disabled={busy || !pasteText.trim()}>
                <Clipboard size={16} />
                {t('import.process')}
              </button>
            </div>
          )}

          {busy && <p role="status" className="text-sm opacity-70">{t('common.loading')}</p>}

          {error && (
            <div role="alert" className="p-3 rounded-lg flex items-center gap-2" style={{
              backgroundColor: theme === "dark" ? "rgba(220, 38, 38, 0.1)" : "#fee2e2",
              color: theme === "dark" ? "#f87171" : "#b91c1c"
            }}>
              <AlertTriangle size={18} className="flex-shrink-0" />
              {error}
            </div>
          )}

          {batch && (
            <div className="rounded-xl border p-4 border-border bg-card">
              <h4 className="mb-1 font-medium flex items-center gap-2">
                <FileText size={18} />
                {t('import.preview', { count: records.length })}
              </h4>
              <p className="mb-3 text-xs opacity-80">
                {counts.map(([label, count]) => `${label}: ${count.toLocaleString()}`).join(' · ')}
              </p>
              {batch.skipped > 0 && (
                <p className="mb-3 text-xs text-amber-600 dark:text-amber-400">
                  {t('import.skipped', { skipped: batch.skipped, defaultValue: 'Rows left out because they have no name or are not valid: {{skipped}}' })}
                </p>
              )}

              <div className={`max-h-40 overflow-y-auto rounded-lg ${bgInput} p-2 mb-3`}>
                {records.slice(0, PREVIEW_ROWS).map((item) => (
                  <div key={item.id} className="text-xs font-mono mb-1 overflow-hidden text-ellipsis">
                    {JSON.stringify(item).slice(0, PREVIEW_CHARS)}
                  </div>
                ))}
                {records.length > PREVIEW_ROWS && (
                  <div className="text-xs text-gray-500 dark:text-gray-400">
                    {t('import.more', { more: records.length - PREVIEW_ROWS, defaultValue: '...and {{more}} more' })}
                  </div>
                )}
              </div>

              <div className="flex justify-end">
                <button
                  className={`rounded-xl ${bgInput} px-4 py-2 flex items-center gap-1 hover:bg-zinc-800`}
                  onClick={handleConfirmImport}
                >
                  <Download size={16} />
                  {t('import.importButton')} ({records.length.toLocaleString()})
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="border-t pt-4 mt-4 flex justify-between border-border">
          <div className="text-sm">
            <span className="opacity-70">{t('import.supportedFormats')}</span>
          </div>
          <button className={`rounded-xl ${bgInput} px-4 py-2 text-sm`} onClick={onClose}>
            {t('common.cancel')}
          </button>
        </div>
      </div>
    </div>
  );
}
