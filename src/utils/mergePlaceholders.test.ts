/**
 * A sync must not overwrite a checked fact with a placeholder: Ollama's "0"
 * context window and "Open Weights" licence, Hugging Face's "license:other".
 */
import { describe, expect, it } from 'vitest';
import type { LicenseInfo, Model } from '../types';
import { isPlaceholderLicense, isPlaceholderText, mergeRecords } from './mergeLogic';

const licence = (name: string, type: LicenseInfo['type'] = 'Custom'): LicenseInfo =>
    ({ name, type, commercial_use: false, attribution_required: false, share_alike: false, copyleft: false });
const APACHE = { ...licence('Apache-2.0', 'OSI'), commercial_use: true };

const model = (over: Partial<Model>): Model => ({
    id: 'ollama-qwen4', name: 'qwen4', provider: 'Ollama Library', domain: 'LLM', source: 'Ollama Library',
    url: null, repo: null, license: APACHE, tags: [], links: [], ...over,
} as Model);

describe('merge placeholders', () => {
    it('keeps an agent-checked context window and parameters when Ollama sends "0" and ""', () => {
        const checked = model({ source: 'Ollama Library, mcp-agent', context_window: '1M', parameters: '35B' });
        const sync = model({ context_window: '0', parameters: '', license: licence('Open Weights', 'OSI') });
        const merged = mergeRecords(checked, sync);
        expect(merged.context_window).toBe('1M');
        expect(merged.parameters).toBe('35B');
        expect(merged.license.name).toBe('Apache-2.0');
    });

    it('still lets a real value from a source replace a placeholder', () => {
        const stored = model({ context_window: '0', license: licence('Open Weights', 'OSI') });
        const merged = mergeRecords(stored, model({ context_window: '128K', license: APACHE }));
        expect(merged.context_window).toBe('128K');
        expect(merged.license.name).toBe('Apache-2.0');
    });

    it('does not let Hugging Face "license:other" replace a checked licence', () => {
        const merged = mergeRecords(model({ license: APACHE }), model({ license: licence('license:other') }));
        expect(merged.license.name).toBe('Apache-2.0');
    });

    it('recognises the placeholders, and only those', () => {
        expect(['0', 'Unknown', 'n/a', ' - '].every(isPlaceholderText)).toBe(true);
        expect(['128K', '0.5B', '35B'].some(isPlaceholderText)).toBe(false);
        expect(isPlaceholderLicense(licence('Open Weights'))).toBe(true);
        expect(isPlaceholderLicense(licence('license:other'))).toBe(true);
        expect(isPlaceholderLicense(APACHE)).toBe(false);
    });
});
