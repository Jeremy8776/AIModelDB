import React, { memo } from 'react';
import { useTranslation } from 'react-i18next';
import { MCPServer } from '../../types';
import { ENTITY_GRID } from '../table/entityGrid';
import { getRuntimeLabel, getSetupRequirement, getSetupTooltip } from '../../utils/mcpDisplay';
import { formatReleaseDateValue } from '../../utils/format';

interface MCPRowProps {
    server: MCPServer;
    onOpen: (server: MCPServer, element?: HTMLElement) => void;
    isActive?: boolean;
    isFocused?: boolean;
    onToggleFavorite?: (id: string) => void;
}

/**
 * MCP server row. Shares the exact styling rules of ModelRow / SkillsRow:
 * no decorative leading icon, no inline favorite star (favoriting happens
 * in the detail panel), shared grid, identical hover/active/focus/selected
 * states. Content is pure text + text chips. Provenance state is shown as
 * explicit badges so users do not mistake it for a security audit.
 */
export const MCPRow = memo(function MCPRow({
    server,
    onOpen,
    isActive,
    isFocused,
}: MCPRowProps) {
    const { t } = useTranslation();
    const rowBg = isActive
        ? 'border-accent/50 bg-accent/10 shadow-[0_0_15px_rgba(var(--accent-rgb,139,92,246),0.1)]'
        : 'border-border bg-bg-card';

    const textMain = 'text-text';
    const textSecondary = 'text-text-secondary';
    const subtleText = 'text-text-subtle';

    const runtime = getRuntimeLabel(server);
    const setup = getSetupRequirement(server);
    const setupTooltip = getSetupTooltip(t, server);
    const primaryPackage = server.packages?.[0];
    // Release date — published date preferred, falling back to last update.
    // Same formatter as the Models tab so all entities read identically.
    const releaseLabel = formatReleaseDateValue(server.publishedAt ?? server.updatedAt);
    const hasProvenance = server.namespaceVerified || server.imageVerified || server.directoryVerified;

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
        <div
            onClick={(e) => {
                const target = e.target as HTMLElement;
                if (target.closest('button') || target.closest('input')) return;
                onOpen(server, e.currentTarget);
            }}
            className={`group/row relative ${ENTITY_GRID} w-full rounded-xl border ${rowBg} px-3 py-2 text-start transition cursor-pointer hover:border-accent ${isFocused ? 'ring-2 ring-accent z-10' : ''}`}
        >
            <div aria-hidden="true" />

            <div className="flex min-w-0 items-center gap-2 overflow-hidden text-start">
                <div className="flex min-w-0 flex-col">
                    <span dir="auto" className={`max-w-full self-start truncate text-sm ${textMain}`} title={server.name}>{server.name}</span>
                    <span dir="ltr" className={`max-w-full self-start truncate text-xs ${subtleText}`} title={server.id}>{server.id}</span>
                </div>
            </div>

            <div className={`truncate text-sm ${textSecondary}`}>
                {releaseLabel}
            </div>

            <div className={`flex items-center gap-1 text-sm ${textSecondary} overflow-hidden flex-wrap`} title={runtimeTooltip}>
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

            <div className={`text-sm ${textSecondary} truncate`} title={setupTooltip || undefined}>
                {setup === 'unknown' ? (
                    <span className="opacity-50" title={t('mcpRow.unknownHint', { defaultValue: 'No install or endpoint info on record' })}>—</span>
                ) : (
                    <span className={`inline-flex items-center text-[11px] px-2 py-0.5 rounded-full font-medium ${setupChipClass}`}>
                        {setupLabel}
                    </span>
                )}
            </div>

            <div className={`flex items-center gap-1 text-sm ${textSecondary} flex-wrap`}>
                {server.namespaceVerified && (
                    <span className="text-emerald-600 text-xs font-medium" title={t('mcpDetail.namespaceVerified', { defaultValue: 'Publisher namespace ownership signal. Not a security audit.' })}>
                        {t('mcpRow.publisherVerified', { defaultValue: 'Publisher verified' })}
                    </span>
                )}
                {server.imageVerified && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-input font-mono" title={t('mcpRow.dockerHint', { defaultValue: 'Docker image signature signal. Not a security audit.' })}>
                        {t('mcpRow.dockerSigned', { defaultValue: 'Docker signed' })}
                    </span>
                )}
                {server.directoryVerified && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-input font-mono" title={t('mcpRow.directoryHint', { defaultValue: 'Listed by an MCP directory source. Not a security audit.' })}>
                        {t('mcpFilters.directoryVerified', { defaultValue: 'Directory listed' })}
                    </span>
                )}
                {!hasProvenance && <span className="opacity-60 text-xs">{t('mcpRow.noChecks', { defaultValue: 'No checks' })}</span>}
            </div>
        </div>
    );
});
