/**
 * Checks the arguments of a read tool against its inputSchema (./tools.js) before the call
 * reaches the renderer. Write tools have their own, stricter checks there (agentWrites.ts).
 *
 * Why: an argument that is silently ignored gives an agent a wrong answer that looks right.
 * So an unknown name or value is refused, with what is allowed. Only a value whose meaning is
 * clear is corrected: "true", "50", "llm" for LLM, one id instead of a list, a limit above the maximum.
 */

const listOf = (values) => values.map(value => `"${value}"`).join(', ');
const SUFFIX = { k: 1e3, m: 1e6, b: 1e9 };

function readNumber(name, value, schema) {
    const match = typeof value === 'string' ? /^(\d+(?:\.\d+)?)\s*([kmb])?$/i.exec(value.trim().replace(/,(?=\d{3})/g, '')) : null;
    const number = match ? Number(match[1]) * (SUFFIX[(match[2] || '').toLowerCase()] || 1) : value;
    if (typeof number !== 'number' || !Number.isFinite(number)) throw new Error(`${name} must be a number, not ${JSON.stringify(value)}.`);
    const whole = schema.type === 'integer' ? Math.floor(number) : number;
    return Math.min(Math.max(whole, schema.minimum ?? -Infinity), schema.maximum ?? Infinity);
}

function readValue(name, value, schema) {
    switch (schema.type) {
        case 'boolean': {
            const text = String(value).trim().toLowerCase();
            if (text === 'true' || text === 'false') return text === 'true';
            throw new Error(`${name} must be true or false, not ${JSON.stringify(value)}.`);
        }
        case 'integer':
        case 'number':
            return readNumber(name, value, schema);
        case 'array': {
            const items = (Array.isArray(value) ? value : [value]).map(item => readValue(name, item, schema.items || {}));
            return items;
        }
        case 'string': {
            if (typeof value !== 'string' && typeof value !== 'number') throw new Error(`${name} must be text, not ${JSON.stringify(value)}.`);
            const text = String(value);
            if (!schema.enum) return text;
            const match = schema.enum.find(allowed => allowed.toLowerCase() === text.trim().toLowerCase());
            if (match === undefined) throw new Error(`${name} cannot be "${text.slice(0, 80)}". Use one of: ${listOf(schema.enum)}.`);
            return match;
        }
        default:
            return value;
    }
}

/**
 * @param {{name: string, inputSchema: {properties?: object}}} tool
 * @param {object} args
 * @returns {object} the same arguments, with clear loose values corrected
 * @throws {Error} with a message the agent can act on
 */
function checkArgs(tool, args) {
    const allowed = tool.inputSchema.properties || {};
    const unknown = Object.keys(args).filter(name => !Object.prototype.hasOwnProperty.call(allowed, name));
    if (unknown.length > 0) {
        const names = Object.keys(allowed);
        throw new Error(`${tool.name} has no argument ${listOf(unknown.map(name => name.slice(0, 80)))}. ${names.length > 0 ? `Arguments: ${names.join(', ')}.` : 'It takes no arguments.'}`);
    }
    // Agents often send null or "" for an argument they do not use.
    return Object.fromEntries(Object.entries(args)
        .filter(([, value]) => value !== null && value !== undefined && value !== '')
        .map(([name, value]) => [name, readValue(name, value, allowed[name])]));
}

module.exports = { checkArgs };
