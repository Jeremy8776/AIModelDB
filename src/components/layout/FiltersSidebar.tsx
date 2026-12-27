/**
 * Filters Sidebar Component
 * 
 * Sidebar panel containing all filter controls for the model database.
 * Provides domain, downloads, license, commercial use, and tag filtering.
 * 
 * @module FiltersSidebar
 */

import { ThemedSelect } from "../ThemedSelect";
import { TagInput } from "../TagInput";
import { RoundCheckbox } from "../RoundCheckbox";
import { Domain, SELECTABLE_DOMAINS } from "../../types";
import { useTranslation } from 'react-i18next';

/**
 * Available license type filters
 */
export type LicenseType = "Proprietary" | "OSI" | "Copyleft" | "Non-Commercial" | "Custom";
const LICENSE_TYPES: LicenseType[] = ["OSI", "Copyleft", "Non-Commercial", "Proprietary", "Custom"];

/**
 * Props for the FiltersSidebar component
 */
export interface FiltersSidebarProps {
    domainPick: Domain | "All";
    onDomainChange: (domain: Domain | "All") => void;
    minDownloads: number;
    onMinDownloadsChange: (min: number) => void;
    licenseTypes: LicenseType[];
    onLicenseTypesChange: (types: LicenseType[]) => void;
    commercialAllowed: boolean | null;
    onCommercialAllowedChange: (allowed: boolean | null) => void;
    includeTags: string[];
    onIncludeTagsChange: (tags: string[]) => void;
    excludeTags: string[];
    onExcludeTagsChange: (tags: string[]) => void;
    favoritesOnly: boolean;
    onFavoritesOnlyChange: (enabled: boolean) => void;
    hideNSFW: boolean;
    onHideNSFWChange: (enabled: boolean) => void;
    onClearFilters: () => void;
    theme: "light" | "dark";
}

export function FiltersSidebar({
    domainPick,
    onDomainChange,
    minDownloads,
    onMinDownloadsChange,
    licenseTypes,
    onLicenseTypesChange,
    commercialAllowed,
    onCommercialAllowedChange,
    includeTags,
    onIncludeTagsChange,
    excludeTags,
    onExcludeTagsChange,
    onClearFilters,
    favoritesOnly,
    onFavoritesOnlyChange,
    hideNSFW,
    onHideNSFWChange,
    theme
}: FiltersSidebarProps) {
    const { t } = useTranslation();
    // Vision is kept for legacy data but hidden here (see SELECTABLE_DOMAINS).
    const DOMAINS: (Domain | "All")[] = ["All", ...SELECTABLE_DOMAINS];

    // Styling based on theme
    const bgCard = "border-border bg-bg-card";
    const bgInput = "border-border bg-bg-input text-text placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:ring-accent";

    return (
        <aside className="w-full lg:w-72 flex-shrink-0 lg:sticky lg:top-[calc(var(--titlebar-h)_+_4rem)] lg:max-h-[calc(100vh-100px)] lg:self-start overflow-y-auto">
            <div className={`rounded-2xl border p-4 ${bgCard}`}>
                <div className="text-lg font-semibold mb-4 text-center">{t('filters.title')}</div>

                {/* Favorites Filter */}
                <div className="mb-4">
                    <div
                        onClick={() => onFavoritesOnlyChange(!favoritesOnly)}
                        className="flex items-center gap-3 cursor-pointer select-none group"
                    >
                        <RoundCheckbox
                            checked={favoritesOnly} ariaLabel={t('filters.favoritesOnly')}
                            onChange={onFavoritesOnlyChange}
                        />
                        <span className="text-sm font-medium text-text transition-colors">
                            {t('filters.favoritesOnly')}
                        </span>
                    </div>
                </div>

                {/* Hide NSFW Filter */}
                <div className="mb-4">
                    <div
                        onClick={() => onHideNSFWChange(!hideNSFW)}
                        className="flex items-center gap-3 cursor-pointer select-none group"
                    >
                        <RoundCheckbox
                            checked={hideNSFW} ariaLabel={t('filters.hideNSFW')}
                            onChange={onHideNSFWChange}
                        />
                        <span className="text-sm font-medium text-text transition-colors">
                            {t('filters.hideNSFW')}
                        </span>
                    </div>
                </div>

                {/* Domain Filter */}
                <div className="mb-4">
                    <label className="block text-sm font-medium mb-2 text-text">{t('filters.domain')}</label>
                    <ThemedSelect
                        ariaLabel={t('filters.domain')}
                        value={domainPick as any}
                        onChange={(v: any) => onDomainChange(v)}
                        options={DOMAINS.map(domain => ({ value: domain, label: t(`domains.${domain}`, { defaultValue: domain }) }))}
                    />
                </div>
                {/* Downloads Filter */}
                <div className="mb-4">
                    <label className="block text-sm font-medium mb-2 text-text">{t('filters.minDownloads')}</label>
                    <input
                        type="number"
                        value={minDownloads}
                        min={0}
                        onChange={e => onMinDownloadsChange(Math.max(0, Number(e.target.value) || 0))}
                        className={`w-full rounded-xl border ${bgInput} px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`}
                        placeholder="0"
                    />
                </div>

                {/* License Type Filter */}
                <div className="mb-4">
                    <label className="block text-sm font-medium mb-2 text-text">{t('filters.licenseType')}</label>
                    <ThemedSelect
                        value={licenseTypes.length === 1 ? (licenseTypes[0] as string) : ""}
                        onChange={(v) => onLicenseTypesChange(v ? [v as any] : [])}
                        options={[
                            { value: "", label: t('filters.allLicenses') },
                            ...LICENSE_TYPES.map(type => ({ value: type, label: t(`licenses.${type}`, { defaultValue: type }) })),
                        ]}
                        ariaLabel={t('filters.licenseType')}
                    />
                </div>

                {/* Commercial Use Filter */}
                <div className="mb-4">
                    <label className="block text-sm font-medium mb-2 text-text">{t('filters.commercialUse')}</label>
                    <ThemedSelect
                        value={commercialAllowed === null ? "" : commercialAllowed.toString()}
                        onChange={(v) => onCommercialAllowedChange(v === "" ? null : v === "true")}
                        options={[
                            { value: "", label: t('common.all') },
                            { value: "true", label: t('filters.allowed') },
                            { value: "false", label: t('filters.notAllowed') }
                        ]}
                        ariaLabel={t('filters.commercialUse')}
                    />
                </div>

                {/* Tags Filter */}
                <div className="mb-4">
                    <label className="block text-sm font-medium mb-2 text-text">{t('filters.includeTags')}</label>
                    <TagInput
                        value={includeTags}
                        onChange={onIncludeTagsChange}
                        aria-label={t('filters.includeTags')}
                        placeholder={t('filters.includeTagsPlaceholder', { defaultValue: 'e.g. transformers, diffusion' })}
                        className={`w-full rounded-xl border ${bgInput} px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 ${theme === 'dark' ? 'text-white' : 'text-gray-900'}`}
                    />
                </div>

                <div className="mb-4">
                    <label className="block text-sm font-medium mb-2 text-text">{t('filters.excludeTags')}</label>
                    <TagInput
                        value={excludeTags}
                        onChange={onExcludeTagsChange}
                        aria-label={t('filters.excludeTags')}
                        placeholder={t('filters.excludeTagsPlaceholder', { defaultValue: 'e.g. deprecated, beta' })}
                        className={`w-full rounded-xl border ${bgInput} px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-accent text-text`}
                    />
                </div>

                {/* Clear Filters Button */}
                <button
                    onClick={onClearFilters}
                    className={`w-full rounded-xl px-4 py-2 text-sm font-medium transition-colors ${bgInput} hover:bg-bg/10`}
                >
                    {t('filters.clearFilters')}
                </button>
            </div>
        </aside>
    );
}
