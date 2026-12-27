/**
 * Reads import data from any of the four entry points (file, drop, paste, URL)
 * into plain JavaScript values. Every entry point uses `parseImportBytes` or
 * `parseImportText`, so the same file gives the same result each time.
 *
 * The content decides the format first (a workbook is recognised by its first
 * bytes, whatever the file is called), then the extension, then a guess.
 * Failures throw `ImportError`, whose `code` the dialog turns into a sentence.
 */
import { FORMULA_START, parseCSV, parseTSV, safeJsonFromText } from './format';
import { recordName } from './importNormalization';

export type ImportErrorCode = 'empty' | 'tooLarge' | 'badJson' | 'webPage' | 'binary' | 'unrecognised' | 'noNames' | 'tooMany';

export class ImportError extends Error {
    constructor(readonly code: ImportErrorCode, readonly detail = '') {
        super(detail || code);
        this.name = 'ImportError';
    }
}

/** Large enough for a full database export; workbooks unpack to many times their size. */
export const MAX_IMPORT_MB = 200;
const MAX_WORKBOOK_MB = 25;
const MB = 1024 * 1024;

export function assertImportSize(size: number): void {
    if (size > MAX_IMPORT_MB * MB) throw new ImportError('tooLarge', `${MAX_IMPORT_MB} MB`);
}

/** xlsx is large, so it is only loaded when a spreadsheet is actually imported. */
async function readWorkbookRows(bytes: Uint8Array): Promise<Record<string, unknown>[]> {
    if (bytes.length > MAX_WORKBOOK_MB * MB) throw new ImportError('tooLarge', `${MAX_WORKBOOK_MB} MB`);
    const XLSX = await import('xlsx');
    const workbook = XLSX.read(bytes, { type: 'array' });
    return workbook.SheetNames.flatMap(sheetName => {
        const sheet = workbook.Sheets[sheetName];
        if (!sheet) return [];
        return XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' })
            .map(row => ({ ...row, __sheetName: sheetName }));
    });
}

const startsWith = (bytes: Uint8Array, signature: number[]) => signature.every((byte, i) => bytes[i] === byte);
/** .xlsx and .ods are zip files; .xls is an OLE file. */
const isWorkbook = (bytes: Uint8Array) => startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) || startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0]);

/** UTF-8 unless a byte order mark says UTF-16; older Windows files fall back to windows-1252. */
export function decodeImportText(bytes: Uint8Array): string {
    if (startsWith(bytes, [0xff, 0xfe])) return new TextDecoder('utf-16le').decode(bytes);
    if (startsWith(bytes, [0xfe, 0xff])) return new TextDecoder('utf-16be').decode(bytes);
    if (bytes.subarray(0, 1024).includes(0)) throw new ImportError('binary');
    try {
        return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
        return new TextDecoder('windows-1252').decode(bytes);
    }
}

/** Lower-case extension of a file name or URL path, without query text. */
function extensionOf(name: string): string {
    return /\.([a-z0-9]+)$/i.exec(name.split(/[?#]/)[0])?.[1].toLowerCase() ?? '';
}

/** Undo the quote mark that `toCSV` puts before text a spreadsheet would run as a formula. */
function unescapeRows(rows: Record<string, string>[]): Record<string, string>[] {
    return rows.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) =>
        [key, value.startsWith("'") && FORMULA_START.test(value.slice(1)) ? value.slice(1) : value])));
}

function parseJson(text: string): unknown {
    try {
        return JSON.parse(text);
    } catch (error) {
        throw new ImportError('badJson', error instanceof Error ? error.message : '');
    }
}

/** Drops blank lines around the text. A tab that starts the first line stays: it is a column with a blank heading. */
const trimLines = (text: string) => text.replace(/^\s*\n/, '').trimEnd();

export function parseImportText(input: string, name = ''): unknown {
    // Chat answers wrap data in a code fence.
    const text = trimLines(trimLines(input.replace(/^\uFEFF/, '')).replace(/^\s*```\w*[^\S\n]*\n([\s\S]*?)\n?```$/, '$1'));
    if (!text) throw new ImportError('empty');
    if (/^\s*<(!doctype|html|head|body)\b/i.test(text)) throw new ImportError('webPage');

    const extension = extensionOf(name);
    if (extension === 'json' || (!['csv', 'tsv'].includes(extension) && /^\s*[[{]/.test(text))) return parseJson(text);
    // Cells copied from a spreadsheet arrive separated by tabs.
    const tabs = extension === 'tsv' || (extension !== 'csv' && text.split('\n', 1)[0].includes('\t'));
    const rows = unescapeRows(tabs ? parseTSV(text) : parseCSV(text));
    // Pasted text that is not a table may still hold JSON after a sentence or two.
    const embedded = extension || rows.some(recordName) ? null : safeJsonFromText(text);
    return embedded ?? rows;
}

export async function parseImportBytes(data: ArrayBuffer | Uint8Array, name = ''): Promise<unknown> {
    const bytes = ArrayBuffer.isView(data) ? data : new Uint8Array(data);
    if (bytes.length === 0) throw new ImportError('empty');
    assertImportSize(bytes.length);
    if (isWorkbook(bytes)) return readWorkbookRows(bytes);
    return parseImportText(decodeImportText(bytes), name);
}
