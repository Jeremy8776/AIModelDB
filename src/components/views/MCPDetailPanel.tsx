import { DeprecatedBadge } from './McpChecks';
import { verifiedBy } from '../../utils/mcpStatus';
import { ShieldCheck, Box, Globe } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { MCPServer, MCPPackage } from '../../types';
import { argsToWords } from '../../utils/mcpArgs';
import { hasQuickStart, McpQuickStart } from '../detail/McpQuickStart';
import { LastConfirmed } from '../detail/LastConfirmed';
import { SourceBadges } from '../detail/SourceBadges';
import { DetailShell } from '../detail/DetailShell';
import { Capabilities, Fact, LinkRow, Section, TagList } from '../detail/parts';
import { fmtDate } from '../../utils/format';

interface MCPDetailPanelProps {
    server: MCPServer;
    onClose: () => void;
    onToggleFavorite: () => void;
    onDelete: () => void;
}

/** Detail panel of the open MCP server: how to run it, where it comes from and what it needs. */
export function MCPDetailPanel({ server, ...actions }: MCPDetailPanelProps) {
    const { t } = useTranslation();
    const checks = verifiedBy(server);
    const license = server.license?.name && server.license.name !== 'Unknown' ? server.license.name : null;
    const downloads = server.downloads && server.downloads > 0 ? server.downloads : null;
    const tags = server.tags ?? [];

    return (
        <DetailShell
            {...actions}
            record={server}
            deleteTitle={t('mcpDetail.deleteTitle', { defaultValue: 'Delete MCP server' })}
            badges={(
                <>
                    <DeprecatedBadge server={server} />
                    {checks.includes('namespace') && (
                        <span title={t('mcpDetail.namespaceVerified', { defaultValue: 'Publisher namespace ownership signal. Not a security audit.' })} className="text-emerald-600">
                            <ShieldCheck size={16} />
                        </span>
                    )}
                    {server.version && <span className="text-xs text-text-secondary">v{server.version}</span>}
                </>
            )}
        >
            <Capabilities names={server.capabilities} />
            <div className="mt-4 space-y-4">
                {hasQuickStart(server) && (
                    <Section title={t('mcpDetail.quickStart', { defaultValue: 'Quick start' })}>
                        <McpQuickStart server={server} />
                    </Section>
                )}

                {/* Source attribution */}
                <Section title={t('mcpDetail.sources', { defaultValue: 'Sources' })}>
                    <SourceBadges entity={server} />
                    <LastConfirmed kind="mcp" record={server} />
                </Section>

                {/* Repository / website links */}
                {(server.repository?.url || server.websiteUrl) && (
                    <Section title={t('mcpDetail.links', { defaultValue: 'Links' })}>
                        <div className="space-y-1">
                            {server.repository?.url && (
                                <LinkRow
                                    icon={<Box size={14} />}
                                    label={t('mcpDetail.repository', { defaultValue: 'Repository' })}
                                    url={server.repository.url}
                                />
                            )}
                            {server.websiteUrl && (
                                <LinkRow
                                    icon={<Globe size={14} />}
                                    label={t('mcpDetail.website', { defaultValue: 'Website' })}
                                    url={server.websiteUrl}
                                />
                            )}
                        </div>
                    </Section>
                )}

                {/* Packages */}
                {server.packages && server.packages.length > 0 && (
                    <Section title={t('mcpDetail.packages', { defaultValue: 'Packages' })}>
                        <div className="space-y-2">
                            {server.packages.map((p, i) => (
                                <PackageCard key={i} pkg={p} />
                            ))}
                        </div>
                    </Section>
                )}

                {/* Remotes */}
                {server.remotes && server.remotes.length > 0 && (
                    <Section title={t('mcpDetail.remotes', { defaultValue: 'Remote endpoints' })}>
                        <div className="space-y-2">
                            {server.remotes.map((r, i) => (
                                <div key={i} className="rounded-lg border border-border bg-bg p-2.5">
                                    <div className="flex items-center justify-between gap-2 mb-1">
                                        <span className="text-xs font-semibold text-accent">{r.type}</span>
                                    </div>
                                    {r.url && (
                                        <div className="font-mono text-xs break-all">{r.url}</div>
                                    )}
                                    {r.headers && r.headers.length > 0 && (
                                        <div className="mt-1.5 space-y-0.5">
                                            {r.headers.map((h, j) => (
                                                <div key={j} className="text-[10px] text-text-secondary">
                                                    <span className="font-mono">{h.name}</span>
                                                    {h.isRequired && <span className="ms-1 text-amber-600">*{t('mcpDetail.required', { defaultValue: 'required' })}</span>}
                                                    {h.isSecret && <span className="ms-1 text-red-600">{t('mcpDetail.secret', { defaultValue: 'secret' })}</span>}
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            ))}
                        </div>
                    </Section>
                )}

                {/* Provenance */}
                <Section title={t('mcpDetail.verification', { defaultValue: 'Provenance' })}>
                    <p className="mb-2 text-xs text-text-secondary leading-relaxed">
                        {t('mcpDetail.provenanceHelp', { defaultValue: 'These checks show source or ownership signals. They do not guarantee the server is safe or audited.' })}
                    </p>
                    <div className="space-y-1 text-xs">
                        <VerificationRow
                            label={t('mcpFilters.namespaceVerified', { defaultValue: 'Publisher namespace' })}
                            value={checks.includes('namespace')}
                        />
                        <VerificationRow
                            label={t('mcpFilters.imageVerified', { defaultValue: 'Docker image' })}
                            value={checks.includes('image')}
                        />
                        <VerificationRow
                            label={t('mcpFilters.directoryVerified', { defaultValue: 'Directory listed' })}
                            value={checks.includes('directory')}
                        />
                    </div>
                </Section>

                {(license || downloads || tags.length > 0) && (
                    <Section title={t('mcpDetail.meta', { defaultValue: 'Other' })}>
                        <div className="space-y-1.5 text-xs">
                            {license && <Fact label={t('mcpDetail.license', { defaultValue: 'License' })} className="font-mono text-text">{license}</Fact>}
                            {downloads && <Fact label={t('mcpDetail.downloads', { defaultValue: 'Downloads' })}>{downloads.toLocaleString()}</Fact>}
                            {tags.length > 0 && (
                                <div>
                                    <div className="text-text-secondary mb-1">{t('mcpDetail.tags', { defaultValue: 'Tags' })}</div>
                                    <TagList tags={tags} />
                                </div>
                            )}
                        </div>
                    </Section>
                )}

                {/* Timestamps */}
                {(server.publishedAt || server.updatedAt) && (
                    <Section title={t('mcpDetail.timestamps', { defaultValue: 'Timestamps' })}>
                        <div className="text-xs text-text-secondary space-y-0.5">
                            {server.publishedAt && (
                                <div>
                                    {t('mcpDetail.published', { defaultValue: 'Published' })}: {fmtDate(server.publishedAt)}
                                </div>
                            )}
                            {server.updatedAt && (
                                <div>
                                    {t('mcpDetail.updated', { defaultValue: 'Updated' })}: {fmtDate(server.updatedAt)}
                                </div>
                            )}
                        </div>
                    </Section>
                )}
            </div>
        </DetailShell>
    );
}

function PackageCard({ pkg }: { pkg: MCPPackage }) {
    const { t } = useTranslation();
    const envVars = pkg.environmentVariables || [];
    const args = argsToWords([...(pkg.runtimeArguments || []), ...(pkg.packageArguments || [])]);
    const transportLabel = pkg.transport?.type;
    return (
        <div className="rounded-lg border border-border bg-bg p-2.5">
            <div className="flex items-center justify-between gap-2 mb-1">
                <span className="text-xs font-semibold text-accent uppercase">{pkg.registryType}</span>
                <div className="flex items-center gap-1">
                    {transportLabel && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-input text-text-secondary" title={t('mcpDetail.defaultTransport', { defaultValue: 'Default transport for this package' })}>
                            {transportLabel}
                        </span>
                    )}
                    {pkg.runtimeHint && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-input text-text-secondary">
                            {pkg.runtimeHint}
                        </span>
                    )}
                </div>
            </div>
            <div className="font-mono text-xs break-all">{pkg.identifier}</div>
            {pkg.version && (
                <div className="text-[10px] text-text-secondary mt-0.5">v{pkg.version}</div>
            )}

            {args.length > 0 && (
                <div className="mt-2">
                    <div className="text-[10px] uppercase tracking-wide text-text-secondary mb-1">{t('mcpDetail.defaultArgs', { defaultValue: 'Default args' })}</div>
                    <div dir="ltr" className="rounded bg-bg-input px-2 py-1 font-mono text-[11px] break-all">
                        {args.join(' ')}
                    </div>
                </div>
            )}

            {envVars.length > 0 && (
                <div className="mt-2">
                    <div className="text-[10px] uppercase tracking-wide text-text-secondary mb-1">{t('mcpDetail.envVars', { defaultValue: 'Environment variables' })}</div>
                    <div className="space-y-1">
                        {envVars.map((v, i) => (
                            <div key={i} className="rounded bg-bg-input px-2 py-1 text-[11px]">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                    <span className="font-mono font-medium text-text">{v.name}</span>
                                    {v.isRequired && (
                                        <span className="text-[9px] px-1 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 font-medium">{t('mcpDetail.required', { defaultValue: 'required' })}</span>
                                    )}
                                    {v.isSecret && (
                                        <span className="text-[9px] px-1 py-0.5 rounded bg-red-500/15 text-red-700 dark:text-red-300 font-medium">{t('mcpDetail.secret', { defaultValue: 'secret' })}</span>
                                    )}
                                    {!v.isRequired && !v.isSecret && (
                                        <span className="text-[9px] px-1 py-0.5 rounded bg-bg text-text-secondary font-medium">{t('mcpDetail.optional', { defaultValue: 'optional' })}</span>
                                    )}
                                </div>
                                {v.description && (
                                    <div className="text-text-secondary mt-0.5">{v.description}</div>
                                )}
                                {v.default != null && v.default !== '' && (
                                    <div className="text-text-secondary mt-0.5">
                                        {t('mcpDetail.default', { defaultValue: 'Default' })}: <span className="font-mono">{v.default}</span>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

function VerificationRow({ label, value }: { label: string; value: boolean }) {
    const { t } = useTranslation();
    return (
        <Fact label={label} className={value ? 'text-emerald-600 font-medium' : 'text-text-secondary'}>
            {value ? t('mcpDetail.found', { defaultValue: 'Found' }) : t('mcpDetail.notFound', { defaultValue: 'Not found' })}
        </Fact>
    );
}
