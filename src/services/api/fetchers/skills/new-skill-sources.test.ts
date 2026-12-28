import { afterEach, describe, expect, it, vi } from 'vitest';
import { appendSkills } from '../../../../utils/entityMerge';
import { readFrontMatter } from '../../utils/front-matter';
import { mapPromptsCsv } from './chatgpt-prompts';
import { mapGooseExtension } from './goose-extensions';
import { mapHuggingFaceSkill } from './huggingface-skills';
import { mapAiderConvention, mapCursorRulePack } from './rule-packs';
import { fetchAgentSkillsTo, fetchSkillsDirectory, mapAgentSkillsEntry, mapSkillsDirectoryEntry } from './skill-directories';

afterEach(() => vi.unstubAllGlobals());

describe('readFrontMatter', () => {
    it('reads plain, quoted and folded values, and ignores nested ones', () => {
        const fields = readFrontMatter('---\r\nname: a\r\ndescription: "Say \\"hi\\": now"\r\nnotes: >\r\n  one\r\n  two\r\nmeta:\r\n  name: inner\r\n---\r\nname: body');
        expect(fields).toMatchObject({ name: 'a', description: 'Say "hi": now', notes: 'one two' });
    });

    it('gives nothing for a file without front matter', () => {
        expect(readFrontMatter('# Title\n---\nname: x\n---')).toEqual({});
    });
});

describe('skill mappers', () => {
    it('maps a SKILL.md, an Aider folder and the npm rule pack', () => {
        expect(mapHuggingFaceSkill('hf-cli', '---\nname: hf-cli\ndescription: Hub CLI\n---')).toMatchObject({
            id: 'huggingface/skills/skills/hf-cli', description: 'Hub CLI', source_repo: { path: 'skills/hf-cli' },
        });
        expect(mapAiderConvention('nextjs-ts/CONVENTIONS.md')).toMatchObject({ id: 'aider-ai/conventions/nextjs-ts', name: 'Nextjs Ts conventions' });
        expect(mapCursorRulePack({ name: 'cursor-rules-awesome', license: 'MIT', homepage: 'https://github.com/a/b#readme', keywords: ['cursor'] })).toMatchObject({
            source_repo: { owner: 'a', repo: 'b' }, tags: ['cursor', 'rules'],
        });
    });

    it('keeps an excerpt of a prompt, and both prompts of a repeated title', () => {
        const skills = mapPromptsCsv(`act,prompt,for_devs,type,contributor\n"Linux Terminal","${'word '.repeat(200)}",TRUE,TEXT,f\nLinux Terminal,Other,FALSE,IMAGE,g\nEmpty,,FALSE,TEXT,h\n`);
        expect(skills.map(s => s.id)).toEqual(['f/awesome-chatgpt-prompts/linux-terminal', 'f/awesome-chatgpt-prompts/linux-terminal-2']);
        expect(skills[0].description!.length).toBeLessThan(310);
        expect(skills[0].tags).toEqual(['prompt', 'developer']);
        expect(skills[1].tags).toEqual(['prompt', 'image']);
    });

    it('never gives a repeated title the id of another title, in any order', () => {
        const idsOf = (...titles: string[]) =>
            mapPromptsCsv(`act,prompt\n${titles.map((title, i) => `${title},Prompt ${i}`).join('\n')}\n`).map(s => s.id.split('/').pop());
        expect(idsOf('Act as X', 'Act as X', 'Act as X 2')).toEqual(['act-as-x', 'act-as-x-3', 'act-as-x-2']);
        expect(idsOf('Act as X 2', 'Act as X', 'Act as X')).toEqual(['act-as-x-2', 'act-as-x', 'act-as-x-3']);
        expect(new Set(idsOf('X', 'X 2', 'X', 'X 2', 'X', 'X 2')).size).toBe(6);
    });

    it('does not cut an emoji in half at the end of an excerpt', () => {
        const [skill] = mapPromptsCsv(`act,prompt\nEmoji,${'a'.repeat(299)}\u{1F680} and more\n`);
        expect(skill.description).toBe(`${'a'.repeat(299)}...`);
    });

    it('drops the slogan AgentSkills.to shows for a skill without a description', () => {
        const entry = { slug: 'pptx', name: 'pptx', description: 'Discover and install skills for AI agents.', github_json: { owner: 'anthropics', repo: 'skills' } };
        expect(mapAgentSkillsEntry(entry)).toMatchObject({ id: 'anthropics/skills/skills/pptx', description: null });
    });

    it('gives one skill in both directories the same id', () => {
        const a = mapSkillsDirectoryEntry({ slug: 'acme-tool', name: 'Tool', repository: 'Acme/Kit' });
        const b = mapAgentSkillsEntry({ slug: 'tool', name: 'tool', github_json: { owner: 'acme', repo: 'kit' } });
        expect(appendSkills([a], [b])).toHaveLength(1);
    });
});

describe('skill identity', () => {
    it('keeps skills apart that share a list file or only a repository', () => {
        const goose = ['one', 'two'].map(id => mapGooseExtension({ id }));
        const listed = ['one', 'two'].map(slug => mapSkillsDirectoryEntry({ slug, name: slug, repository: 'acme/kit' }));
        expect(appendSkills([], [...goose, ...listed])).toHaveLength(4);
    });
});

describe('paging', () => {
    it('stops when a directory sends the same page again', async () => {
        const skills = Array.from({ length: 1000 }, (_, i) => ({ slug: `s${i}` }));
        const fetchMock = vi.fn(async () => new Response(JSON.stringify({ skills })));
        vi.stubGlobal('fetch', fetchMock);
        const onWarning = vi.fn();
        expect(await fetchAgentSkillsTo({ onWarning })).toHaveLength(1000);
        expect(fetchMock).toHaveBeenCalledTimes(2);
        expect(onWarning).toHaveBeenCalledWith(expect.stringMatching(/more than the 1,000 skills/));
    });

    /** A directory of `total` skills that reads the offset. */
    const directory = (total: number) => vi.fn(async (url: string) => {
        const params = new URL(url).searchParams;
        const [offset, limit] = [Number(params.get('offset')), Number(params.get('limit'))];
        const skills = Array.from({ length: Math.max(0, Math.min(limit, total - offset)) }, (_, i) => ({ slug: `s${offset + i}` }));
        return new Response(JSON.stringify({ skills }));
    });

    it('logs that the list is partial at the cap, and only then', async () => {
        const onWarning = vi.fn();
        const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
        vi.stubGlobal('fetch', directory(5000));
        expect(await fetchSkillsDirectory({ onWarning })).toHaveLength(1000);
        expect(info).toHaveBeenCalledWith(expect.stringMatching(/Skills Directory may list more than the 1,000 .* may not be complete/));
        info.mockClear();
        // Exactly the cap: every page is full, so the app cannot know, and says only that there may be more.
        vi.stubGlobal('fetch', directory(1000));
        expect(await fetchSkillsDirectory({ onWarning })).toHaveLength(1000);
        expect(info).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/may list more than the 1,000 .* may not be complete/));
        info.mockClear();
        // Entries that move between pages come twice. The app still stopped at its own limit.
        vi.stubGlobal('fetch', vi.fn(async (url: string) => {
            const offset = Number(new URL(url).searchParams.get('offset'));
            return new Response(JSON.stringify({ skills: Array.from({ length: 100 }, (_, i) => ({ slug: `s${Math.max(0, offset - 5) + i}` })) }));
        }));
        expect(await fetchSkillsDirectory({ onWarning })).toHaveLength(995);
        expect(info).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/more than the 995 skills/));
        info.mockClear();
        vi.stubGlobal('fetch', directory(250));
        expect(await fetchSkillsDirectory({ onWarning })).toHaveLength(250);
        expect(info).not.toHaveBeenCalled();
        expect(onWarning).not.toHaveBeenCalled();
        info.mockRestore();
    });

    it('leaves out an entry it cannot read, and keeps one with odd tags', async () => {
        const skills = [{ slug: 'a', tags: null }, { slug: 'b', tags: ['Ok', 7] }, { slug: 'c', repository: 5 }, { slug: 'd', description: { x: 1 } }, { slug: 'e', name: 7 }];
        vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ skills }))));
        const onWarning = vi.fn();
        const found = await fetchSkillsDirectory({ onWarning });
        expect(found.map(skill => [skill.name, skill.tags])).toEqual([['a', []], ['b', ['ok']]]);
        expect(onWarning).toHaveBeenCalledWith('3 entries could not be read and were left out.');
    });
});
