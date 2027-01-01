// @vitest-environment jsdom
import 'fake-indexeddb/auto';
import { beforeEach, expect, it, vi } from 'vitest';
import { server } from '../mcp/agentFixtures.test-utils';
import { clearSnapshots, getSnapshotRecords, getSnapshots } from './historyStorage';
import { SnapshotOrigin, takeSnapshot } from './snapshots';

beforeEach(async () => {
    await clearSnapshots();
    let now = 1000;
    vi.spyOn(Date, 'now').mockImplementation(() => ++now);
});

const take = (origin: SnapshotOrigin, description: string, keep?: string) => takeSnapshot('mcp_server', [server({ id: description })], { origin, description, keep });
const names = async () => (await getSnapshots()).map(item => item.description);

it('keeps two automatic snapshots of the servers, and every one the user made', async () => {
    await take('manual', 'mine');
    await takeSnapshot('model', [], { origin: 'sync', description: 'models' });
    for (const name of ['a', 'b', 'c']) await take('sync', name);
    expect(await names()).toEqual(['c', 'b', 'models', 'mine']);
});

it('does not remove the snapshot that is being restored', async () => {
    const a = await take('sync', 'a');
    await take('sync', 'b');
    await take('restore', 'c', a);
    expect(await names()).toEqual(['c', 'b', 'a']);
    expect((await getSnapshotRecords<{ id: string }>(a))?.[0].id).toBe('a');
});
