// Fills the records that the README pictures show, with a real sync. Run: node docs/art/records.mjs
//
// It uses the app's own code and the public sources that need no key. Civitai and CivitasBay are off, because most
// adult content comes from them. The result goes to node_modules/.cache/readme-art/records.json, which is not in git.
// It takes some minutes. Needs Microsoft Edge.
import { openApp, saveRecords } from './app.mjs';

// The Sync button opens the setup wizard while the database is empty, so one record goes in first and comes out last.
const PLACEHOLDER = {
    id: 'readme-placeholder', name: 'Placeholder', domain: 'LLM', source: 'readme',
    license: { name: 'MIT', type: 'OSI', commercial_use: true, attribution_required: true, share_alike: false, copyleft: false },
    hosting: { weights_available: false, api_available: false, on_premise_friendly: false },
};

/** Reads the lists from where the app keeps them. */
async function read() {
    const all = (database, name) => new Promise((resolve, reject) => {
        const open = indexedDB.open(database);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
            const request = open.result.transaction([name], 'readonly').objectStore(name).getAll();
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        };
    });
    const lists = Object.fromEntries((await all('aiModelDBEntities', 'lists')).map(list => [list.key, list.value]));
    return { models: await all('aiModelDB', 'models'), servers: lists.aiModelDB_mcpServers ?? [], skills: lists.aiModelDB_skills ?? [] };
}

const { page, close } = await openApp({ models: [PLACEHOLDER], servers: [], skills: [] }, {
    settings: { dataSources: { civitai: false, civitasbay: false, localDiscovery: false } },
});
try {
    await page.getByRole('button', { name: 'Sync', exact: true }).click();
    const cancel = page.getByRole('button', { name: 'Cancel sync' });
    await cancel.waitFor();
    const started = Date.now();
    while (await cancel.isVisible()) {
        if (Date.now() - started > 40 * 60_000) throw new Error('The sync took more than 40 minutes.');
        await page.waitForTimeout(5000);
    }
    await page.waitForTimeout(5000); // the lists save shortly after the last change
    const records = await page.evaluate(read);
    records.models = records.models.filter(model => model.id !== PLACEHOLDER.id);
    records.synced = new Date().toISOString();
    saveRecords(records);
    console.log(`${records.models.length} models, ${records.servers.length} MCP servers, ${records.skills.length} skills`);
} finally {
    await close();
}
