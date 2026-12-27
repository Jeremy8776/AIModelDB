/** Settings > Display: page size, and style presets from a CSS file. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, options?: { defaultValue?: string }) => options?.defaultValue ?? key }),
}));
vi.mock('./LanguageSelector', () => ({ LanguageSelector: () => null }));
import { ThemeProvider } from '../../context/ThemeContext';
import { settingsWrapper } from '../../hooks/settings.test-utils';
import { DisplaySection } from './DisplaySection';

const store = new Map<string, string>();
beforeEach(() => {
  store.clear();
  vi.mocked(localStorage.getItem).mockImplementation(key => store.get(key) ?? null);
  vi.mocked(localStorage.setItem).mockImplementation((key, value) => { store.set(key, value); });
});

const mount = (defaultPageSize = 50) => {
  const { Wrapper, live } = settingsWrapper({ defaultPageSize });
  render(<ThemeProvider><DisplaySection /></ThemeProvider>, { wrapper: Wrapper });
  return live;
};
const upload = (css: string) => act(async () => {
  const file = new File([css], 'night.css', { type: 'text/css' });
  file.text = async () => css; // jsdom has no File.text
  fireEvent.change(screen.getByLabelText('settings.display.uploadCSS'), { target: { files: [file] } });
});
const pageCss = () => document.getElementById('custom-user-css')?.textContent;

describe('style presets', () => {
  it('puts an uploaded style in use at once, saves it, and goes back to the default when it is deleted', async () => {
    mount();
    await upload('body { color: var(--text) }');
    expect(pageCss()).toBe('body { color: var(--text) }');
    expect(screen.getByRole('combobox', { name: 'settings.display.stylePreset' })).toHaveTextContent('night');
    expect(JSON.parse(store.get('aiModelDB_savedPresets')!)).toHaveLength(1);
    expect(store.get('aiModelDB_activePresetId')).toMatch(/^custom-/);

    fireEvent.click(screen.getByTitle('Delete the preset'));
    expect(pageCss()).toBe('');
    expect(JSON.parse(store.get('aiModelDB_savedPresets')!)).toEqual([]);
    expect(store.get('aiModelDB_activePresetId')).toBe('none');
  });

  it('says when the style is in use but could not be saved', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => { });
    mount();
    vi.mocked(localStorage.setItem).mockImplementation(() => { throw new DOMException('full', 'QuotaExceededError'); });
    await upload('body { color: red }');
    expect(pageCss()).toBe('body { color: red }');
    expect(screen.getByText(/could not be saved to disk/)).toBeInTheDocument();
  });
});

describe('page size', () => {
  it('shows "Show all" for a saved 0', () => {
    mount(0);
    expect(screen.getByRole('combobox', { name: 'settings.display.defaultPageSize' })).toHaveTextContent('Show all');
  });
});
