/**
 * What a model can do, read from its tags.
 *
 * Sources spell the same ability in several ways (Hugging Face says "tool-use" and
 * "function-calling", Ollama says "tools"). This is the one place that knows the spellings.
 * A model without the tag is "not known to", never "cannot".
 */
import type { Model } from '../types';

export type ModelCapability = 'tools' | 'reasoning' | 'structured';

/** The first spelling is the one this app writes. */
const SPELLINGS: Record<ModelCapability, string[]> = {
    tools: ['tool-calling', 'tools', 'tool-use', 'tool_use', 'function-calling', 'function_calling'],
    reasoning: ['reasoning', 'thinking'],
    structured: ['structured-output', 'structured-outputs', 'structured_outputs', 'json-mode'],
};

export const MODEL_CAPABILITIES = Object.keys(SPELLINGS) as ModelCapability[];

export const capabilityTag = (capability: ModelCapability): string => SPELLINGS[capability][0];

export function hasCapability(model: Pick<Model, 'tags'>, capability: ModelCapability): boolean {
    return (model.tags ?? []).some(tag => SPELLINGS[capability].includes(String(tag).toLowerCase()));
}

export const capabilitiesOf = (model: Pick<Model, 'tags'>): ModelCapability[] =>
    MODEL_CAPABILITIES.filter(capability => hasCapability(model, capability));

/** Every spelling of the same ability, or the tag itself. "tag:tools" then finds all of them. */
export function sameTags(tag: string): string[] {
    return Object.values(SPELLINGS).find(spellings => spellings.includes(tag)) ?? [tag];
}
