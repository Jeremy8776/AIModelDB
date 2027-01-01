/**
 * Namespaces of well-known vendors in the official MCP registry.
 *
 * The registry only lets the owner of the domain or the GitHub account publish under a namespace,
 * so an entry here comes from the vendor itself. The sync reads these first, and the list puts them
 * first. A namespace without entries costs one small request, so only add one that has some.
 */
const MAIN_VENDORS: readonly string[] = [
    'com.stripe', 'com.notion', 'com.supabase', 'com.atlassian', 'com.figma.mcp', 'io.github.github',
    'com.microsoft', 'io.github.microsoft', 'io.github.googleapis', 'io.github.google', 'com.vercel', 'app.linear',
    'io.github.getsentry', 'io.github.grafana', 'io.github.mongodb-js', 'com.postman', 'com.zapier', 'com.neon',
    'co.huggingface', 'com.gitlab', 'io.github.hashicorp', 'io.github.awslabs', 'io.github.redis', 'com.airtable',
    'com.monday', 'com.webflow', 'com.wix', 'io.github.upstash', 'io.github.browserbase', 'io.github.firecrawl',
    'ai.exa', 'io.github.tavily-ai', 'com.digitalocean', 'com.newrelic', 'com.posthog', 'io.prisma',
    'io.github.brave', 'io.github.perplexityai', 'com.auth0',
];

const known = new Set(MAIN_VENDORS);

/** "com.stripe/mcp" -> "com.stripe". */
export const publisherOf = (id: string): string => id.split('/')[0].toLowerCase();

export const isMainVendor = (id: string): boolean => id.includes('/') && known.has(publisherOf(id));

export { MAIN_VENDORS };
