/** The words for facts that the table, the detail panel and the comparison all show. */
import type { TFunction } from 'i18next';
import type { Model } from '../types';
import { fmtDate } from '../utils/format';
import type { MemoryFit } from '../utils/memoryFit';
import type { ModelCapability } from '../utils/modelCapabilities';
import { contextTokens, parameterCount, shortCount } from '../utils/modelNumbers';
import { isRetired, type Retirement } from '../utils/retirement';

export const fitLabel = (fit: MemoryFit, t: TFunction): string => ({
    fits: t('memoryFit.fits', { defaultValue: 'Fits' }),
    tight: t('memoryFit.tight', { defaultValue: 'Tight fit' }),
    'too-big': t('memoryFit.tooBig', { defaultValue: 'Too big' }),
}[fit]);

/** Text colours that are readable on the light and the dark themes. */
export const FIT_COLOR: Record<MemoryFit, string> = {
    fits: 'text-green-700 dark:text-green-400 bg-green-500/10',
    tight: 'text-amber-700 dark:text-amber-400 bg-amber-500/10',
    'too-big': 'text-red-700 dark:text-red-400 bg-red-500/10',
};

export const capabilityLabel = (capability: ModelCapability, t: TFunction): string => ({
    tools: t('capabilities.tools', { defaultValue: 'Tool use' }),
    reasoning: t('capabilities.reasoning', { defaultValue: 'Reasoning' }),
    structured: t('capabilities.structured', { defaultValue: 'Structured output' }),
}[capability]);

/** "Retires on 30/03/2027", or "Retired on ..." once the day has come. */
export const retirementText = (entry: Retirement, t: TFunction): string => (isRetired(entry)
    ? t('retirement.retiredOn', { defaultValue: 'Retired on {{date}}', date: fmtDate(entry.date) })
    : t('retirement.retiresOn', { defaultValue: 'Retires on {{date}}', date: fmtDate(entry.date) }));

/** "131K context · 70B". Empty when neither is known. */
export function sizeLine(model: Model, t: TFunction): string {
    const context = contextTokens(model);
    const size = parameterCount(model);
    return [
        context && t('table.contextShort', { defaultValue: '{{value}} context', value: shortCount(context) }),
        size && shortCount(size),
    ].filter(Boolean).join(' · ');
}
