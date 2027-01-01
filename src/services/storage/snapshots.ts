/**
 * Takes the snapshots that Settings > History shows, and removes old ones.
 *
 * One snapshot holds one list (models, MCP servers or skills), so each can be restored alone.
 *
 * Invariants:
 * - Only automatic snapshots are removed, each list with its own limit. One the user made stays
 *   until the user deletes it.
 * - MCP servers and skills keep fewer, because the three lists together are about 45 MB each time.
 * - When `takeSnapshot` resolves, the backup exists. A failed clean-up does not change that.
 */
import type { MCPServer, Model, Skill } from '../../types';
import { buildMeta, deleteSnapshot, getSnapshots, saveSnapshot, SnapshotKind, SnapshotOrigin } from './historyStorage';

export type { SnapshotKind, SnapshotOrigin };

export interface SnapshotRecords {
    model: Model;
    mcp_server: MCPServer;
    skill: Skill;
}

const AUTOMATIC_LIMIT: Record<SnapshotKind, number> = { model: 5, mcp_server: 2, skill: 2 };

interface SnapshotOptions {
    description: string;
    origin: SnapshotOrigin;
    /** A snapshot that must stay, such as the one being restored. */
    keep?: string;
}

/** Resolves to the id of the snapshot. Rejects when it could not be saved: then there is no backup. */
export async function takeSnapshot<K extends SnapshotKind>(kind: K, records: SnapshotRecords[K][], { description, origin, keep }: SnapshotOptions): Promise<string> {
    const meta = buildMeta(records, description, { kind, origin });
    await saveSnapshot(meta, records);
    try {
        const automatic = (await getSnapshots()).filter(item => (item.kind ?? 'model') === kind && item.origin !== 'manual');
        for (const old of automatic.slice(AUTOMATIC_LIMIT[kind])) {
            if (old.id !== keep) await deleteSnapshot(old.id);
        }
    } catch (error) {
        console.error('Failed to remove old snapshots', error);
    }
    return meta.id;
}
