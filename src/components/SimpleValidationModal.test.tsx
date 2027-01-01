import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ApiDir, Model } from '../types';

const settings = vi.hoisted(() => ({ apiConfig: {} as ApiDir, currency: 'USD' }));
vi.mock('../context/SettingsContext', () => ({ useSettings: () => ({ settings }) }));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, o: Record<string, unknown> = {}) =>
    String(o.defaultValue ?? key).replace(/\{\{(\w+)\}\}/g, (_, name) => String(o[name])) }),
}));
import { SimpleValidationModal } from './SimpleValidationModal';

const model = (id: string): Model => ({
  id, name: id, domain: 'LLM', source: 't', provider: 'Acme',
  license: { name: 'MIT', type: 'OSI', commercial_use: true, attribution_required: true, share_alike: false, copyleft: false },
  hosting: { weights_available: true, api_available: false, on_premise_friendly: true },
});
const summary = (over: object) => ({
  totalModels: 2, modelsUpdated: 1, errors: 0, updates: [], webSearchUsed: false,
  fieldsUpdated: { description: 0, parameters: 1, context_window: 0, license: 0, release_date: 0, tags: 0, pricing: 0, other: 0 }, ...over,
});
const open = (apiConfig: ApiDir, onValidateAll = vi.fn()) => {
  settings.apiConfig = apiConfig;
  render(<SimpleValidationModal isOpen onClose={vi.fn()} onValidateAll={onValidateAll} models={[model('a'), model('b')]} hasApiProvider />);
  return { onValidateAll, start: screen.getByText('simpleValidation.validateModels').closest('button')! };
};

describe('SimpleValidationModal', () => {
  it('validates with Ollama only, at no cost, and reports what failed', async () => {
    const { onValidateAll, start } = open(
      { ollama: { enabled: true, model: 'qwen3' } },
      vi.fn().mockResolvedValue({ success: true, summary: summary({ errors: 1, errorMessage: 'Cut off.' }) })
    );
    expect(screen.getByText('simpleValidation.free')).toBeInTheDocument();
    await act(async () => { fireEvent.click(start); });
    expect(onValidateAll.mock.calls[0][0].modelsOverride).toHaveLength(2);
    expect(screen.getByRole('status')).toHaveTextContent('Filled blank fields in 1 of 2 records. 1 records got no usable answer. Cut off.');
  });

  it('explains what is missing without a provider, and offers the way to add one', () => {
    settings.apiConfig = {};
    const onOpenApiConfig = vi.fn();
    render(<SimpleValidationModal isOpen onClose={vi.fn()} onValidateAll={vi.fn()} models={[model('a')]} hasApiProvider={false} onOpenApiConfig={onOpenApiConfig} onFullSync={vi.fn()} />);
    expect(screen.getByText('Validation needs an AI provider.')).toBeInTheDocument();
    expect(screen.queryByText('simpleValidation.validateModels')).toBeNull();
    expect(screen.getByRole('button', { name: 'Full sync and fill gaps' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Set up a provider' }));
    expect(onOpenApiConfig).toHaveBeenCalledTimes(1);
  });

  it('starts with a small batch of the most downloaded records', async () => {
    settings.apiConfig = { ollama: { enabled: true, model: 'qwen3' } };
    const onValidateAll = vi.fn().mockResolvedValue({ success: true, summary: summary({}) });
    const many = Array.from({ length: 40 }, (_, i) => ({ ...model(`m${i}`), downloads: i }));
    render(<SimpleValidationModal isOpen onClose={vi.fn()} onValidateAll={onValidateAll} models={many} hasApiProvider />);
    await act(async () => { fireEvent.click(screen.getByText('simpleValidation.validateModels')); });
    const sent: Model[] = onValidateAll.mock.calls[0][0].modelsOverride;
    expect(sent).toHaveLength(25);
    expect(sent[0].id).toBe('m39');
  });

  it('says when a retired saved model is replaced', () => {
    open({ anthropic: { enabled: true, apiKey: 'k', model: 'claude-3-5-sonnet' } });
    expect(screen.getByText(/"claude-3-5-sonnet" is no longer offered, so "claude-haiku-5-5" will be used/)).toBeInTheDocument();
  });

  it('asks for a model when none is chosen', () => {
    const { start } = open({ ollama: { enabled: true } });
    expect(start).toBeDisabled();
    expect(screen.getByText(/No model is chosen for ollama/)).toBeInTheDocument();
  });
});
