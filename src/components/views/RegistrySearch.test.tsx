/** The live search: nothing leaves the app before the button, and old results never answer a new query. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const api = vi.hoisted(() => ({ searchOfficialRegistry: vi.fn() }));
vi.mock('../../services/api/fetchers/mcp/registry-pull', async original => ({ ...await original<object>(), ...api }));
import { server } from '../../services/mcp/agentFixtures.test-utils';
import { RegistrySearch } from './RegistrySearch';

const onAdd = vi.fn();
const ui = (query: string) => <RegistrySearch query={query} isStored={id => id === 'b'} onAdd={onAdd} />;
beforeEach(() => {
    vi.clearAllMocks();
    api.searchOfficialRegistry.mockResolvedValue({ servers: [server({ id: 'a', name: 'A' }), server({ id: 'b', name: 'B' })], more: false });
});
const press = () => act(async () => { fireEvent.click(screen.getByText('registrySearch.button')); });

it('searches on request, adds a result, and marks what the list has', async () => {
    render(ui('stripe'));
    expect(api.searchOfficialRegistry).not.toHaveBeenCalled();
    await press();
    expect(api.searchOfficialRegistry).toHaveBeenCalledWith('stripe', expect.any(AbortSignal));
    expect(screen.getAllByText('registrySearch.stored')).toHaveLength(1);
    fireEvent.click(screen.getByText('registrySearch.add'));
    expect(onAdd).toHaveBeenCalledWith(expect.objectContaining({ id: 'a' }));
});

it('drops the results when the query changes, also those still on their way', async () => {
    const view = render(ui('stripe'));
    await press();
    view.rerender(ui('notion'));
    expect(screen.queryByText('A')).toBeNull();
    let finish: (value: object) => void = () => { };
    api.searchOfficialRegistry.mockReturnValue(new Promise(resolve => { finish = resolve; }));
    await press();
    view.rerender(ui('linear'));
    await act(async () => finish({ servers: [server({ id: 'late', name: 'Late' })], more: false }));
    expect(screen.queryByText('Late')).toBeNull();
});

it('says so when the registry does not answer, and is absent for short words', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => { });
    api.searchOfficialRegistry.mockRejectedValue(new Error('offline'));
    const view = render(ui('stripe'));
    await press();
    expect(screen.getByText('registrySearch.failed')).toBeTruthy();
    view.rerender(ui('ab'));
    expect(screen.queryByText('registrySearch.button')).toBeNull();
});
