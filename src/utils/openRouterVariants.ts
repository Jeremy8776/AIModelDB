/**
 * OpenRouter lists some models again as "vendor/model:free", ":batch" or ":tee".
 * These are ways to buy one model, not models of their own, so the app keeps one
 * record and stores each variant as an extra price line.
 *
 * Only these three are folded. Any other suffix stays a separate record, because it
 * may stand for something that behaves differently.
 */
const VARIANT = /:(free|batch|tee)$/i;
const VARIANT_LABEL = /\s*\((free|batch|tee)\)\s*$/i;
const PAGE = /^https?:\/\/openrouter\.ai\//i;

/** "openrouter:z-ai/glm-5.3:free" -> "openrouter:z-ai/glm-5.3". Null for any other id. */
export const baseOfVariantId = (id: string): string | null =>
    id.startsWith('openrouter:') && VARIANT.test(id) ? id.replace(VARIANT, '') : null;

/** "Z.ai: GLM 5.3 (free)" -> "Z.ai: GLM 5.3". */
export const withoutVariantLabel = (name: string): string => name.replace(VARIANT_LABEL, '');

/** The OpenRouter model page a price belongs to, the same for a model and its variants. */
export function openRouterPage(url?: string | null): { page: string; isVariant: boolean } | null {
    if (!url || !PAGE.test(url)) return null;
    return { page: url.replace(VARIANT, '').toLowerCase(), isVariant: VARIANT.test(url) };
}
