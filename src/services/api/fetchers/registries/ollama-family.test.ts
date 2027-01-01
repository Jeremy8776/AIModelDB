import { describe, expect, it } from 'vitest';
import { commercialUseOf } from '../../utils/license-utils';
import { ollamaLicense, ollamaMaker } from './ollama-family';

describe('ollamaMaker', () => {
    it.each([
        ['llama3.1', 'Meta'], ['llama3.2-vision', 'Meta'], ['llama3-gradient', 'Gradient'], ['llama3-chatqa', 'NVIDIA'],
        ['mistral', 'Mistral AI'], ['mistral-small3.1', 'Mistral AI'], ['mistral-openorca', 'Unknown'], ['mistrallite', 'Amazon'],
        ['phi4-mini-reasoning', 'Microsoft'], ['phind-codellama', 'Phind'], ['qwen2.5-coder', 'Qwen'], ['medgemma1.5', 'Google'],
        ['reflection', 'Unknown'], ['something-new', 'Unknown'],
    ])('%s is from %s', (name, maker) => {
        expect(ollamaMaker(name)).toBe(maker);
    });
});

describe('ollamaLicense', () => {
    const name = (...files: string[]) => ollamaLicense(files).name;

    it('names the licences as the licence table does', () => {
        expect(name('Apache License\n Version 2.0, January 2004')).toBe('Apache-2.0');
        expect(name('Microsoft.\nCopyright (c) Microsoft Corporation.\n\nMIT License')).toBe('MIT');
        expect(name('META LLAMA 3 COMMUNITY LICENSE AGREEMENT')).toBe('Llama 3 Community License');
        expect(name('LLAMA 2 COMMUNITY LICENSE AGREEMENT')).toBe('LLaMA 2 Custom License');
        expect(name('# Mistral 5 Ecosystem Open-Weight License This license is a modified version of the MIT license')).toContain('Mistral 5');
    });

    it('skips a use policy and reads the licence after it', () => {
        expect(name('**Llama 3.2** **Acceptable Use Policy** Meta is committed', 'LLAMA 3.2 COMMUNITY LICENSE AGREEMENT')).toBe('Llama 3.2 Community License');
    });

    it('keeps an unfamiliar licence by name without a commercial claim, and sees a non-commercial one', () => {
        const databricks = ollamaLicense(['Databricks Open Model License By using, reproducing']);
        expect(databricks.name).toBe('Databricks Open Model License');
        expect(commercialUseOf(databricks)).toBeNull();
        expect(commercialUseOf(ollamaLicense(['EXAONE AI Model License Agreement 1.1 - NC This License']))).toBe(false);
        expect(commercialUseOf(ollamaLicense(['STABILITY AI NON-COMMERCIAL RESEARCH COMMUNITY LICENSE AGREEMENT Dated']))).toBe(false);
    });

    it('says unknown when no file opens with a licence name', () => {
        for (const text of ['../../../Qwen/CodeQwen1.5-7B-Chat/LICENSE', 'Notice: Clef 2 is provided by Cloudflare and licensed under the Apache License', 'Version Release Date: July 16, 2024']) {
            expect(name(text)).toBe('Unknown');
        }
        expect(name()).toBe('Unknown');
    });
});
