/**
 * Domain classification: the one place that decides which Domain a model gets.
 *
 * Rules that every fetcher shares:
 * - "Multimodal" is a general-purpose model that also takes images, audio or
 *   video (GPT-4o, Claude, Gemini). "VLM" is only for dedicated vision-language
 *   models (LLaVA, Pixtral, Qwen-VL). Image input alone does not make a VLM.
 * - "Decision" is a model whose output is a decision, action or prediction, not
 *   content: reinforcement learning, robot policies, tabular and time-series
 *   predictors, recommenders, guard / moderation classifiers, and language models
 *   built to pick an answer (tag "decision-model", OpenRouter output "decisions").
 * - "Classifier" puts a label, box or mask on its input: text, token and image classifiers,
 *   detectors, segmentation (ResNet, YOLO). Guard and moderation models stay "Decision".
 * - "Embedding" turns its input into a vector, or ranks texts against a query (rerankers).
 * - A task the source states for the model wins over every tag. Then exact task tags, then
 *   substring guesses.
 */

import { Domain } from '../../../types';

/** Model families built as vision-language models (image + text in, text out). */
const VLM_NAME_PATTERN =
    /(\bvlm\b|llava|bakllava|moondream|pixtral|paligemma|florence|internvl|cogvlm|cogagent|minicpm-?v|smolvlm|idefics|blip|kosmos|molmo|qwen[\w.]*-?vl|-vl\b|-vl-|\bvl\d|vision)/;

/**
 * General-purpose families known to take non-text input. Used only where the
 * source gives no capability data (bare OpenAI-style `/models` lists).
 * shortcut: a hand-kept list, replace it when those sources expose modalities.
 */
const MULTIMODAL_NAME_PATTERN =
    /(multimodal|multi-modal|\bomni\b|-omni|gpt-4o|gpt-4\.1|gpt-5|gemini|claude-(3|4|opus|sonnet|haiku)|llama-?4|gemma-?3n?\b|phi-[34](\.5)?-multimodal|nova-(lite|pro|premier)|any-to-any)/;

const DECISION_NAME_PATTERN =
    /(\bdecisions?\b|\bdecider\b|decision-?transformer|reinforcement|\brl-|-rl\b|\bppo\b|\bdqn\b|\bsac-|openvla|\bvla\b|robot|\bpolicy\b|tabular|tabpfn|xgboost|lightgbm|catboost|forecast|timesfm|chronos|time-?series|recommend|shieldgemma|guard\b|content-safety|moderation|classifier)/;

/** Models that judge whether content is safe. */
const GUARD_NAME_PATTERN = /(shieldgemma|guard\b|guardian|content-safety|moderation|jailbreak|prompt-injection)/;

const MULTIMODAL_TASKS = new Set(['any-to-any', 'audio-text-to-text', 'multimodal']);
const VLM_TASKS = new Set([
    'image-text-to-text', 'visual-question-answering', 'document-question-answering',
    'video-text-to-text', 'image-to-text', 'vlm',
]);
const DECISION_TASKS = new Set([
    'reinforcement-learning', 'robotics', 'tabular-classification', 'tabular-regression',
    'time-series-forecasting', 'decision-transformer', 'decision-model', 'recommender-system', 'recommendation',
]);

export function isDedicatedVlmName(name: string): boolean {
    return VLM_NAME_PATTERN.test((name || '').toLowerCase());
}

export function isMultimodalName(name: string): boolean {
    return MULTIMODAL_NAME_PATTERN.test((name || '').toLowerCase());
}

export function isDecisionName(name: string): boolean {
    return DECISION_NAME_PATTERN.test((name || '').toLowerCase());
}

/**
 * Domain for a language model that is known to accept image input.
 * A dedicated vision-language family is a VLM. Anything else is Multimodal.
 * Pass `extraModalities` when it also takes audio or video: that is always
 * Multimodal.
 */
export function classifyImageInput(name: string, extraModalities = false): Domain {
    if (extraModalities) return 'Multimodal';
    return isDedicatedVlmName(name) ? 'VLM' : 'Multimodal';
}

const VISION_TAG = /\b(vision|image|object-detection|pose-detection|segmentation)\b/;
const TEXT_TAG = /\b(text-generation|conversational|chat|llm|instruct)\b/;

/**
 * True for a computer vision model that takes no text (a classifier, a detector), as far as
 * its tags and name say. Such a model has no context window. When in doubt: false.
 */
export function isVisionOnly(name: string, tags: string[] = []): boolean {
    const normal = tags.map(tag => String(tag).toLowerCase().replace(/^task:/, '').replace(/[\s_]+/g, '-'));
    if (!normal.some(tag => VISION_TAG.test(tag))) return false;
    if (normal.some(tag => VLM_TASKS.has(tag) || MULTIMODAL_TASKS.has(tag) || TEXT_TAG.test(tag))) return false;
    // "Vision Transformer" (ViT) is a classifier, whatever VLM_NAME_PATTERN makes of the word.
    return !isDedicatedVlmName((name || '').replace(/vision[\s_-]*transformers?/gi, ''));
}

const LANGUAGE_TASKS = new Set(['text-generation', 'text2text-generation', 'translation', 'summarization', 'conversational']);
const IMAGE_VIDEO_TASKS: Record<string, Domain> = {
    'text-to-image': 'ImageGen', 'image-to-image': 'ImageGen', 'unconditional-image-generation': 'ImageGen',
    'text-to-video': 'VideoGen', 'image-to-video': 'VideoGen', 'video-to-video': 'VideoGen', 'image-text-to-video': 'VideoGen',
};
const DOMAIN_BY_TASK: Record<string, Domain> = {
    'automatic-speech-recognition': 'ASR',
    'text-to-speech': 'TTS',
    'text-to-audio': 'Audio', 'audio-to-audio': 'Audio', 'voice-activity-detection': 'Audio',
    'text-to-3d': '3D', 'image-to-3d': '3D',
    'feature-extraction': 'Embedding', 'sentence-similarity': 'Embedding', 'image-feature-extraction': 'Embedding',
    'text-ranking': 'Embedding', 'visual-document-retrieval': 'Embedding',
    'text-classification': 'Classifier', 'token-classification': 'Classifier', 'zero-shot-classification': 'Classifier',
    'image-classification': 'Classifier', 'zero-shot-image-classification': 'Classifier', 'audio-classification': 'Classifier',
    'video-classification': 'Classifier', 'object-detection': 'Classifier', 'zero-shot-object-detection': 'Classifier',
    'image-segmentation': 'Classifier', 'mask-generation': 'Classifier', 'keypoint-detection': 'Classifier', 'depth-estimation': 'Classifier',
};

/** Image tools that share a task with other models, by what their tags say. */
function imageToolFromTags(tags: string[]): Domain | null {
    const text = tags.join(' ');
    if (/(background|bg)[-_ ]?(removal|remove|remover)|matting|\brembg\b/.test(text)) return 'BackgroundRemoval';
    return /upscal|super-?resolution/.test(text) ? 'Upscaler' : null;
}

/**
 * The domain for the one task a source states for a model (the Hugging Face `pipeline_tag`).
 * The tags only settle what the task leaves open. Null for a task that fits no domain.
 */
export function domainFromTask(task: string | null | undefined, name: string, tags: string[] = []): Domain | null {
    const wanted = (task || '').toLowerCase();
    if (!wanted) return null;
    const list = tags.map(tag => String(tag).toLowerCase());
    if (list.includes('decision-model') || DECISION_TASKS.has(wanted)) return 'Decision';
    if (MULTIMODAL_TASKS.has(wanted)) return 'Multimodal';
    if (VLM_TASKS.has(wanted)) return list.some(tag => MULTIMODAL_TASKS.has(tag)) ? 'Multimodal' : 'VLM';
    if (LANGUAGE_TASKS.has(wanted)) {
        if (list.some(tag => MULTIMODAL_TASKS.has(tag))) return 'Multimodal';
        return list.some(tag => VLM_TASKS.has(tag)) ? 'VLM' : 'LLM';
    }
    if (wanted in IMAGE_VIDEO_TASKS) return list.includes('lora') ? 'LoRA' : imageToolFromTags(list) ?? IMAGE_VIDEO_TASKS[wanted];
    if (wanted === 'image-segmentation') return imageToolFromTags(list) ?? 'Classifier';
    if (/classification$/.test(wanted) && GUARD_NAME_PATTERN.test(name.toLowerCase())) return 'Decision';
    return DOMAIN_BY_TASK[wanted] ?? null;
}

/** Exact-match task tags, with an optional `task:` prefix stripped. */
function domainFromExactTags(tags: string[]): Domain | null {
    const set = new Set(tags.map(t => String(t).toLowerCase().replace(/^task:/, '')));
    const has = (wanted: Set<string>) => Array.from(wanted).some(t => set.has(t));
    if (has(DECISION_TASKS)) return 'Decision';
    if (has(MULTIMODAL_TASKS)) return 'Multimodal';
    if (has(VLM_TASKS)) return 'VLM';
    return null;
}

/**
 * Determine model domain from tags
 */
export function determineDomain(tags: string[]): Domain {
    const exact = domainFromExactTags(tags || []);
    if (exact) return exact;

    // "base_model:finetune:..." and "dataset:..." name other things, not this model.
    const tagStr = (tags || []).filter(tag => !String(tag).includes(':') || String(tag).startsWith('task:')).join(' ').toLowerCase();

    if (tagStr.includes('text-to-image') || tagStr.includes('diffusion') || tagStr.includes('stable-diffusion')) {
        return 'ImageGen';
    } else if (tagStr.includes('multimodal') || tagStr.includes('omni')) {
        return 'Multimodal';
    } else if (tagStr.includes('text-generation') || tagStr.includes('llm') || tagStr.includes('gpt') || tagStr.includes('chat')) {
        return 'LLM';
    } else if (tagStr.includes('vision') || tagStr.includes('vlm')) {
        return 'VLM';
    } else if (tagStr.includes('lora') || tagStr.includes('peft') || tagStr.includes('adapter')) {
        return 'LoRA';
    } else if (tagStr.includes('fine-tune') || tagStr.includes('finetune') || tagStr.includes('fine tuning') || tagStr.includes('fine-tuned') || tagStr.includes('sft')) {
        return 'FineTune';
    } else if (tagStr.includes('text-to-speech')) {
        return 'TTS';
    } else if (tagStr.includes('text-to-video')) {
        return 'VideoGen';
    } else if (tagStr.includes('audio')) {
        return 'Audio';
    } else if (tagStr.includes('asr') || tagStr.includes('speech-recognition')) {
        return 'ASR';
    } else if (tagStr.includes('3d')) {
        return '3D';
    } else if (tagStr.includes('world') || tagStr.includes('simulation')) {
        return 'World/Sim';
    } else if (tagStr.includes('background') && (tagStr.includes('removal') || tagStr.includes('remove') || tagStr.includes('matting'))) {
        return 'BackgroundRemoval';
    } else if (tagStr.includes('upscale') || tagStr.includes('super-resolution') || tagStr.includes('superresolution')) {
        return 'Upscaler';
    }

    return 'Other';
}

/**
 * Determine domain from GitHub repository topics
 */
export function determineDomainFromTopics(topics: string[]): Domain {
    const exact = domainFromExactTags(topics || []);
    if (exact) return exact;

    const topicsStr = (topics || []).join(' ').toLowerCase();

    if (topicsStr.includes('text-to-image') || topicsStr.includes('diffusion') || topicsStr.includes('image-generation')) {
        return 'ImageGen';
    } else if (topicsStr.includes('decision-transformer') || topicsStr.includes('reinforcement-learning') ||
        topicsStr.includes('time-series') || topicsStr.includes('recommender')) {
        return 'Decision';
    } else if (topicsStr.includes('multimodal')) {
        return 'Multimodal';
    } else if (topicsStr.includes('llm') || topicsStr.includes('language-model') || topicsStr.includes('gpt') ||
        topicsStr.includes('chatbot') || topicsStr.includes('transformers')) {
        return 'LLM';
    } else if (topicsStr.includes('computer-vision') || topicsStr.includes('object-detection') ||
        topicsStr.includes('image-recognition') || topicsStr.includes('vlm')) {
        return 'VLM';
    } else if (topicsStr.includes('lora') || topicsStr.includes('peft') || topicsStr.includes('adapter')) {
        return 'LoRA';
    } else if (topicsStr.includes('fine-tune') || topicsStr.includes('finetune') || topicsStr.includes('fine-tuned') || topicsStr.includes('sft')) {
        return 'FineTune';
    } else if (topicsStr.includes('text-to-speech')) {
        return 'TTS';
    } else if (topicsStr.includes('text-to-video') || topicsStr.includes('video-generation')) {
        return 'VideoGen';
    } else if (topicsStr.includes('audio') || topicsStr.includes('music-generation')) {
        return 'Audio';
    } else if (topicsStr.includes('speech-recognition') || topicsStr.includes('asr')) {
        return 'ASR';
    } else if (topicsStr.includes('3d') || topicsStr.includes('3d-generation')) {
        return '3D';
    } else if (topicsStr.includes('world-model') || topicsStr.includes('simulation')) {
        return 'World/Sim';
    }

    return 'Other';
}
