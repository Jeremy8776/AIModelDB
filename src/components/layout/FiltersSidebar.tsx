/** Filters of the Models tab. What each filter means is decided in utils/filterLogic. */
import { useTranslation } from 'react-i18next';
import { hasActiveFilters } from '../../hooks/useUIState';
import { Domain, SELECTABLE_DOMAINS } from '../../types';
import type { SidebarFilters } from '../../utils/filterLogic';
import { MEMORY_CHOICES } from '../../utils/memoryFit';
import { shortCount } from '../../utils/modelNumbers';
import { TagInput } from '../TagInput';
import { FilterCheckbox, FilterField, FilterPanel, FilterSelect } from './FilterPanel';

const LICENSE_TYPES = ['OSI', 'Copyleft', 'Non-Commercial', 'Proprietary', 'Custom'] as const;
const CONTEXT_CHOICES = [32_000, 128_000, 200_000, 1_000_000];
/** US dollars per 1M tokens. */
const PRICE_CHOICES = [0, 0.5, 1, 2, 5, 10, 20];
const SIZE_CHOICES = [1e9, 4e9, 8e9, 14e9, 32e9, 70e9, 120e9];

export interface FiltersSidebarProps {
    filters: Required<SidebarFilters>;
    onChange: (changes: Partial<SidebarFilters>) => void;
    onClear: () => void;
    /** The memory of the user's graphics card or Mac, in GB. Null: not set. */
    memoryGb: number | null;
    onMemoryChange: (memoryGb: number | null) => void;
}

export function FiltersSidebar({ filters, onChange, onClear, memoryGb, onMemoryChange }: FiltersSidebarProps) {
    const { t } = useTranslation();
    const inputClass = 'w-full rounded-xl border border-border bg-bg-input px-3 py-2 text-sm text-text placeholder:text-text-secondary focus:outline-none focus:ring-2 focus:ring-accent';
    const any = { value: '', label: t('filters.any', { defaultValue: 'Any' }) };
    const numberOrNull = (value: string) => (value === '' ? null : Number(value));
    // Vision is kept for legacy data but hidden here (see SELECTABLE_DOMAINS).
    const domains: (Domain | 'All')[] = ['All', ...SELECTABLE_DOMAINS];

    return (
        <FilterPanel hasFilters={hasActiveFilters(filters)} onClear={onClear}>
            <FilterCheckbox label={t('filters.favoritesOnly')} checked={filters.favoritesOnly} onChange={favoritesOnly => onChange({ favoritesOnly })} />
            <FilterCheckbox label={t('filters.hideNSFW')} checked={filters.hideNSFW} onChange={hideNSFW => onChange({ hideNSFW })} />
            <FilterCheckbox
                label={t('filters.openWeights', { defaultValue: 'Open weights' })}
                checked={filters.openWeightsOnly}
                onChange={openWeightsOnly => onChange({ openWeightsOnly })}
            />
            <FilterCheckbox
                label={t('filters.toolUse', { defaultValue: 'Tool use' })}
                checked={filters.toolsOnly}
                onChange={toolsOnly => onChange({ toolsOnly })}
            />
            <FilterSelect
                label={t('filters.domain')}
                value={filters.domainPick}
                onChange={v => onChange({ domainPick: v as Domain | 'All' })}
                options={domains.map(domain => ({ value: domain, label: t(`domains.${domain}`, { defaultValue: domain }) }))}
            />
            <FilterSelect
                label={t('filters.minContext', { defaultValue: 'Context window' })}
                value={String(filters.minContext ?? '')}
                onChange={v => onChange({ minContext: numberOrNull(v) })}
                options={[any, ...CONTEXT_CHOICES.map(tokens => ({
                    value: String(tokens),
                    label: t('filters.atLeast', { defaultValue: '{{value}} or more', value: shortCount(tokens) }),
                }))]}
            />
            <FilterSelect
                label={t('filters.maxPrice', { defaultValue: 'Price per 1M tokens' })}
                value={String(filters.maxPrice ?? '')}
                onChange={v => onChange({ maxPrice: numberOrNull(v) })}
                options={[any, ...PRICE_CHOICES.map(price => ({
                    value: String(price),
                    label: price === 0
                        ? t('comparison.free', { defaultValue: 'Free' })
                        : t('filters.atMost', { defaultValue: 'Up to {{value}}', value: `US$${price}` }),
                }))]}
                note={filters.maxPrice ? t('filters.priceNote', { defaultValue: 'A mix of 3 parts input and 1 part output.' }) : undefined}
            />
            <FilterSelect
                label={t('filters.maxSize', { defaultValue: 'Size (parameters)' })}
                value={String(filters.maxParameters ?? '')}
                onChange={v => onChange({ maxParameters: numberOrNull(v) })}
                options={[any, ...SIZE_CHOICES.map(size => ({
                    value: String(size),
                    label: t('filters.atMost', { defaultValue: 'Up to {{value}}', value: shortCount(size) }),
                }))]}
            />
            <FilterSelect
                label={t('filters.myMemory', { defaultValue: 'My graphics memory' })}
                value={String(memoryGb ?? '')}
                onChange={v => {
                    onMemoryChange(numberOrNull(v));
                    if (filters.fitsMemoryGb) onChange({ fitsMemoryGb: numberOrNull(v) });
                }}
                options={[
                    { value: '', label: t('filters.memoryNotSet', { defaultValue: 'Not set' }) },
                    ...MEMORY_CHOICES.map(size => ({ value: String(size), label: `${size} GB` })),
                ]}
                note={memoryGb
                    ? t('filters.memoryNote', { defaultValue: 'Each open model shows if it should fit. This is an estimate, and it does not say how fast the model runs.' })
                    : t('filters.memoryHelp', { defaultValue: 'Set it to see which open models should fit. On a Mac, use the total memory.' })}
            />
            {memoryGb !== null && (
                <FilterCheckbox
                    label={t('filters.fitsOnly', { defaultValue: 'Only models that fit' })}
                    checked={filters.fitsMemoryGb !== null}
                    onChange={checked => onChange({ fitsMemoryGb: checked ? memoryGb : null })}
                />
            )}
            <FilterField label={t('filters.minDownloads')}>
                <input
                    type="number"
                    aria-label={t('filters.minDownloads')}
                    value={filters.minDownloads}
                    min={0}
                    onChange={e => onChange({ minDownloads: Math.max(0, Number(e.target.value) || 0) })}
                    className={inputClass}
                    placeholder="0"
                />
            </FilterField>
            <FilterSelect
                label={t('filters.licenseType')}
                value={filters.licenseTypes.length === 1 ? filters.licenseTypes[0] : ''}
                onChange={v => onChange({ licenseTypes: v ? [v as typeof LICENSE_TYPES[number]] : [] })}
                options={[
                    { value: '', label: t('filters.allLicenses') },
                    ...LICENSE_TYPES.map(type => ({ value: type, label: t(`licenses.${type}`, { defaultValue: type }) })),
                ]}
            />
            <FilterSelect
                label={t('filters.commercialUse')}
                value={filters.commercialAllowed === null ? '' : String(filters.commercialAllowed)}
                onChange={v => onChange({ commercialAllowed: v === '' ? null : v === 'true' })}
                options={[
                    { value: '', label: t('common.all') },
                    { value: 'true', label: t('filters.allowed') },
                    { value: 'false', label: t('filters.notAllowed') },
                ]}
            />
            <FilterField label={t('filters.includeTags')}>
                <TagInput
                    value={filters.includeTags}
                    onChange={includeTags => onChange({ includeTags })}
                    aria-label={t('filters.includeTags')}
                    placeholder={t('filters.includeTagsPlaceholder', { defaultValue: 'e.g. transformers, diffusion' })}
                    className={inputClass}
                />
            </FilterField>
            <FilterField label={t('filters.excludeTags')}>
                <TagInput
                    value={filters.excludeTags}
                    onChange={excludeTags => onChange({ excludeTags })}
                    aria-label={t('filters.excludeTags')}
                    placeholder={t('filters.excludeTagsPlaceholder', { defaultValue: 'e.g. deprecated, beta' })}
                    className={inputClass}
                />
            </FilterField>
        </FilterPanel>
    );
}
