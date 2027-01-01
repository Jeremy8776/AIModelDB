/**
 * "Validate Model Data": choose records with blank fields, see what it may cost, and let the
 * configured AI provider fill the blanks. What the AI may change is decided in
 * services/validationApply, not here.
 */
import { useDialog } from '../hooks/useDialog';
import { useState, useMemo, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { X, CheckCircle, AlertTriangle } from 'lucide-react';
import { Model } from '../types';
import { useSettings } from '../context/SettingsContext';
import { ValidationSummary } from '../types/validation';
import { PROVIDER_ERROR_TEXT, callProvider, selectProvider } from '../services/api/providers';
import { resolveModel } from '../services/api/providers/request-builder';
import { DEFAULT_BATCH_SIZE, estimateCostUsd, estimateTokens, planBatches } from '../services/validationPlan';
import { TargetFilter, providerOf, selectTargets } from '../services/validationTargets';
import { DEFAULT_LIMIT, ValidationFilters } from './simple-validation/ValidationFilters';
import { BatchSettings, ExecutionPanel } from './simple-validation/ExecutionPanel';

interface SimpleValidationModalProps {
  isOpen: boolean;
  onClose: () => void;
  onValidateAll: (opts?: { batchSize?: number; pauseMs?: number; maxBatches?: number; modelsOverride?: Model[] }) => Promise<{ success: boolean; error?: string; summary?: ValidationSummary }>;
  models: Model[];
  hasApiProvider: boolean;
  /** Stops the run in progress. */
  onCancel?: () => void;
  isBusy?: boolean;
  /** Opens the settings for AI providers. */
  onOpenApiConfig?: () => void;
  /** Re-pull every enabled source in full and fill blanks. Needs no AI provider. */
  onFullSync?: () => void;
}

const NO_MODELS: Model[] = [];
/** The user can ask for more. All incomplete records are nearly the whole database, sent to a paid service. */
const SMALL_BATCH: TargetFilter = { provider: 'all', missing: [], order: 'popular', limit: DEFAULT_LIMIT };
const AUTO_PAUSE_MS = 2000;
const CLOSE_AFTER_SUCCESS_MS = 5000;
/** A rough guess for one request, for the time estimate only. */
const SECONDS_PER_BATCH = 20;

export function SimpleValidationModal({
  isOpen,
  onClose,
  onValidateAll,
  models: allModels,
  hasApiProvider,
  onCancel,
  isBusy,
  onOpenApiConfig,
  onFullSync
}: SimpleValidationModalProps) {
  const { t } = useTranslation();
  const dialogProps = useDialog(undefined, onClose);
  const { settings } = useSettings();
  // This modal stays mounted while closed, and every sync changes `models`. Without this the
  // filters below (and a CSV of the whole database) were recomputed for every update, which
  // was the biggest single cost of a sync (about 10 s of main-thread time).
  const models = isOpen ? allModels : NO_MODELS;
  const [isValidating, setIsValidating] = useState(false);
  const [result, setResult] = useState<{ success: boolean; message: string } | null>(null);
  const [filter, setFilter] = useState<TargetFilter>(SMALL_BATCH);
  const [batching, setBatching] = useState<BatchSettings>({ manual: false, batchSize: DEFAULT_BATCH_SIZE, pauseMs: AUTO_PAUSE_MS });
  const [livePrice, setLivePrice] = useState<{ input: number; output: number } | null>(null);

  const textPrimary = 'text-text';
  const textSecondary = 'text-text-secondary';
  const bgModal = 'bg-bg border-border text-text';
  const bgInput = 'border border-border bg-input text-text';

  // Reset state when modal opens
  useEffect(() => {
    if (isOpen) {
      setResult(null);
      setFilter(SMALL_BATCH);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || !result?.success) return;
    const timer = window.setTimeout(onClose, CLOSE_AFTER_SUCCESS_MS);
    return () => window.clearTimeout(timer);
  }, [isOpen, result, onClose]);

  const providers = useMemo(() => Array.from(new Set(models.map(providerOf))).sort(), [models]);
  const { targets, matches } = useMemo(() => selectTargets(models, filter), [models, filter]);

  // The same choice the run itself makes.
  const provider = useMemo(
    () => selectProvider(settings.apiConfig, settings.preferredModelProvider),
    [settings.apiConfig, settings.preferredModelProvider]
  );
  const canValidate = provider !== null && provider !== undefined && hasApiProvider;
  const providerName = provider ? provider.cfg.name || provider.key : '';
  const { model: modelName, replaced } = provider ? resolveModel(provider.key, provider.cfg) : { model: '', replaced: undefined };

  // OpenRouter publishes a price for every model it offers.
  useEffect(() => {
    setLivePrice(null);
    if (!isOpen || provider?.key !== 'openrouter') return;
    const request = new AbortController();
    callProvider(provider.key, provider.cfg, { signal: request.signal })
      .then(offered => setLivePrice(offered.find(m => m.id === modelName)?.price ?? null))
      .catch(error => { if (!request.signal.aborted) console.warn('Could not read the OpenRouter price list:', error); });
    return () => request.abort();
  }, [isOpen, provider, modelName]);

  const batchSize = batching.manual ? batching.batchSize : DEFAULT_BATCH_SIZE;
  const pauseMs = batching.manual ? batching.pauseMs : AUTO_PAUSE_MS;
  const plan = useMemo(() => {
    const batches = provider ? planBatches(targets, provider, batchSize) : [];
    return { batches: batches.length, tokens: estimateTokens(batches) };
  }, [targets, provider, batchSize]);
  const etaSeconds = plan.batches * SECONDS_PER_BATCH + Math.max(0, plan.batches - 1) * pauseMs / 1000;

  const describe = (summary: ValidationSummary) => [
    t('simpleValidation.resultFilled', { defaultValue: 'Filled blank fields in {{updated}} of {{total}} records.', updated: summary.modelsUpdated, total: summary.totalModels }),
    summary.cancelled && t('simpleValidation.resultCancelled', { defaultValue: 'Stopped early. The changes made so far are kept.' }),
    summary.errors > 0 && t('simpleValidation.resultErrors', { defaultValue: '{{failed}} records got no usable answer. {{reason}}', failed: summary.errors, reason: summary.errorMessage ?? '' }),
  ].filter(Boolean).join(' ');

  const handleValidate = async () => {
    setIsValidating(true);
    setResult(null);
    try {
      const { success, error, summary } = await onValidateAll({ batchSize, pauseMs, modelsOverride: targets });
      setResult(success && summary
        ? { success: summary.errors === 0 && !summary.cancelled, message: describe(summary) }
        : { success: false, message: error || t('simpleValidation.failedMessage') });
    } catch (error) {
      setResult({ success: false, message: String(error) });
    } finally {
      setIsValidating(false);
    }
  };

  const notice = !provider ? null
    : replaced ? t('simpleValidation.modelReplaced', {
      defaultValue: 'The saved model "{{old}}" is no longer offered, so "{{model}}" will be used. You can choose another one in Settings, API configuration.',
      old: replaced, model: modelName
    })
      : !modelName ? t('providerErrors.no-model', { defaultValue: PROVIDER_ERROR_TEXT['no-model'], provider: providerName })
        : null;

  if (!isOpen) return null;

  return (
    <div {...dialogProps} className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 animate-in fade-in duration-200">
      <div className={`w-full max-w-3xl rounded-2xl border ${bgModal} shadow-2xl flex flex-col max-h-[90vh]`}>

        {/* Header */}
        <div className="flex items-center justify-between p-6 border-b border-border bg-card/30">
          <div className="flex items-center gap-3">
            <div className="size-10 rounded-full bg-violet-500/10 flex items-center justify-center border border-violet-500/20">
              <CheckCircle className="size-6 text-violet-500" />
            </div>
            <div>
              <h2 className={`text-xl font-bold ${textPrimary}`}>{t('simpleValidation.title')}</h2>
              {canValidate && <div className={`text-sm ${textSecondary} mt-0.5`}>{t('simpleValidation.description', { provider: providerName, model: modelName || '-' })}</div>}
            </div>
          </div>
          <button aria-label={t('common.close')} onClick={onClose} className={`rounded-xl ${bgInput} p-2.5 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors`}>
            <X className="size-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-6">
          {notice && (
            <div className="mb-4 rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 flex gap-2 text-sm">
              <AlertTriangle className="size-4 shrink-0 text-amber-500" />
              <span>{notice}</span>
            </div>
          )}
          {!canValidate ? (
            <div className="space-y-3 text-sm">
              <p className="font-medium">{t('simpleValidation.needsProvider', { defaultValue: 'Validation needs an AI provider.' })}</p>
              <p className={textSecondary}>{t('simpleValidation.needsProviderDesc', { defaultValue: 'Add the key of a provider, or switch on Ollama to use a model on this computer. A full sync needs no provider: it reads all sources again and fills the blanks they can fill.' })}</p>
              {onOpenApiConfig && (
                <button type="button" onClick={onOpenApiConfig} className="rounded-xl bg-accent px-4 py-2 font-medium text-white hover:bg-accent-dark">
                  {t('simpleValidation.openApiConfig', { defaultValue: 'Set up a provider' })}
                </button>
              )}
            </div>
          ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 h-full">

            <ValidationFilters filter={filter} onChange={setFilter} providers={providers} matches={matches} />
            <ExecutionPanel
              settings={batching}
              onSettingsChange={setBatching}
              costUsd={provider ? estimateCostUsd(plan.tokens, provider, livePrice) : null}
              livePrice={livePrice !== null}
              currency={settings.currency || 'USD'}
              providerName={providerName}
              targetCount={targets.length}
              totalTokens={plan.tokens.input + plan.tokens.output}
              etaSeconds={etaSeconds}
            />
          </div>
          )}

          {result && (
            <div role="status" className={`mt-4 rounded-lg border p-3 ${result.success ? 'bg-green-50/50 border-green-200' : 'bg-red-50/50 border-red-200'} animate-in slide-in-from-bottom-2`}>
              <div className="flex gap-2">
                {result.success ? <CheckCircle className="size-4 text-green-600" /> : <AlertTriangle className="size-4 text-red-600" />}
                <div className="text-sm font-medium">{result.message}</div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-5 border-t border-border bg-card/30 flex justify-end gap-3">
          {onFullSync && (
            <button
              onClick={() => { onFullSync(); onClose(); }}
              disabled={isValidating || isBusy}
              title={t('simpleValidation.fullSyncHint', { defaultValue: 'Re-pull every enabled source in full, ignoring incremental sync. Merges the same model across sources and fills blank fields. No AI provider needed.' })}
              className="me-auto px-4 py-2 rounded-xl border text-sm font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {t('simpleValidation.fullSync', { defaultValue: 'Full sync and fill gaps' })}
            </button>
          )}
          <button onClick={isValidating && onCancel ? onCancel : onClose} className={`px-4 py-2 rounded-xl border text-sm font-medium hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-colors`}>{t('simpleValidation.cancel')}</button>
          {canValidate && <button onClick={handleValidate} disabled={isValidating || isBusy || !modelName || targets.length === 0} className="px-6 py-2 rounded-xl bg-violet-600 text-white text-sm font-medium hover:bg-violet-700 shadow-md shadow-violet-500/20 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex items-center gap-2">
            {isValidating && <div className="size-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />}
            {isValidating ? t('simpleValidation.running') : t('simpleValidation.validateModels', { count: targets.length })}
          </button>}
        </div>
      </div>
    </div>
  );
}
