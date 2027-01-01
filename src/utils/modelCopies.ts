/**
 * Is a model a repackaged copy of another one (GGUF, AWQ, a 4-bit build)? These copies fill the
 * newest uploads on Hugging Face, so the "What is new" view hides them until the user asks.
 * shortcut: read from the name only; upgrade when a source gives the base model of each upload.
 */
import type { Model } from '../types';

const COPY = /(?:^|[-_.\s/])(?:gguf|ggml|awq|gptq|exl[23]|mlx|bnb|imatrix|onnx|openvino|autoround|w4a16|nf4|int[48]|fp8|q[2-8](?:[-_]k)?(?:[-_][sml])?|[2-8](?:\.\d+)?[-_]?(?:bit|bpw)|quant(?:ized|s)?)(?=$|[-_.\s])/i;

export const isRepackagedCopy = (model: Pick<Model, 'name'>): boolean => COPY.test(model.name ?? '');
