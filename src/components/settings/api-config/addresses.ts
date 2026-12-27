/**
 * Rules for the server address of an AI provider: is it a usable URL, and may the desktop
 * app connect to it without the user's approval.
 *
 * This only decides what the screen shows. The main process decides what is reachable
 * (electron/security.js and custom-origins.js), and addresses.test.js checks that both agree.
 */
import { API_PROVIDERS } from '../../../constants/apiProviders';
import { PROVIDER_PRESETS } from './providerPresets';

const KNOWN_HOSTS = new Set([
  ...[...API_PROVIDERS.filter(p => !p.isLocal).map(p => p.defaultBaseUrl), ...PROVIDER_PRESETS.map(p => p.baseUrl)]
    .map(url => new URL(url).hostname),
  'integrate.api.nvidia.com', 'huggingface.co', 'ollama.com',
]);
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const OLLAMA_PORT = '11434';

const parse = (address: string): URL | null => {
  try {
    const url = new URL(address.trim());
    const isWeb = url.protocol === 'http:' || url.protocol === 'https:';
    return isWeb && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
};

/** An http(s) URL without a user name or password in it. */
export const isServerAddress = (address: string): boolean => parse(address) !== null;

/** True for an address that only works after the user has allowed it. */
export function needsApproval(address: string, approvedOrigins: string[]): boolean {
  const url = parse(address);
  if (!url) return false;
  if (url.protocol === 'https:' && KNOWN_HOSTS.has(url.hostname)) return false;
  if (url.protocol === 'http:' && url.port === OLLAMA_PORT && LOCAL_HOSTS.has(url.hostname)) return false;
  return !approvedOrigins.includes(url.origin);
}
