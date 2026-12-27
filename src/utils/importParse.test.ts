import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import { collectImport } from './importCollect';
import { ImportError, parseImportBytes, parseImportText } from './importParse';
import { resolveImportUrl } from './importSource';

const utf8 = (text: string) => new TextEncoder().encode(text);
const codeOf = async (run: () => unknown) => {
    try {
        await run();
    } catch (error) {
        return (error as ImportError).code;
    }
    return undefined;
};

describe('parseImportBytes', () => {
    it('reads every sheet of a workbook, even with the wrong extension', async () => {
        const book = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet([{ name: 'Good Model', provider: 'P' }]), 'LLM');
        XLSX.utils.book_append_sheet(book, XLSX.utils.json_to_sheet([{ 'Model Name': 'Second' }]), 'Image');
        const bytes = new Uint8Array(XLSX.write(book, { type: 'array', bookType: 'xlsx' }));

        for (const name of ['models.xlsx', 'models.csv', '']) {
            const { models } = collectImport(await parseImportBytes(bytes, name));
            expect(models.map(m => [m.name, m.domain])).toEqual([['Good Model', 'LLM'], ['Second', 'ImageGen']]);
        }
    });

    it('decodes UTF-8, UTF-16 and windows-1252 text', async () => {
        expect(await parseImportBytes(utf8('\uFEFF[{"name":"Modèle 通义"}]'), 'a.json')).toEqual([{ name: 'Modèle 通义' }]);
        const utf16 = new Uint8Array(new Uint16Array([0xfeff, ...[...'name\nModèle'].map(c => c.charCodeAt(0))]).buffer);
        expect(await parseImportBytes(utf16, 'a.csv')).toEqual([{ name: 'Modèle' }]);
        const ansi = Uint8Array.from([...'name\nModèle'].map(c => c.charCodeAt(0)));
        expect(await parseImportBytes(ansi, 'a.csv')).toEqual([{ name: 'Modèle' }]);
    });

    it('refuses empty and binary files with a reason', async () => {
        expect(await codeOf(() => parseImportBytes(new Uint8Array(0), 'a.csv'))).toBe('empty');
        expect(await codeOf(() => parseImportBytes(Uint8Array.from([0x89, 0x50, 0, 0, 1]), 'a.png'))).toBe('binary');
    });
});

describe('parseImportText', () => {
    it('reads pasted CSV, cells copied from a spreadsheet, and JSON', () => {
        expect(parseImportText('name,provider\nA,B')).toEqual([{ name: 'A', provider: 'B' }]);
        expect(parseImportText('name\tprovider\nA, Inc\tB')).toEqual([{ name: 'A, Inc', provider: 'B' }]);
        expect(parseImportText('[{"name":"A"}]')).toEqual([{ name: 'A' }]);
        expect(parseImportText('```json\n[{"name":"A"},{"name":"B"}]\n```')).toHaveLength(2);
        expect(parseImportText('Here are the models:\n[{"name":"A"},{"name":"B"}]')).toHaveLength(2);
    });

    it('keeps the columns in place when the first heading is blank', () => {
        const table = '\tname\tprovider\n0\tLlama 3\tMeta';
        const expected = [{ '': '0', name: 'Llama 3', provider: 'Meta' }];
        expect(parseImportText(table, 'models.tsv')).toEqual(expected);
        expect(parseImportText(`\n  \r\n${table}\n\n`)).toEqual(expected);
        expect(parseImportText('```tsv\n' + table + '\n```')).toEqual(expected);
    });

    it('allows space before JSON, a code fence and a web page', async () => {
        expect(parseImportText('  [{"name":"A"}]')).toEqual([{ name: 'A' }]);
        expect(parseImportText('  ```json\n  [{"name":"A"}]\n```')).toEqual([{ name: 'A' }]);
        expect(await codeOf(() => parseImportText('  <html></html>'))).toBe('webPage');
    });

    it('ignores query text when it reads the extension', () => {
        expect(parseImportText('name\nA', '/data.csv?token=x.json')).toEqual([{ name: 'A' }]);
    });

    it('gives a reason instead of an empty list', async () => {
        expect(await codeOf(() => parseImportText('  '))).toBe('empty');
        expect(await codeOf(() => parseImportText('<!DOCTYPE html><html></html>', 'data.csv'))).toBe('webPage');
        // A cut-off file must not import as the one record that happens to be whole.
        expect(await codeOf(() => parseImportText('[{"name":"A"},{"name":"B"'))).toBe('badJson');
    });

    it('takes back the quote mark that the CSV export adds', () => {
        expect(parseImportText("name,note\n'@cf/meta/llama,it's", 'a.csv')).toEqual([{ name: '@cf/meta/llama', note: "it's" }]);
    });
});

describe('resolveImportUrl', () => {
    it('turns a Google Sheets link into its workbook export', () => {
        expect(resolveImportUrl('https://docs.google.com/spreadsheets/d/abc123/edit#gid=0'))
            .toBe('https://docs.google.com/spreadsheets/d/abc123/export?format=xlsx');
        expect(resolveImportUrl(' https://a.test/x.csv ')).toBe('https://a.test/x.csv');
        expect(() => resolveImportUrl('file:///c:/x.csv')).toThrow();
    });
});
