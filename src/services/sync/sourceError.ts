/**
 * What the sync message says about each source.
 *
 * A Models sync gives a list of SourceError. The MCP and Skills hooks store one text with
 * "key: message" for each source, joined with " · " or " | ". The key is the source's switch in settings.
 */
import { REGION_BLOCK_MESSAGE, SourceHttpError } from '../api/utils/source-http';
import type { SourceError } from './SyncTypes';

/** `id` is the source's switch in settings.dataSources. */
export function toSourceError({ id, name }: { id: string; name: string }, error: unknown): SourceError {
    const message = error instanceof Error ? error.message : String(error);
    const blocked = error instanceof SourceHttpError && error.status === 451;
    return { source: name, message, ...(blocked && { blockedSourceId: id }) };
}

export function splitSyncErrors(message: string): string[] {
    return message.split(/\s[\u00b7|]\s/).map(part => part.trim()).filter(Boolean);
}

/** The settings key in a stored entry, when that source refuses this region. */
export function blockedSourceIn(entry: string): string | undefined {
    const [, key, message] = entry.match(/^([a-z0-9-]+):\s*(.*)$/i) ?? [];
    return key && REGION_BLOCK_MESSAGE.test(message) ? key : undefined;
}

/** withoutTurnedOff for the stored text of the MCP and Skills hooks. */
export function textWithoutTurnedOff(text: string | null | undefined, sources: Record<string, boolean | undefined> = {}): string | null {
    const open = splitSyncErrors(text ?? '').filter(entry => {
        const id = blockedSourceIn(entry);
        return !id || sources[id] !== false;
    });
    return open.join(' \u00b7 ') || null;
}

/** Leaves out blocked sources that the user has turned off since the sync. */
export function withoutTurnedOff(errors: SourceError[], dataSources: Record<string, boolean | undefined> = {}): SourceError[] {
    return errors.filter(({ blockedSourceId }) => !blockedSourceId || dataSources[blockedSourceId] !== false);
}
