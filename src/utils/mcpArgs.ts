/**
 * Command-line arguments of an MCP package, as the official registry describes them.
 *
 * Invariants:
 *  - A value the user must supply becomes a placeholder such as <API_KEY>, never an invented value.
 *  - An optional argument without a fixed value is left out: the package then uses its own default.
 *  - Record text is third-party data. Control characters are removed here; quoting is the caller's job.
 */

interface RegistryInput {
    type?: unknown;
    name?: unknown;
    value?: unknown;
    valueHint?: unknown;
    default?: unknown;
    isRequired?: unknown;
    isSecret?: unknown;
    format?: unknown;
    choices?: unknown;
    description?: unknown;
    variables?: Record<string, { default?: unknown; isRequired?: unknown } | undefined>;
}

// eslint-disable-next-line no-control-regex
export const plainText = (value: unknown): string => String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069]/g, '').trim();

/** "api_key" -> "<API_KEY>" */
export const placeholder = (name: string): string =>
    `<${plainText(name).replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '').toUpperCase() || 'VALUE'}>`;

const isPlain = (value: unknown): value is string | number | boolean => ['string', 'number', 'boolean'].includes(typeof value);

/** Replaces {name} with the default of that variable, else with a placeholder. */
export function fillTemplate(text: string, variables?: RegistryInput['variables']): string {
    return plainText(text).replace(/\{([\w.-]+)\}/g, (_, name: string) => {
        const preset = variables?.[name]?.default;
        return isPlain(preset) && preset !== '' ? plainText(preset) : placeholder(name);
    });
}

export const hasPlaceholder = (text: string): boolean => /<[A-Z0-9_]+>/.test(text);

/** The words one argument adds to the command. Empty when it is optional and has no fixed value. */
function argWords(arg: unknown): string[] {
    if (isPlain(arg)) return [plainText(arg)].filter(Boolean);
    if (!arg || typeof arg !== 'object') return [];
    const input = arg as RegistryInput;
    const required = input.isRequired === true || Object.values(input.variables ?? {}).some(variable => variable?.isRequired === true);
    const name = plainText(input.name);
    const isNamed = input.type === 'named' || (input.type !== 'positional' && name !== '');
    const flag = name === '' || name.startsWith('-') ? name : `--${name}`;

    let value = '';
    if (isPlain(input.value) && input.value !== '') value = fillTemplate(String(input.value), input.variables);
    else if (required && isPlain(input.default) && input.default !== '') value = plainText(input.default);
    if (value && hasPlaceholder(value) && !required) return [];

    const wantsValue = Boolean(input.valueHint || input.format || input.choices || input.isSecret || isPlain(input.default));
    if (!value && (isNamed ? required && wantsValue : required)) value = placeholder(plainText(input.valueHint) || name || 'value');

    if (!isNamed) return value ? [value] : [];
    if (!flag) return [];
    if (value) return [flag, value];
    // A bare flag. One that is described but not required, or that takes a value, is the user's choice.
    return required || (!wantsValue && !input.description) ? [flag] : [];
}

export const argsToWords = (args: unknown[] | undefined): string[] => (Array.isArray(args) ? args : []).flatMap(argWords);
