/**
 * Does a model fit in the user's memory? A rough estimate from the number of weights.
 *
 * It says nothing about speed. Chat models are counted at 4 bits per weight, the usual download
 * for local use. Everything else is counted at 16 bits, because 4-bit copies are rare there.
 * shortcut: no file sizes, so a model that only comes in another precision is off by that
 * factor; upgrade when a source gives the size of each download.
 */
import { isLanguageDomain, type Model } from '../types';
import { parameterCount } from './modelNumbers';

export type MemoryFit = 'fits' | 'tight' | 'too-big';

/** 4-bit files also hold some weights at higher precision, and the model needs room to work in. */
const BYTES_PER_WEIGHT = { four: 0.65, sixteen: 2.1 };
const WORKING_ROOM_GB = 1;
const COMFORTABLE = 0.9;

export const MEMORY_CHOICES = [4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 256, 512];

/** Null for a model without open weights or without a known size, and for add-ons such as a LoRA. */
export function memoryNeededGb(model: Model): number | null {
    if (model.hosting?.weights_available !== true || model.domain === 'LoRA') return null;
    const weights = parameterCount(model);
    if (!weights) return null;
    const bytes = isLanguageDomain(model.domain) ? BYTES_PER_WEIGHT.four : BYTES_PER_WEIGHT.sixteen;
    return (weights * bytes) / 1e9 + WORKING_ROOM_GB;
}

export const usesFourBit = (model: Model): boolean => isLanguageDomain(model.domain);

export function memoryFit(model: Model, memoryGb: number | null | undefined): MemoryFit | null {
    const needed = memoryGb ? memoryNeededGb(model) : null;
    if (needed === null || !memoryGb) return null;
    if (needed > memoryGb) return 'too-big';
    return needed <= memoryGb * COMFORTABLE ? 'fits' : 'tight';
}
