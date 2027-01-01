/** Settings > Data sources: the "Needs a key" badge and the keys typed on a card. */
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key }),
}));
import { defaultSettings, type Settings } from '../../context/settingsDefaults';
import { settingsWrapper } from '../../hooks/settings.test-utils';
import { DataSourcesSection } from './DataSourcesSection';

function mount(over: Partial<Settings> = {}) {
  const { Wrapper, live } = settingsWrapper({ ...defaultSettings, ...over });
  const onOpenApiConfig = vi.fn();
  render(<DataSourcesSection onSync={() => { }} isSyncing={false} addConsoleLog={() => { }} onOpenApiConfig={onOpenApiConfig} />, { wrapper: Wrapper });
  return { live, onOpenApiConfig };
}
const card = (name: string) => within(screen.getByText(name).closest<HTMLElement>('.border-2')!);

describe('data source keys', () => {
  it('marks a source without its key, and opens API Config on the right provider', () => {
    const { onOpenApiConfig } = mount({ apiConfig: { openai: { enabled: false, apiKey: 'k' } } });
    expect(card('OpenAI').queryByText('Needs a key')).toBeNull();
    expect(card('Hugging Face').queryByText('Needs a key')).toBeNull();
    expect(card('Google Gemini API').getByText('Needs a key')).toBeInTheDocument();
    fireEvent.click(card('Google Gemini API').getByText('Add it in API Config'));
    expect(onOpenApiConfig).toHaveBeenCalledWith('google');
  });

  it('saves and clears a key typed on the card', async () => {
    const { live } = mount();
    const field = card('Artificial Analysis').getByLabelText('API key (required)');
    const save = async (value: string) => {
      fireEvent.change(field, { target: { value } });
      await act(async () => { fireEvent.keyDown(field, { key: 'Enter' }); });
    };
    await save(' aa-key ');
    expect(live.current.artificialAnalysisApiKey).toBe('aa-key');
    expect(card('Artificial Analysis').queryByText('Needs a key')).toBeNull();
    await save('');
    expect(live.current.artificialAnalysisApiKey).toBe('');
    expect(card('Artificial Analysis').getByText('Needs a key')).toBeInTheDocument();
  });
});
