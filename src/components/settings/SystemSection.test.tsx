/** Settings > System: the card for a new version. */
import { render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => import('../../test/fakeTranslation'));
const update = vi.hoisted(() => ({ updateAvailable: true, updateVersion: '9.9.9', updateDownloaded: false, downloadProgress: null }));
vi.mock('../../context/UpdateContext', () => ({ useUpdate: () => update }));
import { settingsWrapper } from '../../hooks/settings.test-utils';
import { SystemSection } from './SystemSection';

beforeEach(() => { window.electronAPI = { isElectron: true, getAppVersion: async () => '1.0.0', getPlatform: async () => 'win32' } as unknown as Window['electronAPI']; });
afterEach(() => { delete (window as { electronAPI?: unknown }).electronAPI; });

it.each([['a new version', false], ['a downloaded version', true]])('the heading of %s has the text colour of the theme, because its card is pale in light themes', async (_, updateDownloaded) => {
  update.updateDownloaded = updateDownloaded;
  const { Wrapper } = settingsWrapper();
  render(<SystemSection />, { wrapper: Wrapper });
  const heading = await screen.findByRole('heading', { name: updateDownloaded ? /ready/i : /newVersion/i });
  expect(heading).toHaveClass('text-text');
  expect(heading).not.toHaveClass('text-white');
});
