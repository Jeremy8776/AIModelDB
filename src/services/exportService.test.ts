import { describe, expect, it, vi } from 'vitest';
import { exportModels } from './exportService';
import { commercialUseOf } from './api/utils/license-utils';
import { collectImport } from '../utils/importCollect';
import { parseImportText } from '../utils/importParse';

const model: any = { name: 'Pipe | Name', provider: 'Line\nProvider', domain: 'LLM', source: 'test', license: { name: 'MIT "Quoted"', type: 'OSI', commercial_use: true, attribution_required: false, copyleft: false }, tags: ['a|b'] };

async function capture(format: any, models: any[] = [model]) {
  let content = '';
  vi.stubGlobal('Blob', class { constructor(parts: string[]) { content = parts.join(''); } } as any);
  vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:test'), revokeObjectURL: vi.fn() });
  vi.spyOn(document, 'createElement').mockReturnValue({ click: vi.fn(), href: '', download: '' } as any);
  exportModels({ format, models, filename: 'x' });
  return content;
}

describe('exportModels escaping', () => {
  it('escapes markdown table cells', async () => {
    const text = await capture('md');
    expect(text).toContain('Pipe \\| Name');
    expect(text).not.toContain('Line\nProvider');
  });

  it('escapes yaml strings', async () => {
    expect(await capture('yaml')).toContain('MIT \\"Quoted\\"');
  });
});

describe('exportModels licence', () => {
  it('leaves commercial use empty when the licence is not known, and import does not turn that into a yes or a no', async () => {
    const unknown = { ...model, license: { name: 'Unknown', type: 'Custom', commercial_use: false, attribution_required: false, copyleft: false } };
    expect(await capture('yaml', [unknown])).toContain('commercial_use: null');
    expect(await capture('xml', [unknown])).toContain('<commercial_use></commercial_use>');
    const [restored] = collectImport(parseImportText(await capture('csv', [unknown]), 'x.csv')).models;
    expect(commercialUseOf(restored.license)).toBeNull();
    expect(await capture('yaml')).toContain('commercial_use: true');
  });
});

describe('exportModels prices', () => {
  const free = { ...model, name: '=Free', domain: 'LoRA', downloads: 5, tags: ['a', 'b'], pricing: [{ model: 'llama3:8b', unit: '1M tokens', input: 0, output: 0.5, currency: 'USD' }, { model: 'Plan', unit: 'month', flat: 0, currency: 'EUR' }] };

  it('writes a free price as 0 in every format that has prices', async () => {
    for (const format of ['csv', 'tsv', 'yaml']) {
      const text = await capture(format, [free]);
      expect(text).toContain('llama3:8b:1M tokens:0/0.5: USD');
      expect(text).toContain('Plan:month:/:0 EUR');
    }
    const xml = await capture('xml', [free]);
    expect(xml).toContain('input="0" output="0.5" flat=""');
    expect(xml).toContain('input="" output="" flat="0"');
  });

  it('leaves unknown downloads empty instead of 0', async () => {
    expect(await capture('xml')).toContain('<downloads></downloads>');
    expect(await capture('yaml')).toContain('downloads: null');
  });

  it('keeps formula escaping, and import reads CSV and TSV back', async () => {
    for (const format of ['csv', 'tsv']) {
      const noCommercial = { ...free, license: { ...model.license, name: 'Mine', type: 'Custom', commercial_use: false } };
      const text = await capture(format, [noCommercial]);
      expect(text).toContain("'=Free");
      const [restored] = collectImport(parseImportText(text, `x.${format}`)).models;
      expect(restored).toMatchObject({ name: '=Free', domain: 'LoRA', downloads: 5, tags: ['a', 'b'] });
      expect(restored.license).toMatchObject({ name: 'Mine', type: 'Custom', commercial_use: false });
      expect(restored.pricing).toEqual([
        { model: 'llama3:8b', unit: '1M tokens', input: 0, output: 0.5, flat: null, currency: 'USD' },
        { model: 'Plan', unit: 'month', input: null, output: null, flat: 0, currency: 'EUR' },
      ]);
    }
  });
});
