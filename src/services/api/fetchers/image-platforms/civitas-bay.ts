import { Model, ApiDir } from '../../../../types';
import type { SyncResult } from '../../../sync/SyncTypes';
import { normalizeDate, licenseInfoFrom } from '../../utils';
import { fetchSourceText, sleep, throwIfAborted } from '../../utils/source-http';
import { toSyncResult, trackParts } from '../../utils/source-result';
import { commitSourceSync, planSourceSync } from '../../../sync/syncCursor';

// Note: NSFW filtering is now handled by the global sync service based on user settings
// Individual fetchers return all models, and filtering happens in syncService.ts if enabled

/**
 * Fetch preserved AI models from CivitasBay torrent platform
 * 
 * CivitasBay is a preservation platform for AI models via torrents.
 * Uses RSS feed for discovery with STRICT NSFW filtering.
 * Fetches multiple pages to get comprehensive model list.
 * 
 * @param apiConfig - Optional API configuration for filtering
 * @param onLog - Optional callback to receive progress updates for UI display
 * @param onConfirmLLMCheck - Optional callback to confirm large LLM checks
 * @param sync - `fullRefresh` ignores the saved cursor. Otherwise only items published since the
 *               last successful pull are fetched: the feed is newest first, so the crawl stops
 *               at the first page where everything is older than the cutoff. `abortSignal` stops
 *               the crawl; a cancelled crawl never moves the cursor.
 * @returns Object containing complete and flagged models
 */
export async function fetchCivitasBay(
    apiConfig?: ApiDir,
    onLog?: (message: string) => void,
    onConfirmLLMCheck?: (modelCount: number, estimatedTimeMs: number) => Promise<boolean>,
    sync: { fullRefresh?: boolean; abortSignal?: AbortSignal } = {}
): Promise<SyncResult> {
    const log = (msg: string) => {
        console.log(msg);
        if (onLog) onLog(msg);
    };

    const startedAt = Date.now();
    const plan = planSourceSync('civitasbay', { fullRefresh: sync.fullRefresh });
    // A page that failed looks like an empty page (end of feed), so failures are tracked apart:
    // the cursor must not advance past data we never saw.
    const parts = trackParts();

    log(`[CivitasBay] Fetching models from RSS feed (${plan.mode}: ${plan.reason})...`);

    const models: Model[] = [];
    const seenIds = new Set<string>();

    // Fetch all pages until we reach the end
    // Fetch pages concurrently in batches
    let page = 1;
    const CONCURRENT_BATCH = 5;
    let keepFetching = true;

    while (keepFetching) {
        const pagePromises = [];
        for (let i = 0; i < CONCURRENT_BATCH; i++) {
            pagePromises.push((async (p) => {
                log(`[CivitasBay] Fetching page ${p}...`);
                const items = await parts.attempt(async () => {
                    const xmlText = await fetchSourceText(
                        `https://civitasbay.org/rss/torrents?sort_by=recent&page=${p}`, { signal: sync.abortSignal });
                    const feed = new DOMParser().parseFromString(xmlText, 'text/xml');
                    // An error page has no items either. Read as "end of the feed" it would move the cursor.
                    if (!feed.querySelector('channel')) throw new Error('CivitasBay did not answer with an RSS feed.');
                    return Array.from(feed.querySelectorAll('item'));
                });
                return { page: p, items: items || [] };
            })(page + i));
        }

        const results = await Promise.all(pagePromises);

        // Process results in order
        for (const result of results.sort((a, b) => a.page - b.page)) {
            if (result.items.length === 0) {
                keepFetching = false;
                log(`[CivitasBay] Reached end at page ${result.page}`);
                // Don't break immediately, process earlier pages in batch, but stop future batches
            } else if (plan.cutoffMs !== null && result.items.every(item => {
                const published = Date.parse(item.querySelector('pubDate')?.textContent || '');
                return Number.isFinite(published) && published < plan.cutoffMs!;
            })) {
                // Newest first: everything from here on was already seen in an earlier sync.
                keepFetching = false;
                log(`[CivitasBay] Caught up at page ${result.page} (nothing newer than ${plan.cutoffIso})`);
            } else {
                log(`[CivitasBay] Found ${result.items.length} items on page ${result.page}`);

                // Process items (logic extracted)
                result.items.forEach((item, index) => {
                    try {
                        const title = item.querySelector('title')?.textContent || '';
                        const link = item.querySelector('link')?.textContent || '';
                        const description = item.querySelector('description')?.textContent || '';
                        const pubDate = item.querySelector('pubDate')?.textContent || '';
                        const guid = item.querySelector('guid')?.textContent || '';

                        let seeds = 0;
                        const seedsField = item.querySelector('torrent\\:seeds');
                        if (seedsField?.textContent) seeds = parseInt(seedsField.textContent, 10) || 0;

                        if (!title || !link) return;

                        // Note: NSFW filtering is now handled by the global sync service based on user settings

                        const modelId = guid || link.split('/').pop() || `civitasbay-${result.page}-${index}`;
                        if (seenIds.has(modelId)) return;
                        seenIds.add(modelId);

                        let modelName = title;
                        let version = '';
                        const versionMatch = title.match(/\bv(\d+(?:\.\d+)*)\b/i);
                        if (versionMatch) {
                            version = versionMatch[1];
                            modelName = title.replace(/\s*v\d+(?:\.\d+)*\b/i, '').trim();
                        }
                        modelName = modelName.replace(/\s*-\s*[^-]+$/, '').trim();

                        let licenseName = 'Unknown';
                        const licenseMatch = description.match(/license[:\s]+([^\n,]+)/i);
                        if (licenseMatch) licenseName = licenseMatch[1].trim();

                        const tags = new Set<string>(['preserved', 'torrent', 'community-archive']);
                        if (version) tags.add(`v${version}`);

                        const combinedText = `${title} ${description}`.toLowerCase();
                        const modelTypes = [
                            'checkpoint', 'lora', 'lycoris', 'embedding', 'textual-inversion',
                            'hypernetwork', 'aesthetic-gradient', 'controlnet', 'vae', 'upscaler'
                        ];
                        modelTypes.forEach(type => {
                            if (combinedText.includes(type) || combinedText.includes(type.replace('-', ' '))) {
                                tags.add(type);
                            }
                        });
                        const styles = [
                            'realistic', 'anime', 'cartoon', 'semi-realistic', '2.5d', '3d',
                            'photorealistic', 'illustration', 'artistic', 'fantasy', 'sci-fi'
                        ];
                        styles.forEach(style => {
                            if (combinedText.includes(style) || combinedText.includes(style.replace('-', ' '))) {
                                tags.add(style);
                            }
                        });
                        const baseModels = [
                            'sd1.5', 'sd2.1', 'sdxl', 'sd3', 'flux', 'pony', 'illustrious'
                        ];
                        baseModels.forEach(base => {
                            if (combinedText.includes(base) || combinedText.includes(base.replace('.', ' '))) {
                                tags.add(base);
                            }
                        });
                        const contentTypes = [
                            'character', 'style', 'concept', 'clothing', 'pose', 'background',
                            'object', 'effect', 'lighting', 'tool'
                        ];
                        contentTypes.forEach(content => {
                            if (combinedText.includes(content)) {
                                tags.add(content);
                            }
                        });

                        let domain: Model['domain'] = 'ImageGen';
                        if (description.toLowerCase().includes('lora') || title.toLowerCase().includes('lora')) domain = 'LoRA';
                        else if (description.toLowerCase().includes('video') || title.toLowerCase().includes('video')) domain = 'VideoGen';

                        if (seeds > 0) tags.add('seeded');
                        if (seeds >= 5) tags.add('well-seeded');

                        models.push({
                            id: `civitasbay-${modelId}`,
                            name: modelName,
                            description: description || `${modelName} - Preserved AI model via torrent`,
                            provider: 'CivitasBay Community',
                            domain: domain,
                            source: 'CivitasBay',
                            url: link,
                            repo: null,
                            license: licenseInfoFrom(licenseName),
                            tags: Array.from(tags),
                            hosting: {
                                weights_available: true,
                                api_available: false,
                                on_premise_friendly: true
                            },
                            updated_at: normalizeDate(pubDate),
                            release_date: normalizeDate(pubDate) || null,
                            parameters: null,
                            context_window: null,
                            indemnity: 'None',
                            data_provenance: 'Community Preserved',
                            usage_restrictions: ['Torrent download only', 'Archival purpose'],
                            downloads: undefined,
                            analytics: {
                                seeds: seeds,
                                peers: parseInt(item.querySelector('torrent\\:peers')?.textContent || '0', 10) || 0
                            }
                        });
                    } catch (e) {
                        // ignore item error
                    }
                });
            }
        }

        if (!keepFetching) break;

        page += CONCURRENT_BATCH;
        // Short delay between batches
        await sleep(1000, sync.abortSignal);
    }

    log(`[CivitasBay] Processed ${models.length} total models from RSS feed`);
    const warnings = parts.finish(models.length);
    throwIfAborted(sync.abortSignal);
    if (!parts.failed) commitSourceSync('civitasbay', plan, startedAt, sync.abortSignal);

    // Skip internal corporate filtering - let the global sync service handle it once at the end
    // This prevents double LLM checks and popups

    return toSyncResult(models, warnings);
}
