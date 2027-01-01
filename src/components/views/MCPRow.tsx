import { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { MCPServer } from '../../types';
import { EntityRow, NameCell, type RowState } from '../table/EntityRow';
import { getRuntimeLabel, getSetupRequirement, getSetupTooltip } from '../../utils/mcpDisplay';
import { McpChecks } from './McpChecks';
import { formatReleaseDateValue } from '../../utils/format';

/** One MCP server. Where it comes from stands in words, so nobody takes it for a security audit. */
export const MCPRow = memo(function MCPRow({ server, ...state }: RowState<MCPServer> & { server: MCPServer }) {
    const { t } = useTranslation();
    const textSecondary = 'text-text-secondary';

    const runtime = getRuntimeLabel(server);
    const setup = getSetupRequirement(server);
    const setupTooltip = getSetupTooltip(t, server);
    const primaryPackage = server.packages?.[0];
    // Release date — published date preferred, falling back to last update.
    // Same formatter as the Models tab so all entities read identically.
    const releaseLabel = formatReleaseDateValue(server.publishedAt ?? server.updatedAt);

    const runtimeKindLabel = runtime.kind === 'local'
        ? t('common.local', { defaultValue: 'Local' })
        : runtime.kind === 'remote'
            ? t('mcpRow.remote', { defaultValue: 'Remote' })
            : '—';
    const runtimeTooltip = runtime.kind === 'local'
        ? [t('mcpRow.localHint', { defaultValue: 'Local install via {{runtime}}', runtime: runtime.detail }), primaryPackage?.identifier].filter(Boolean).join(' · ')
        : runtime.kind === 'remote'
            ? t('mcpRow.remoteHint', { defaultValue: 'Remote endpoint over {{protocol}}', protocol: runtime.detail })
            : t('mcpRow.unknownHint', { defaultValue: 'No install or endpoint info on record' });

    const setupChipClass = setup === 'required'
        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
        : 'bg-bg-input text-text-secondary';
    const setupLabel = setup === 'required'
        ? t('mcpRow.keysRequired', { defaultValue: 'Keys required' })
        : setup === 'optional'
            ? t('mcpRow.optionalConfig', { defaultValue: 'Optional config' })
            : t('mcpRow.noKeysListed', { defaultValue: 'No keys listed' });

    return (
        <EntityRow record={server} {...state}>
            <NameCell name={server.name} id={server.id} />

            <div role="gridcell" className={`truncate text-sm ${textSecondary}`}>
                {releaseLabel}
            </div>

            <div role="gridcell" className={`flex items-center gap-1 text-sm ${textSecondary} overflow-hidden flex-wrap`} title={runtimeTooltip}>
                {runtime.kind === 'unknown' ? (
                    <span className="opacity-50">—</span>
                ) : (
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                        <span className="text-xs font-medium text-text">{runtimeKindLabel}</span>
                        <span className="opacity-50 text-xs">·</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-input font-mono">
                            {runtime.detail}
                        </span>
                    </span>
                )}
            </div>

            <div role="gridcell" className={`text-sm ${textSecondary} truncate`} title={setupTooltip || undefined}>
                {setup === 'unknown' ? (
                    <span className="opacity-50" title={t('mcpRow.unknownHint', { defaultValue: 'No install or endpoint info on record' })}>—</span>
                ) : (
                    <span className={`inline-flex items-center text-[11px] px-2 py-0.5 rounded-full font-medium ${setupChipClass}`}>
                        {setupLabel}
                    </span>
                )}
            </div>

            <div role="gridcell" className={`flex items-center gap-1 text-sm ${textSecondary} flex-wrap`}>
                <McpChecks server={server} />
            </div>
        </EntityRow>
    );
});
