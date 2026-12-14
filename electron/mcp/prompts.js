/**
 * MCP prompts: ready-made tasks a user can pick in their agent (shown as
 * /enrich-gaps, /validate-licences, /compare-models in most clients).
 *
 * Each prompt is a single user message that names the tools to call, so the
 * agent follows the same evidence rules as the server instructions.
 * Arguments arrive as strings (MCP prompt arguments are always strings) and
 * are checked here, because they come from the client.
 */

const PROMPTS = [
    {
        name: 'enrich-gaps',
        title: 'Fill gaps in model records',
        description: 'Find models with missing facts and fill them from primary sources.',
        arguments: [
            { name: 'domain', description: 'Only this domain, for example LLM or ImageGen.', required: false },
            { name: 'count', description: 'How many models to work through (1 to 50, default 10).', required: false },
        ],
    },
    {
        name: 'validate-licences',
        title: 'Check model licences',
        description: 'Check licence facts on the models most likely to be wrong, and record each verdict.',
        arguments: [
            { name: 'count', description: 'How many records to check (1 to 50, default 10).', required: false },
        ],
    },
    {
        name: 'compare-models',
        title: 'Compare models',
        description: 'Compare named models side by side and summarise the differences that matter.',
        arguments: [
            { name: 'models', description: 'Two to six model names or ids, separated by commas.', required: true },
        ],
    },
];

const DOMAIN_PATTERN = /^[A-Za-z0-9/ -]{1,40}$/;

function countArg(raw) {
    const n = Number.parseInt(String(raw ?? ''), 10);
    return Number.isFinite(n) ? Math.min(Math.max(n, 1), 50) : 10;
}

class PromptError extends Error {}

function text(body) {
    return [{ role: 'user', content: { type: 'text', text: body } }];
}

/**
 * @param {string} name
 * @param {Record<string, unknown>} args
 * @returns {{ description: string, messages: object[] }}
 */
function getPrompt(name, args = {}) {
    const prompt = PROMPTS.find(p => p.name === name);
    if (!prompt) throw new PromptError(`Unknown prompt: ${String(name)}`);

    if (name === 'enrich-gaps') {
        const count = countArg(args.count);
        const domain = typeof args.domain === 'string' && DOMAIN_PATTERN.test(args.domain.trim()) ? args.domain.trim() : null;
        return {
            description: prompt.description,
            messages: text([
                `Use the AI Model DB tools to fill gaps in up to ${count} model records${domain ? ` in the ${domain} domain` : ''}.`,
                `1. Call find_incomplete_models${domain ? ` with domain "${domain}"` : ''} and limit ${count}.`,
                '2. For each model, look up the missing fields on a primary source: the official model page, model card or repository.',
                '3. Call enrich_model with only the facts you confirmed, and the page you used as evidence_url. Skip a field rather than guess.',
                '4. Finish with a short list: model, fields filled, source. Mention any changes that were queued for review.',
            ].join('\n')),
        };
    }
    if (name === 'validate-licences') {
        const count = countArg(args.count);
        return {
            description: prompt.description,
            messages: text([
                `Check the licence facts of up to ${count} models in AI Model DB.`,
                `1. Call get_validation_queue with kind "model", reason "conflict" and limit ${count}. If it returns fewer, call it again without reason to fill the list.`,
                '2. For each model, open the licence text or model card and check the licence name, type and whether commercial use is allowed.',
                '3. Call submit_validation: verdict "confirmed" if the record is right, "corrected" with corrections {"license": {...}} if not, or "flagged" with notes if you cannot tell. Always pass evidence_url.',
                '4. Finish with a table: model, verdict, what changed.',
            ].join('\n')),
        };
    }
    const models = typeof args.models === 'string'
        ? args.models.split(',').map(s => s.trim()).filter(Boolean).slice(0, 6)
        : [];
    if (models.length < 2) throw new PromptError('Pass two to six model names or ids in "models", separated by commas.');
    return {
        description: prompt.description,
        messages: text([
            `Compare these models using AI Model DB: ${models.map(m => `"${m.slice(0, 120)}"`).join(', ')}.`,
            '1. Find each id with search_models (use get_model if you already have the id).',
            '2. Call compare_models with the ids.',
            '3. Summarise in plain English: licence and commercial use, size and context, hosting, price and benchmarks. Say which suits which use, and name any gaps in the data.',
        ].join('\n')),
    };
}

module.exports = { PROMPTS, getPrompt, PromptError };
