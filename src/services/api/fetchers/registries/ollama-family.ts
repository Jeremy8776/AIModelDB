/**
 * Who made an Ollama model, and under which licence. Ollama names neither in a field of its own.
 *
 * - Maker: from the library name. Only families whose maker is certain are listed. Any other
 *   model says "Unknown", because a wrong one would join it to another company's record.
 * - Licence: from the first words of the licence file, which the page of each variant shows.
 */
import type { LicenseInfo } from '../../../../types';
import { licenseInfoFrom, UNKNOWN_LICENSE } from '../../utils/license-utils';

/**
 * Each pattern covers the whole name, so that "llama3-gradient" or "mistral-openorca", which
 * others built on those models, do not count as Meta's or Mistral's.
 * shortcut: a hand-kept table. Add a line when a new family shows up without a maker.
 */
const MAKERS: [RegExp, string][] = [
    [/^(llama(2|3(\.\d)?|4)(-vision)?|llama-guard\d?|codellama|muse-glimmer.*)$/, 'Meta'],
    [/^(code|embedding|function|med|shield|translate)?gemma.*$/, 'Google'],
    [/^(qwen.*|codeqwen|qwq)$/, 'Qwen'],
    [/^(mistral|mistral-(small|medium|large|nemo|\d).*|mixtral|codestral|devstral.*|magistral|mathstral|ministral.*)$/, 'Mistral AI'],
    [/^deepseek-.*$/, 'DeepSeek'],
    [/^(phi[\d.]*(-mini)?(-reasoning)?|orca2|wizardlm2)$/, 'Microsoft'],
    [/^granite.*$/, 'IBM'],
    [/^(command-.*|aya(-expanse)?|north-mini.*)$/, 'Cohere'],
    [/^gpt-oss.*$/, 'OpenAI'],
    [/^(glm.*|codegeex4)$/, 'Z.ai'],
    [/^kimi-.*$/, 'Moonshot AI'],
    [/^minimax-.*$/, 'MiniMax'],
    [/^(nemotron.*|llama3-chatqa)$/, 'NVIDIA'],
    [/^(lfm.*|d1(-omni)?)$/, 'Liquid AI'],
    [/^(olmo.*|molmo.*|tulu3)$/, 'Allen Institute for AI'],
    [/^exaone.*$/, 'LG AI Research'],
    [/^falcon\d?$/, 'TII'],
    [/^smollm\d?$/, 'Hugging Face'],
    [/^starcoder\d?$/, 'BigCode'],
    [/^stable(-code|-beluga|lm.*)$/, 'Stability AI'],
    [/^snowflake-.*$/, 'Snowflake'],
    [/^nomic-.*$/, 'Nomic AI'],
    [/^mxbai-.*$/, 'Mixedbread AI'],
    [/^bge-.*$/, 'BAAI'],
    [/^hy\d.*$/, 'Tencent'],
    [/^mimo-.*$/, 'Xiaomi'],
    [/^minicpm-.*$/, 'OpenBMB'],
    [/^internlm\d?$/, 'InternLM'],
    [/^yi(-coder)?$/, '01.AI'],
    [/^solar(-pro)?$/, 'Upstage'],
    [/^(hermes3|nous-hermes.*)$/, 'Nous Research'],
    [/^dbrx$/, 'Databricks'],
    [/^laguna-.*$/, 'Poolside'],
    [/^cogito.*$/, 'Deep Cogito'],
    [/^clef.*$/, 'Cloudflare'],
    [/^inkling-.*$/, 'Thinking Machines'],
    [/^(pplx-.*|r1-1776)$/, 'Perplexity'],
    [/^(nimble.*|bespoke-.*)$/, 'Bespoke Labs'],
    [/^reader-lm$/, 'Jina AI'],
    [/^tev1$/, 'Together AI'],
    [/^firefunction-.*$/, 'Fireworks AI'],
    [/^llama3-groq-.*$/, 'Groq'],
    [/^(all-minilm|paraphrase-multilingual)$/, 'Sentence Transformers'],
    [/^(athene-v2|nexusraven|starling-lm)$/, 'Nexusflow'],
    [/^autotrust-.*$/, 'AutoTrust'],
    [/^beam$/, 'Reflection'],
    [/^bonsai-.*$/, 'Prism ML'],
    [/^(d3|d3\.1-nano)$/, 'vLLM Semantic Router'],
    [/^(deepcoder|deepscaler)$/, 'Agentica'],
    [/^(mega|tiny)?dolphin.*$/, 'Eric Hartford'],
    [/^samantha-mistral$/, 'Eric Hartford'],
    [/^duckdb-nsql$/, 'MotherDuck'],
    [/^(ergo|mistrallite)$/, 'Amazon'],
    [/^flint.*$/, 'Recursive'],
    [/^kev$/, 'Jared Palmer'],
    [/^laya$/, 'Convai Innovations'],
    [/^llama3-gradient$/, 'Gradient'],
    [/^llama-pro$/, 'Tencent ARC'],
    [/^llava-(llama3|phi3)$/, 'XTuner'],
    [/^magicoder$/, 'iSE UIUC'],
    [/^marco-o1$/, 'Alibaba'],
    [/^meditron$/, 'EPFL'],
    [/^moondream$/, 'Moondream'],
    [/^neural-chat$/, 'Intel'],
    [/^(notus|notux)$/, 'Argilla'],
    [/^nuextract$/, 'NuMind'],
    [/^openchat$/, 'OpenChat'],
    [/^openhermes$/, 'Teknium'],
    [/^phind-codellama$/, 'Phind'],
    [/^phonon$/, 'Gradium'],
    [/^ripple-.*$/, 'Ricursive Intelligence'],
    [/^rnj-.*$/, 'Essential AI'],
    [/^sailor2$/, 'Sea AI Lab'],
    [/^sqlcoder$/, 'Defog'],
    [/^strands-.*$/, 'Strands Agents'],
    [/^tinyllama$/, 'TinyLlama'],
    [/^vicuna$/, 'LMSYS'],
    [/^(wizardlm|wizardcoder|wizard-math)$/, 'WizardLM'],
    [/^yarn-.*$/, 'Nous Research'],
    [/^zephyr$/, 'Hugging Face H4'],
];

/** The maker of a library model. "Unknown" when the table does not know it: a record needs a provider. */
export const ollamaMaker = (name: string): string =>
    MAKERS.find(([pattern]) => pattern.test(name.toLowerCase()))?.[1] ?? 'Unknown';

/** Opening words of the licence files that Ollama shows, and the name the licence table uses. */
const LICENSE_OPENINGS: [RegExp, (match: RegExpMatchArray) => string][] = [
    [/^apache license,? version 2\.0/i, () => 'Apache-2.0'],
    [/^(microsoft\. copyright \(c\) microsoft corporation\. )?mit license\b/i, () => 'MIT'],
    [/^(?:meta )?llama ([\d.]+) community license agreement/i, match => `llama${match[1]}`],
    [/^gemma terms of use/i, () => 'Gemma'],
    [/^(license text )?lfm open license v1\.0/i, () => 'LFM Open License 1.0'],
    [/^openmdw license agreement, version 1\.1/i, () => 'OpenMDW-1.1'],
    [/^deepseek license agreement/i, () => 'DeepSeek Model License'],
    [/^nvidia open model license agreement/i, () => 'NVIDIA Open Model License'],
    [/^mistral 5 ecosystem open-weight license/i, () => 'Mistral 5 Ecosystem Open-Weight License'],
    [/^bigcode open ?rail-m/i, () => 'BigCode OpenRAIL-M'],
    [/^creative commons attribution-noncommercial 4\.0/i, () => 'CC-BY-NC-4.0'],
    // Any other file that opens with its own name: "EXAONE AI Model License Agreement 1.1 - NC".
    [/^(?!licen[cs]e|notice|version)([a-z0-9][\w .,&-]{2,60}? (?:licen[cs]e(?: agreement)?|terms of use)(?: [\d.]+ - nc)?)(?![\w])/i, match => match[1]],
];

/** The licence from the files of the default variant. Unknown when none opens with a licence name. */
export function ollamaLicense(files: string[]): LicenseInfo {
    for (const file of files) {
        const text = file.replace(/[#*\s]+/g, ' ').trim();
        for (const [opening, nameOf] of LICENSE_OPENINGS) {
            const match = text.match(opening);
            if (match) return licenseInfoFrom(nameOf(match));
        }
    }
    return UNKNOWN_LICENSE;
}
