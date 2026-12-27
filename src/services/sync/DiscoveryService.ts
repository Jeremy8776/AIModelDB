/**
 * Finds models outside the normal sources: by asking a cloud LLM (paid, opt-in),
 * and by listing what the local Ollama has installed (free, its own toggle).
 *
 * An LLM reply is untrusted text and can contain invented models. A suggestion is
 * kept only if it passes the model schema and has an id, a name and an http(s)
 * source page, and it is always tagged `unverified`. Numbers and images it claims
 * are dropped, because nothing backs them.
 */
import { LicenseInfo, Model, ProviderCfg, ProviderKey } from "../../types";
import { SourceError, SyncOptions, SyncCallbacks } from "./SyncTypes";
import { callProviderLLM } from "../api";
import { isUsableProvider } from "../api/providers/provider-selection";
import { ModelSchema, OllamaResponseSchema } from "../api/schemas";
import { SYSTEM_PROMPT_DISCOVERY, USER_PROMPT_DISCOVERY } from "../../constants/prompts";
import { raceAbort } from "./syncSession";

export const UNVERIFIED_TAG = 'unverified';

const REQUIRED_FIELDS_PROMPT = `

Every object MUST have "id", "name" and "url". "url" is the http(s) page where the model was announced or can be downloaded.
Leave out any model you cannot give a real source page for. Do not guess. Return {"models": []} if you have none.`;

export interface DiscoveryResult {
    models: Model[];
    errors: SourceError[];
}

const errorText = (error: unknown) => (error instanceof Error ? error.message : String(error));

export async function runLLMDiscovery(options: SyncOptions, callbacks: SyncCallbacks = {}): Promise<DiscoveryResult> {
    const models: Model[] = [];
    const errors: SourceError[] = [];

    const run = async (source: string, discover: () => Promise<Model[]>) => {
        try {
            const found = await discover();
            callbacks.onLog?.(`${source}: Found ${found.length} models`);
            models.push(...found);
        } catch (error) {
            if (callbacks.abortSignal?.aborted) throw error;
            callbacks.onLog?.(`${source}: Failed - ${errorText(error)}`);
            errors.push({ source, message: errorText(error) });
        }
    };

    if (options.aiDiscoveryEnabled === true) {
        await run('AI Discovery', () => discoverWithAi(options, callbacks));
    }
    if (options.dataSources?.localDiscovery && options.apiConfig?.ollama?.enabled) {
        const { ollama } = options.apiConfig;
        await run('Local Ollama', () => discoverLocalOllama(ollama, callbacks));
    }
    return { models, errors };
}

/** The preferred provider if it can be used, else the first one that can. */
function pickDiscoveryProvider(options: SyncOptions): { key: ProviderKey; cfg: ProviderCfg } | null {
    const usable = Object.entries(options.apiConfig ?? {}).filter(([key, cfg]) => isUsableProvider(key, cfg));
    const entry = usable.find(([key]) => key === options.preferredModelProvider) ?? usable[0];
    return entry ? { key: entry[0] as ProviderKey, cfg: entry[1] } : null;
}

async function discoverWithAi(options: SyncOptions, callbacks: SyncCallbacks): Promise<Model[]> {
    const provider = pickDiscoveryProvider(options);
    if (!provider) throw new Error('No AI provider is ready to use. Switch one on in Settings, API configuration.');

    callbacks.onLog?.(`AI Discovery: asking ${provider.key}...`);
    const reply = await raceAbort(
        callProviderLLM(
            provider.key,
            provider.cfg,
            options.systemPrompt || SYSTEM_PROMPT_DISCOVERY,
            USER_PROMPT_DISCOVERY + REQUIRED_FIELDS_PROMPT,
            { signal: callbacks.abortSignal }
        ),
        callbacks.abortSignal
    );
    return parseDiscoveryReply(reply);
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);

function isHttpUrl(value: string | null | undefined): value is string {
    try {
        return ['http:', 'https:'].includes(new URL(value ?? '').protocol);
    } catch {
        return false;
    }
}

const LICENSE_TYPES: readonly LicenseInfo['type'][] = ['OSI', 'Copyleft', 'Non-Commercial', 'Custom', 'Proprietary'];

/** Usable suggestions from an LLM reply. Exported for tests. */
export function parseDiscoveryReply(reply: unknown): Model[] {
    // JSON mode makes most providers wrap the list in an object: {"models": [...]}.
    const rows = (Array.isArray(reply) ? reply : [reply])
        .flatMap(entry => (isRecord(entry) && Array.isArray(entry.models) ? entry.models : [entry]));

    const seen = new Set<string>();
    const models: Model[] = [];
    for (const row of rows) {
        const parsed = ModelSchema.safeParse(row);
        if (!parsed.success) continue;
        const data = parsed.data;
        const id = data.id.trim();
        const name = data.name.trim();
        if (!id || !name || !isHttpUrl(data.url) || seen.has(id)) continue;
        seen.add(id);

        // The schema fills in "commercial use: yes" when it is missing; an unverified model must not claim that.
        const claimed = isRecord(row) && isRecord(row.license) ? row.license : {};
        models.push({
            id,
            name,
            provider: data.provider,
            domain: data.domain,
            source: 'AI Discovery',
            url: data.url,
            repo: isHttpUrl(data.repo) ? data.repo : null,
            description: data.description,
            license: {
                name: data.license?.name || 'Unknown',
                type: LICENSE_TYPES.find(type => type === data.license?.type) ?? 'Custom',
                commercial_use: claimed.commercial_use === true,
                attribution_required: data.license?.attribution_required ?? false,
                share_alike: data.license?.share_alike ?? false,
                copyleft: data.license?.copyleft ?? false,
            },
            hosting: {
                weights_available: data.hosting?.weights_available ?? false,
                api_available: data.hosting?.api_available ?? false,
                on_premise_friendly: data.hosting?.on_premise_friendly ?? false,
            },
            updated_at: data.updated_at,
            release_date: data.release_date,
            tags: [...new Set([...data.tags, UNVERIFIED_TAG])],
            parameters: data.parameters,
            context_window: data.context_window,
        });
    }
    return models;
}

/** Models installed in the local Ollama. */
async function discoverLocalOllama(cfg: ProviderCfg, callbacks: SyncCallbacks): Promise<Model[]> {
    const baseUrl = (cfg.baseUrl || 'http://127.0.0.1:11434').replace(/\/$/, '');
    const data = await raceAbort(fetchOllamaTags(`${baseUrl}/api/tags`), callbacks.abortSignal)
        .catch(error => {
            if (callbacks.abortSignal?.aborted) throw error;
            throw new Error(`Ollama did not answer at ${baseUrl}. Is it running?`);
        });
    const parsed = OllamaResponseSchema.safeParse(data);
    if (!parsed.success) throw new Error(`Ollama sent an unexpected answer from ${baseUrl}.`);

    return parsed.data.models.map((m): Model => ({
        id: `local-ollama-${m.name.replace(':', '-')}`,
        name: m.name,
        provider: 'Local (Ollama)',
        domain: 'LLM',
        source: 'Local',
        updated_at: m.modified_at,
        release_date: m.modified_at,
        tags: ['local', 'ollama'],
        parameters: m.details?.parameter_size || '',
        context_window: 'Varies',
        license: {
            name: 'Local',
            type: 'Custom',
            commercial_use: true,
            attribution_required: false,
            share_alike: false,
            copyleft: false,
            notes: 'Model installed locally'
        },
        hosting: {
            weights_available: true,
            api_available: true,
            on_premise_friendly: true,
            providers: ['Ollama (Local)']
        }
    }));
}

async function fetchOllamaTags(url: string): Promise<unknown> {
    if (window.electronAPI?.proxyRequest) {
        const result = await window.electronAPI.proxyRequest({ url, method: 'GET' });
        if (!result.success) throw new Error(result.error || 'Request failed');
        return typeof result.data === 'string' ? JSON.parse(result.data) : result.data;
    }
    const res = await fetch(url);
    if (!res.ok) throw new Error(`Request failed: ${res.status}`);
    return res.json();
}
