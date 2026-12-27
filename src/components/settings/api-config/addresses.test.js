import { describe, expect, it } from 'vitest';
import { isFixedProxyUrl } from '../../../../electron/security.js';
import { API_PROVIDERS } from '../../../constants/apiProviders';
import { isServerAddress, needsApproval } from './addresses';
import { PROVIDER_PRESETS } from './providerPresets';

describe('needsApproval', () => {
  it.each([
    ...API_PROVIDERS.map(p => p.defaultBaseUrl), ...PROVIDER_PRESETS.map(p => p.baseUrl),
    'https://integrate.api.nvidia.com/v1', 'https://huggingface.co/v1', 'https://ollama.com/api',
    'http://localhost:11434', 'http://[::1]:11434',
    'http://api.openai.com/v1', 'https://localhost:11434', 'http://localhost:1234', 'http://192.168.1.20:11434',
    'https://api.openai.com.example.com/v1', 'https://llm.example.com/v1',
  ])('agrees with the main process about %s', address => {
    expect(needsApproval(address, [])).toBe(!isFixedProxyUrl(address));
  });

  it('accepts the exact origin the user approved, and no other port or scheme', () => {
    const approved = ['http://localhost:1234'];
    expect(needsApproval('http://LOCALHOST:1234/v1', approved)).toBe(false);
    expect(needsApproval('http://localhost:1235/v1', approved)).toBe(true);
    expect(needsApproval('https://localhost:1234/v1', approved)).toBe(true);
  });
});

describe('isServerAddress', () => {
  it('accepts http and https only, without a password in the address', () => {
    expect(isServerAddress(' http://192.168.1.20:8080/v1 ')).toBe(true);
    for (const bad of ['', '192.168.1.20:8080', 'ftp://example.com', 'https://user:pass@example.com', 'file:///c:/x']) {
      expect(isServerAddress(bad), bad).toBe(false);
    }
  });
});
