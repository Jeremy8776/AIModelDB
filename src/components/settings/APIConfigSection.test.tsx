/** Settings > API configuration: keys, approval of server addresses, late replies, custom providers. */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key }),
}));
import type { ApiDir } from '../../types';
import { settingsWrapper } from '../../hooks/settings.test-utils';
import { SHOW_CONFIRMATION_EVENT, type ConfirmationRequest } from '../../utils/confirmation';
import { APIConfigSection } from './APIConfigSection';

const LM_STUDIO = 'http://localhost:1234/v1';
const mine = { enabled: true, isCustom: true, name: 'Mine', protocol: 'openai' as const, baseUrl: LM_STUDIO };
const reply = (id: string) => ({ success: true, data: { data: [{ id }] } });

let origins: string[];
const api = {
  proxyRequest: vi.fn(),
  approveCustomOrigin: vi.fn(),
  listCustomOrigins: vi.fn(async () => origins),
  removeCustomOrigin: vi.fn(async (origin: string) => (origins = origins.filter(o => o !== origin))),
};

beforeEach(() => {
  origins = [];
  api.proxyRequest.mockReset().mockResolvedValue({ success: false, status: 401, errorBody: '' });
  api.approveCustomOrigin.mockReset().mockResolvedValue({ approved: false, origin: 'http://localhost:1234' });
  vi.stubGlobal('electronAPI', api);
});

async function mount(apiConfig: ApiDir, focusProvider?: string) {
  const { Wrapper, live } = settingsWrapper({ apiConfig, dataSources: { localDiscovery: true } });
  render(<APIConfigSection focusProvider={focusProvider} />, { wrapper: Wrapper });
  await act(async () => { });
  return live;
}
const click = (element: HTMLElement) => act(async () => { fireEvent.click(element); });
const type = (element: HTMLElement, value: string) => fireEvent.change(element, { target: { value } });
const keyField = () => screen.getByLabelText<HTMLInputElement>('settings.apiConfig.fields.apiKey');

describe('API keys', () => {
  it('keeps the typed key when the check fails, and can save it without a check', async () => {
    const live = await mount({ openai: { enabled: true } });
    type(keyField(), 'typed-key');
    await click(screen.getByText('settings.apiConfig.fields.save'));
    expect(keyField().value).toBe('typed-key');
    expect(screen.getByText(/did not accept the API key/)).toBeInTheDocument();
    expect(live.current.apiConfig.openai.apiKey).toBeUndefined();

    await click(screen.getByText('Save without checking'));
    expect(live.current.apiConfig.openai.apiKey).toBe('typed-key');
  });

  it('removes a saved key when the field is emptied, without asking the provider', async () => {
    const live = await mount({ openai: { enabled: true, apiKey: 'old-key' } });
    type(keyField(), '');
    await click(screen.getByText('Remove key'));
    expect(live.current.apiConfig.openai.apiKey).toBe('');
    expect(api.proxyRequest).not.toHaveBeenCalled();
  });

  it('does not bring a removed key back when an older reply comes in late', async () => {
    let answer!: (value: unknown) => void;
    api.proxyRequest.mockReturnValue(new Promise(resolve => { answer = resolve; }));
    const live = await mount({ openai: { enabled: true, apiKey: 'old-key' } });
    type(keyField(), 'new-key');
    await click(screen.getByText('settings.apiConfig.fields.save'));
    type(keyField(), '');
    fireEvent.keyDown(keyField(), { key: 'Enter' });
    await act(async () => { });
    await act(async () => { answer(reply('m')); });
    expect(live.current.apiConfig.openai.apiKey).toBe('');
  });

  it('keeps changes made while the check ran', async () => {
    let answer!: (value: unknown) => void;
    api.proxyRequest.mockReturnValue(new Promise(resolve => { answer = resolve; }));
    const live = await mount({ openai: { enabled: true }, anthropic: { enabled: false } });
    type(keyField(), 'new-key');
    await click(screen.getByText('settings.apiConfig.fields.save'));
    await click(screen.getByLabelText('Anthropic'));
    await act(async () => { answer(reply('m')); });
    expect(live.current.apiConfig.anthropic.enabled).toBe(true);
    expect(live.current.apiConfig.openai).toMatchObject({ apiKey: 'new-key', cachedModels: [{ value: 'm', label: 'm' }] });
  });
});

describe('server addresses', () => {
  it('asks for approval on Save only, and keeps a notice with Ask again after Deny', async () => {
    const live = await mount({ mine: { ...mine, baseUrl: 'https://api.groq.com/openai/v1' } });
    const field = screen.getByLabelText('settings.apiConfig.fields.baseUrl', { selector: '#address-mine' });
    type(field, LM_STUDIO);
    expect(live.current.apiConfig.mine.baseUrl).toBe('https://api.groq.com/openai/v1');
    expect(api.approveCustomOrigin).not.toHaveBeenCalled();

    await click(screen.getByText('settings.apiConfig.fields.save'));
    expect(live.current.apiConfig.mine.baseUrl).toBe(LM_STUDIO);
    expect(api.approveCustomOrigin).toHaveBeenCalledExactlyOnceWith(LM_STUDIO);
    expect(screen.getByText(/This address is not approved/)).toBeInTheDocument();

    api.approveCustomOrigin.mockImplementation(async () => {
      origins = ['http://localhost:1234'];
      return { approved: true, origin: 'http://localhost:1234' };
    });
    await click(screen.getByText('Ask again'));
    expect(screen.queryByText(/This address is not approved/)).toBeNull();

    await click(screen.getByText('common.remove'));
    expect(api.removeCustomOrigin).toHaveBeenCalledWith('http://localhost:1234');
    expect(screen.getByText(/This address is not approved/)).toBeInTheDocument();
  });

  it('does not ask on load, and says what is wrong with an address that is no URL', async () => {
    const live = await mount({ mine });
    expect(api.approveCustomOrigin).not.toHaveBeenCalled();
    type(screen.getByLabelText('settings.apiConfig.fields.baseUrl', { selector: '#address-mine' }), 'localhost:1234');
    await click(screen.getByText('settings.apiConfig.fields.save'));
    expect(screen.getByText(/Enter a full address/)).toBeInTheDocument();
    expect(live.current.apiConfig.mine.baseUrl).toBe(LM_STUDIO);
  });

  it('works in the web build, which has no approvals', async () => {
    vi.stubGlobal('electronAPI', undefined);
    await mount({ mine });
    expect(screen.queryByText(/This address is not approved/)).toBeNull();
  });
});

describe('providers', () => {
  it('deletes a custom provider for good, after a confirmation', async () => {
    const live = await mount({ mine });
    const asked = vi.fn();
    window.addEventListener(SHOW_CONFIRMATION_EVENT, asked, { once: true });
    await click(screen.getByText('settings.apiConfig.provider.delete'));
    expect(live.current.apiConfig.mine).toBeDefined();
    const request = (asked.mock.calls[0][0] as CustomEvent<ConfirmationRequest>).detail;
    await act(async () => { request.onConfirm(); });
    expect(live.current.apiConfig.mine).toBeUndefined();
    expect(screen.queryByText('Mine')).toBeNull();
  });

  it('fills the form for a source without a card, and saves it under the key the source reads', async () => {
    const live = await mount({}, 'together');
    await click(screen.getByText('settings.apiConfig.custom.addProvider'));
    expect(live.current.apiConfig.together).toMatchObject({ name: 'Together AI', baseUrl: 'https://api.together.xyz/v1', enabled: false });
    expect(keyField()).toHaveFocus();
  });

  it('names the custom headers it would not send, and saves only when they are gone', async () => {
    const live = await mount({});
    const field = screen.getByLabelText(/settings.apiConfig.fields.customHeaders/);
    type(screen.getByLabelText('settings.apiConfig.fields.providerName'), 'Mine');
    type(screen.getByLabelText('settings.apiConfig.fields.baseUrl', { selector: 'input[placeholder="https://api.example.com/v1"]' }), LM_STUDIO);
    type(field, '{"Cookie": "a=b", "X-Team": "blue"}');
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(/only to an address you approve.*does not send them/);
    await click(screen.getByText('settings.apiConfig.custom.addProvider'));
    expect(live.current.apiConfig.mine).toBeUndefined();

    type(field, '{"X-Team": "blue"}');
    expect(field).toHaveAttribute('aria-invalid', 'false');
    await click(screen.getByText('settings.apiConfig.custom.addProvider'));
    expect(live.current.apiConfig.mine.headers).toEqual({ 'X-Team': 'blue' });
  });

  it('says that a saved model is retired and which one is used', async () => {
    const live = await mount({ openai: { enabled: true, apiKey: 'k', model: 'gpt-3.5-turbo' } });
    const card = screen.getByText('OpenAI').closest<HTMLElement>('.rounded-xl')!;
    expect(within(card).getByText(/has retired your saved model/)).toBeInTheDocument();
    await click(within(card).getByRole('combobox'));
    await click(within(card).getAllByRole('option')[0]);
    expect(live.current.apiConfig.openai.model).not.toBe('gpt-3.5-turbo');
    expect(within(card).queryByText(/has retired your saved model/)).toBeNull();
  });
});
