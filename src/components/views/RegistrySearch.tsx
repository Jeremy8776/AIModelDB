/**
 * Looks in the whole official MCP registry for the words in the search box, and adds what the user picks.
 * The list itself holds only a part of the registry. Nothing is sent before the user presses the button.
 */
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Loader2, Plus, Search, X } from 'lucide-react';
import type { MCPServer } from '../../types';
import { registrySearchWord, RegistrySearchResult, searchOfficialRegistry } from '../../services/api/fetchers/mcp/registry-pull';
import { isHostedBuild } from '../../utils/hosted';
import { DeprecatedBadge } from './McpChecks';

interface RegistrySearchProps {
    query: string;
    /** True when the list already holds the server. */
    isStored: (id: string) => boolean;
    onAdd: (server: MCPServer) => void;
}

export function RegistrySearch({ query, isStored, onAdd }: RegistrySearchProps) {
    const { t } = useTranslation();
    const [state, setState] = useState<{ busy?: boolean; error?: boolean; result?: RegistrySearchResult }>({});
    const running = useRef<AbortController | null>(null);

    const close = () => {
        running.current?.abort();
        running.current = null;
        setState({});
    };
    // Results belong to the words they were asked for.
    useEffect(() => close, [query]);

    if (!registrySearchWord(query) || isHostedBuild()) return null;

    const search = async () => {
        const controller = new AbortController();
        running.current = controller;
        setState({ busy: true });
        try {
            const result = await searchOfficialRegistry(query, controller.signal);
            if (!controller.signal.aborted) setState({ result });
        } catch (error) {
            if (controller.signal.aborted) return;
            console.error('[MCP] Registry search failed:', error);
            setState({ error: true });
        }
    };

    const { busy, error, result } = state;
    return (
        <section aria-label={t('registrySearch.title', { defaultValue: 'Official MCP registry' })} className="mb-2 rounded-xl border border-border bg-bg-card px-3 py-2 text-sm">
            <div className="flex items-center gap-3">
                <p className="min-w-0 flex-1 text-xs text-text-secondary" role="status">
                    {error ? t('registrySearch.failed', { defaultValue: 'The registry did not answer. Try again later.' })
                        : result && result.servers.length === 0 ? t('registrySearch.none', { defaultValue: 'The registry has no server for these words.' })
                            : result?.more ? t('registrySearch.more', { defaultValue: 'The registry has more matches than these. Add a word to narrow the search.' })
                                : t('registrySearch.hint', { defaultValue: 'This list holds only a part of the official MCP registry.' })}
                </p>
                <button type="button" onClick={search} disabled={busy} className="flex shrink-0 items-center gap-1.5 rounded-md bg-bg-input px-3 py-1.5 text-xs font-medium hover:bg-bg-elevated disabled:opacity-60">
                    {busy ? <Loader2 size={14} className="animate-spin" /> : <Search size={14} />}
                    {t('registrySearch.button', { defaultValue: 'Search the full registry' })}
                </button>
                {(result || error) && (
                    <button type="button" onClick={close} aria-label={t('common.close')} className="shrink-0 rounded-md p-1.5 text-text-secondary hover:bg-bg-input">
                        <X size={14} />
                    </button>
                )}
            </div>
            {result && result.servers.length > 0 && (
                <ul className="mt-2 max-h-72 space-y-1 overflow-y-auto border-t border-border pt-2">
                    {result.servers.map(server => (
                        <li key={server.id} className="flex items-center gap-3 rounded-lg px-2 py-1.5 hover:bg-bg-input">
                            <div className="min-w-0 flex-1">
                                <p className="flex items-center gap-2">
                                    <span dir="auto" className="truncate">{server.name}</span>
                                    <span dir="ltr" className="truncate text-xs text-text-subtle">{server.id}</span>
                                    <DeprecatedBadge server={server} />
                                </p>
                                {server.description && <p dir="auto" className="truncate text-xs text-text-secondary" title={server.description}>{server.description}</p>}
                            </div>
                            {isStored(server.id) ? (
                                <span className="shrink-0 text-xs text-text-secondary">{t('registrySearch.stored', { defaultValue: 'In your list' })}</span>
                            ) : (
                                <button
                                    type="button"
                                    onClick={() => onAdd(server)}
                                    aria-label={t('registrySearch.addNamed', { defaultValue: 'Add {{name}}', name: server.name })}
                                    className="flex shrink-0 items-center gap-1 rounded-md bg-bg-input px-2.5 py-1 text-xs font-medium hover:bg-bg-elevated"
                                >
                                    <Plus size={12} />{t('registrySearch.add', { defaultValue: 'Add' })}
                                </button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    );
}
