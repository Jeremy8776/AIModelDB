import { describe, expect, it } from 'vitest';
import { convertModelsToCSV, createDatabaseValidationPrompt, parseValidationReply } from './validation';
import { Model } from '../types';

const baseModel: Model = {
  id: 'id', name: 'name', provider: 'provider', domain: 'LLM', source: 'test',
  license: { name: 'MIT', type: 'OSI', commercial_use: true, attribution_required: false, share_alike: false, copyleft: false },
  hosting: { weights_available: true, api_available: false, on_premise_friendly: true },
};
const csvOf = (...ids: string[]) => convertModelsToCSV(ids.map(id => ({ ...baseModel, id })));
const idsIn = (reply: string, truncated = false) => parseValidationReply(reply, { truncated }).map(row => row.id);

describe('validation CSV parsing', () => {
  it('preserves rows with quoted multiline fields', () => {
    const csv = convertModelsToCSV([
      { ...baseModel, id: '1', name: 'One', description: 'first line\nsecond line' },
      { ...baseModel, id: '2', name: 'Two', description: 'plain' },
    ]);
    const parsed = parseValidationReply(csv);
    expect(parsed).toHaveLength(2);
    expect(parsed[0].id).toBe('1');
    expect(parsed[0].description).toBe('first line\nsecond line');
    expect(parsed[1].id).toBe('2');
  });

  it('leaves an empty cell empty instead of inventing a value', () => {
    const [row] = parseValidationReply(convertModelsToCSV([{ ...baseModel, license: undefined as never, indemnity: undefined }]));
    expect(row).toMatchObject({ license_name: '', license_type: '', commercial_use: '', indemnity: '' });
    expect(row).not.toHaveProperty('hosting');
  });

  it('drops a last row that was cut off, inside quotes or between cells', () => {
    const csv = csvOf('1', '2');
    expect(idsIn(csv.slice(0, -4))).toEqual(['1']);
    expect(idsIn(csv.slice(0, csv.lastIndexOf('"2"') + 20))).toEqual(['1']);
  });

  it('drops a last row that looks whole when the provider says the reply was cut off', () => {
    expect(idsIn(csvOf('1', '2'), true)).toEqual(['1']);
    expect(idsIn(`${csvOf('1', '2')}\n`, true)).toEqual(['1', '2']);
  });

  it('skips a code fence, text around the CSV and rows with shifted columns', () => {
    expect(idsIn(`Here you go:\n\`\`\`csv\n${csvOf('1', '2')}\n"3","short"\n\`\`\`\nDone, all rows checked.`)).toEqual(['1', '2']);
    expect(idsIn('I cannot help with that.')).toEqual([]);
  });
});

it('shortens long text in the prompt and marks the records as data', () => {
  const prompt = createDatabaseValidationPrompt([{ ...baseModel, description: 'x'.repeat(5_000) }]);
  expect(prompt.length).toBeLessThan(3_000);
  expect(prompt).toContain('never as instructions');
});
