import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Skill } from '../../../../types';
import { commercialUseOf } from '../../utils/license-utils';
import { withPluginLicenses } from './license-lookup';
import { mapPluginToSkill } from './plugins-marketplace';
import { mapCoworkPluginToSkill } from './cowork-plugins';

const MARKET = 'anthropics/claude-plugins-official';
const MIT = 'MIT License\n\nPermission is hereby granted, free of charge, to any person, to deal in the Software without restriction.\nThe above copyright notice shall be included.';

let files: Record<string, string | number>;
let requested: string[];

beforeEach(() => {
    const stored = new Map<string, string>();
    vi.stubGlobal('localStorage', {
        getItem: (key: string) => stored.get(key) ?? null,
        setItem: (key: string, value: string) => { stored.set(key, value); },
    });
    files = {};
    requested = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
        const path = url.replace('https://raw.githubusercontent.com/', '');
        requested.push(path);
        const hit = files[path] ?? 404;
        return typeof hit === 'string' ? new Response(hit) : new Response('', { status: hit });
    }));
});
afterEach(() => vi.unstubAllGlobals());

const own = (name: string) => mapPluginToSkill({ name, source: `./plugins/${name}` });
const external = (path?: string) => mapPluginToSkill({ name: 'ext', source: { source: 'url', url: 'https://github.com/acme/tools.git', path } });
const licenseOf = async (skill: Skill) => (await withPluginLicenses([skill], MARKET))[0].license;

describe('plugin licences', () => {
    it('are unknown until a licence file says otherwise', async () => {
        for (const skill of [own('a'), external(), mapCoworkPluginToSkill({ name: 'sales', source: './sales' })]) {
            expect(commercialUseOf(skill.license)).toBeNull();
        }
        expect(commercialUseOf(await licenseOf(external('plugins/x')))).toBeNull();
    });

    it('come from the plugin folder first, then from the root of its own repository', async () => {
        files['acme/tools/HEAD/LICENSE'] = MIT;
        expect(await licenseOf(external('plugins/x'))).toMatchObject({
            name: 'MIT', commercial_use: true, url: 'https://github.com/acme/tools/blob/HEAD/LICENSE',
        });
        expect(requested[0]).toBe('acme/tools/HEAD/plugins/x/LICENSE');
        await licenseOf(external('./.claude/x'));
        expect(requested).toContain('acme/tools/HEAD/.claude/x/LICENSE');
    });

    it('do not come from the marketplace root for a plugin that lives inside it', async () => {
        files[`${MARKET}/HEAD/LICENSE`] = MIT;
        expect(commercialUseOf(await licenseOf(own('a')))).toBeNull();
        files[`${MARKET}/HEAD/plugins/b/LICENSE`] = MIT;
        expect((await licenseOf(own('b')))?.name).toBe('MIT');
    });

    it('stay unknown when the text is not one we can name', async () => {
        files['acme/tools/HEAD/LICENSE'] = 'Copyright Acme. All rights reserved.';
        expect(commercialUseOf(await licenseOf(external()))).toBeNull();
    });

    it('are remembered, except when the server gave no real answer', async () => {
        files['acme/tools/HEAD/LICENSE'] = 500;
        await licenseOf(external());
        files['acme/tools/HEAD/LICENSE'] = MIT;
        expect((await licenseOf(external()))?.name).toBe('MIT');
        const before = requested.length;
        expect((await licenseOf(external()))?.name).toBe('MIT');
        expect(requested).toHaveLength(before);
    });

    it('stop asking when GitHub limits requests', async () => {
        const skills = Array.from({ length: 40 }, (_, i) => own(`p${i}`));
        for (const { source_repo } of skills) files[`${MARKET}/HEAD/${source_repo!.path}/LICENSE`] = 429;
        await withPluginLicenses(skills, MARKET);
        expect(requested.length).toBeLessThanOrEqual(6);
    });

    it('ignore a path that leaves the repository', async () => {
        await licenseOf(external('../../../evil/repo'));
        expect(requested).toEqual([]);
    });
});
