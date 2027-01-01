/** The reasons behind the order of the MCP servers (utils/mcpTrust.ts), as small labels. */
import { useTranslation } from 'react-i18next';
import type { MCPServer } from '../../types';
import { isDeprecated, verifiedBy } from '../../utils/mcpStatus';
import { isOfficial, sourceCount } from '../../utils/mcpTrust';

const CHIP = 'text-[10px] px-1.5 py-0.5 rounded bg-bg-input font-mono';

export function DeprecatedBadge({ server }: { server: MCPServer }) {
    const { t } = useTranslation();
    if (!isDeprecated(server)) return null;
    return (
        <span className="shrink-0 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-300" title={t('mcpRow.deprecatedHint', { defaultValue: 'The publisher withdrew this server from the official registry.' })}>
            {t('mcpRow.deprecated', { defaultValue: 'Deprecated' })}
        </span>
    );
}

export function McpChecks({ server }: { server: MCPServer }) {
    const { t } = useTranslation();
    if (isDeprecated(server)) return <DeprecatedBadge server={server} />;
    const checks = verifiedBy(server);
    const sources = sourceCount(server);
    return (
        <>
            {isOfficial(server) && (
                <span className="text-emerald-600 text-xs font-medium" title={t('mcpRow.officialHint', { defaultValue: 'Published by the vendor itself. Not a security audit.' })}>
                    {t('mcpRow.official', { defaultValue: 'Official' })}
                </span>
            )}
            {checks.includes('image') && (
                <span className={CHIP} title={t('mcpRow.dockerHint', { defaultValue: 'Docker image signature signal. Not a security audit.' })}>
                    {t('mcpRow.dockerSigned', { defaultValue: 'Docker signed' })}
                </span>
            )}
            {checks.includes('namespace') && !isOfficial(server) && (
                <span className="text-emerald-600 text-xs font-medium" title={t('mcpDetail.namespaceVerified', { defaultValue: 'Publisher namespace ownership signal. Not a security audit.' })}>
                    {t('mcpRow.publisherVerified', { defaultValue: 'Publisher verified' })}
                </span>
            )}
            {checks.includes('directory') && (
                <span className={CHIP} title={t('mcpRow.directoryHint', { defaultValue: 'Listed by an MCP directory source. Not a security audit.' })}>
                    {t('mcpFilters.directoryVerified', { defaultValue: 'Directory listed' })}
                </span>
            )}
            {sources > 1 && (
                <span className={CHIP} title={server.source ?? undefined}>{t('mcpRow.sources', { defaultValue: '{{total}} sources', total: sources })}</span>
            )}
            {checks.length === 0 && sources < 2 && !isOfficial(server) && <span className="opacity-60 text-xs">{t('mcpRow.noChecks', { defaultValue: 'No checks' })}</span>}
        </>
    );
}
