/** Filters of the MCP Servers tab. */
import { useTranslation } from 'react-i18next';
import type { McpFilters } from '../../utils/mcpListLogic';
import { FilterCheckbox, FilterPanel, FilterSelect } from '../layout/FilterPanel';

export type MCPTransportFilter = 'all' | 'stdio' | 'streamable-http' | 'sse' | 'websocket';
export type MCPRegistryFilter = 'all' | 'npm' | 'pypi' | 'oci' | 'nuget' | 'cargo' | 'mcpb' | 'other';
export type MCPVerifiedFilter = 'all' | 'namespace' | 'image' | 'directory';

const TRANSPORTS = ['stdio', 'streamable-http', 'sse', 'websocket'] as const;

export interface MCPFiltersSidebarProps {
    /** The transports that occur in the list. */
    transports: ReadonlySet<string>;
    /** Deprecated servers among the matches. */
    deprecatedCount: number;
    filters: McpFilters;
    onChange: (changes: Partial<McpFilters>) => void;
    hasFilters: boolean;
    onClear: () => void;
}

export function MCPFiltersSidebar({ transports, deprecatedCount, filters, onChange, hasFilters, onClear }: MCPFiltersSidebarProps) {
    const { t } = useTranslation();
    const all = { value: 'all', label: t('common.all', { defaultValue: 'All' }) };

    return (
        <FilterPanel hasFilters={hasFilters} onClear={onClear}>
            <FilterCheckbox label={t('filters.favoritesOnly')} checked={filters.favoritesOnly} onChange={favoritesOnly => onChange({ favoritesOnly })} />
            <FilterCheckbox
                label={t('mcpFilters.installable', { defaultValue: 'Installable only' })}
                checked={filters.installableOnly}
                onChange={installableOnly => onChange({ installableOnly })}
            />
            {(deprecatedCount > 0 || filters.showDeprecated) && (
                <FilterCheckbox
                    label={t('mcpFilters.showDeprecated', { defaultValue: 'Show deprecated ({{total}})', total: deprecatedCount.toLocaleString() })}
                    checked={filters.showDeprecated}
                    onChange={showDeprecated => onChange({ showDeprecated })}
                />
            )}
            <FilterCheckbox
                label={t('mcpFilters.hasPackages', { defaultValue: 'Has packages' })}
                checked={filters.hasPackagesOnly}
                onChange={hasPackagesOnly => onChange({ hasPackagesOnly })}
            />
            <FilterCheckbox
                label={t('mcpFilters.hasRemotes', { defaultValue: 'Has remote endpoints' })}
                checked={filters.hasRemotesOnly}
                onChange={hasRemotesOnly => onChange({ hasRemotesOnly })}
            />
            <FilterSelect
                label={t('mcpFilters.transport', { defaultValue: 'Transport' })}
                value={filters.transport}
                onChange={v => onChange({ transport: v as MCPTransportFilter })}
                options={[all, ...TRANSPORTS.filter(type => transports.has(type) || type === filters.transport).map(type => ({ value: type, label: type }))]}
            />
            <FilterSelect
                label={t('mcpFilters.registry', { defaultValue: 'Package registry' })}
                value={filters.registry}
                onChange={v => onChange({ registry: v as MCPRegistryFilter })}
                options={[
                    all,
                    { value: 'npm', label: 'npm' },
                    { value: 'pypi', label: 'PyPI' },
                    { value: 'oci', label: 'OCI (Docker)' },
                    { value: 'nuget', label: 'NuGet' },
                    { value: 'cargo', label: 'Cargo (Rust)' },
                    { value: 'mcpb', label: 'MCPB' },
                    { value: 'other', label: t('common.other', { defaultValue: 'Other' }) },
                ]}
            />
            <FilterSelect
                label={t('mcpFilters.verified', { defaultValue: 'Provenance' })}
                value={filters.verified}
                onChange={v => onChange({ verified: v as MCPVerifiedFilter })}
                options={[
                    all,
                    { value: 'namespace', label: t('mcpFilters.namespaceVerified', { defaultValue: 'Publisher namespace' }) },
                    { value: 'image', label: t('mcpFilters.imageVerified', { defaultValue: 'Docker image' }) },
                    { value: 'directory', label: t('mcpFilters.directoryVerified', { defaultValue: 'Directory listed' }) },
                ]}
            />
        </FilterPanel>
    );
}
