import { afterEach, describe, expect, it, vi } from 'vitest';
import { appendSkills } from '../../../../utils/entityMerge';
import { readFrontMatter } from '../../utils/front-matter';
import { mapPromptsCsv } from './chatgpt-prompts';
import { mapGooseExtension } from './goose-extensions';
import { mapHuggingFaceSkill } from './huggingface-skills';
import { mapAiderConvention, mapCursorRulePack } from './rule-packs';
import { fetchAgentSkillsTo, mapAgentSkillsEntry, mapSkillsDirectoryEntry } from './skill-directories';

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
        expect(await fetchAgentSkillsTo()).toHaveLength(1000);
        expect(fetchMock).toHaveBeenCalledTimes(2);
    });
});
