/** Turns what a source threw into the entry that the sync message shows. */
import { SourceHttpError } from '../api/utils/source-http';
import type { SourceError } from './SyncTypes';

/** `id` is the source's switch in settings.dataSources. */
export function toSourceError({ id, name }: { id: string; name: string }, error: unknown): SourceError {
    const message = error instanceof Error ? error.message : String(error);
    const blocked = error instanceof SourceHttpError && error.status === 451;
    return { source: name, message, ...(blocked && { blockedSourceId: id }) };
}

/** Leaves out blocked sources that the user has turned off since the sync. */
export function withoutTurnedOff(errors: SourceError[], dataSources: Record<string, boolean | undefined> = {}): SourceError[] {
    return errors.filter(({ blockedSourceId }) => !blockedSourceId || dataSources[blockedSourceId] !== false);
}
