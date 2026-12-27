/**
 * Value for an `<input type="date">` from a stored date.
 *
 * Sources and imports leave text such as "Unknown" or "Q3 2024" in date fields.
 * That gives an empty box, never an error. A date without a time is a calendar
 * day and stays that day in every time zone, the same as in `fmtDate`.
 */
export function toDateInput(value?: string | null): string {
    const text = value?.trim();
    if (!text) return '';
    const date = new Date(text);
    if (Number.isNaN(date.getTime())) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text;
    const pad = (part: number, length = 2) => String(part).padStart(length, '0');
    return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}
