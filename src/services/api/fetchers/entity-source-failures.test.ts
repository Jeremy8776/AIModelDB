/**
 * MCP and Skills sources: a total failure throws, a partial one is reported, a licence is only
 * stated when the source states it.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LicenseInfo } from '../../../types';
import { commercialUseOf } from '../utils/license-utils';
import { fetchMCPServersFromAwesomeList } from './mcp/awesome-mcp';
import { fetchMCPServersFromCrates } from './mcp/crates';
import { fetchMCPServersFromGitHubTopics, repoToMCPServer } from './mcp/github-topics';
import { fetchMCPServersFromGlama, mapGlamaServerToMCPServer } from './mcp/glama';
import { fetchMCPServersFromNpm, npmObjectToMCPServer } from './mcp/npm-registry';
import { fetchMCPServersFromPyPI, mapPyPIPackageToMCPServer } from './mcp/pypi';
import { fetchMCPReferenceServers } from './mcp/reference-servers';
import { fetchMCPServersFromSmithery } from './mcp/smithery';
import { fetchAnthropicSkills } from './skills/anthropic-skills';
import { fetchCoworkPlugins } from './skills/cowork-plugins';
import { CLINE_RULES_SOURCE, fetchRuleDirSkills } from './skills/github-rule-dirs';
import { fetchSkillsFromGitHubTopics, mapRepoToSkill } from './skills/github-skills';
import { fetchGooseExtensions } from './skills/goose-extensions';
import { fetchOfficialPluginsMarketplace } from './skills/plugins-marketplace';

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
afterEach(() => vi.unstubAllGlobals());

type Options = { abortSignal?: AbortSignal; onWarning?: (message: string) => void };
const sources: Record<string, (options: Options) => Promise<unknown>> = {
    'awesome-mcp': fetchMCPServersFromAwesomeList,
    crates: fetchMCPServersFromCrates,
    'github topics': fetchMCPServersFromGitHubTopics,
    glama: options => fetchMCPServersFromGlama({ ...options, apiKey: 'glama_secretsecret' }),
    npm: fetchMCPServersFromNpm,
    pypi: fetchMCPServersFromPyPI,
    'reference servers': fetchMCPReferenceServers,
    smithery: fetchMCPServersFromSmithery,
    'anthropic skills': fetchAnthropicSkills,
    'cowork plugins': fetchCoworkPlugins,
    'rule folders': options => fetchRuleDirSkills(CLINE_RULES_SOURCE, options),
    'github skills': fetchSkillsFromGitHubTopics,
    goose: fetchGooseExtensions,
    'claude plugins': fetchOfficialPluginsMarketplace,
};

describe.each(Object.entries(sources))('%s', (_name, run) => {
    it('throws when the source is down, without a key in the message', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => json({ echo: 'glama_secretsecret' }, 500)));
        const error = await run({}).then(() => null, (err: Error) => err);
        expect(error?.message).toMatch(/server problem/);
        expect(error?.message).not.toContain('secretsecret');
    });

    it('throws when the answer has another format, instead of reporting nothing', async () => {
        vi.stubGlobal('fetch', vi.fn(async () => json({ moved: true })));
        await expect(run({})).rejects.toThrow(/format|layout/);
    });

    it('stops when the user cancels', async () => {
        const fetchSpy = vi.fn();
        vi.stubGlobal('fetch', fetchSpy);
        await expect(run({ abortSignal: AbortSignal.abort() })).rejects.toMatchObject({ name: 'AbortError' });
        expect(fetchSpy).not.toHaveBeenCalled();
    });
});

describe('a source with several searches', () => {
    const repo = { full_name: 'a/b', name: 'b', html_url: 'https://github.com/a/b', owner: { login: 'a' } };

    it.each([
        ['github topics', json({ items: [repo] })],
        ['github skills', json({ items: [repo] })],
        ['npm', json({ objects: [{ package: { name: 'x-mcp' } }] })],
        ['crates', json({ crates: [{ name: 'x-mcp' }] })],
    ])('%s keeps what it got and reports the rest', async (name, good) => {
        let calls = 0;
        vi.stubGlobal('fetch', vi.fn(async () => (calls++ === 0 ? good : json({}, 500))));
        const onWarning = vi.fn();
        expect(await sources[name]({ onWarning })).toHaveLength(1);
        expect(onWarning).toHaveBeenCalledTimes(1);
        expect(onWarning.mock.calls[0][0]).toMatch(/requests failed/);
    });
});

describe('licences', () => {
    const repo = (spdx_id: string | null) => ({ full_name: 'a/b', name: 'b', html_url: 'https://github.com/a/b', license: spdx_id ? { spdx_id, name: 'Other' } : null });
    const from: Record<string, (spdx: string | null) => LicenseInfo | undefined> = {
        'github topics': spdx => repoToMCPServer(repo(spdx)).license,
        'github skills': spdx => mapRepoToSkill(repo(spdx)).license,
        glama: spdx => mapGlamaServerToMCPServer({ id: 'x', spdxLicense: spdx }).license,
        npm: spdx => npmObjectToMCPServer({ package: { name: 'x', license: spdx ?? undefined } }).license,
        pypi: spdx => mapPyPIPackageToMCPServer({ info: { name: 'x', license_expression: spdx } }).license,
    };

    it.each(Object.entries(from))('%s reads the terms from the name', (_name, license) => {
        expect(license('AGPL-3.0')).toMatchObject({ type: 'Copyleft', copyleft: true, commercial_use: true });
        expect(license('CC-BY-NC-4.0')).toMatchObject({ type: 'Non-Commercial', commercial_use: false });
        expect(commercialUseOf(license('NOASSERTION'))).toBeNull();
        expect(commercialUseOf(license(null))).toBeNull();
    });

    it('reads PyPI classifiers and full licence texts', () => {
        const read = (info: object) => mapPyPIPackageToMCPServer({ info: { name: 'x', ...info } }).license?.name;
        expect(read({ classifiers: ['License :: OSI Approved :: Apache Software License'] })).toBe('Apache-2.0');
        expect(read({ classifiers: ['License :: OSI Approved :: MIT License'] })).toBe('MIT');
        expect(read({ license: 'MIT License\n\nPermission is hereby granted, free of charge, to any person obtaining a copy, to deal in the Software without restriction.\nThe above copyright notice shall be included.' })).toBe('MIT');
    });
});
