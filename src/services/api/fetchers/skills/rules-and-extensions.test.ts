import { describe, expect, it } from 'vitest';
import { CLINE_RULES_SOURCE, CURSOR_RULES_SOURCE, mapRuleFile, ruleNameFromFile } from './github-rule-dirs';
import { mapGooseExtension } from './goose-extensions';
import { mapRepoToSkill, SYSTEM_PROMPTS_PROFILE } from './github-skills';

describe('rule folder mapping', () => {
    it('turns file names into readable rule names', () => {
        expect(ruleNameFromFile('nextjs-typescript-cursorrules-prompt-file.mdc')).toBe('Nextjs Typescript');
        expect(ruleNameFromFile('baby-steps.md')).toBe('Baby Steps');
        expect(ruleNameFromFile('BrainStorming workspace')).toBe('BrainStorming Workspace');
    });

    it('maps a Cursor rule file as a metadata-only rule', () => {
        const skill = mapRuleFile({ name: 'ai-agent-specialist.mdc', path: 'rules/ai-agent-specialist.mdc', type: 'file', sha: 'abc' }, CURSOR_RULES_SOURCE);
        expect(skill.id).toBe('patrickjs/awesome-cursorrules/ai-agent-specialist');
        expect(skill.type).toBe('rule');
        expect(skill.source).toBe('awesome-cursorrules');
        expect(skill.requires?.runtimes).toEqual(['cursor']);
        expect(skill.redistributable).toBe('metadata-only');
        expect(skill.source_repo).toMatchObject({ owner: 'PatrickJS', repo: 'awesome-cursorrules', path: 'rules/ai-agent-specialist.mdc', sha: 'abc' });
        expect(skill.license?.name).toBe('CC0-1.0');
    });

    it('maps a Cline rule file, with spaces in the name made id-safe', () => {
        const skill = mapRuleFile({ name: 'BrainStorming workspace', path: '.clinerules/BrainStorming workspace', type: 'file' }, CLINE_RULES_SOURCE);
        expect(skill.id).toBe('cline/prompts/brainstorming-workspace');
        expect(skill.requires?.runtimes).toEqual(['cline']);
    });
});

describe('mapGooseExtension', () => {
    it('maps the launch command and required variable names only', () => {
        const skill = mapGooseExtension({
            id: 'agentql-mcp', name: 'AgentQL', description: 'Structured web data', command: 'npx -y agentql-mcp',
            link: 'https://github.com/tinyfish-io/agentql-mcp', endorsed: true,
            environmentVariables: [{ name: 'AGENTQL_API_KEY', required: true }, { name: 'OPTIONAL_FLAG', required: false }],
        });
        expect(skill.id).toBe('block/goose/agentql-mcp');
        expect(skill.type).toBe('plugin');
        expect(skill.install_command).toBe('npx -y agentql-mcp');
        expect(skill.requires).toEqual({ runtimes: ['goose'], api_keys: ['AGENTQL_API_KEY'] });
        expect(skill.tags).toContain('endorsed');
    });
});

describe('system prompt repositories', () => {
    it('labels hits as prompts from the system-prompts source', () => {
        const skill = mapRepoToSkill(
            { full_name: 'acme/prompts', name: 'prompts', html_url: 'https://github.com/acme/prompts', owner: { login: 'acme' } },
            SYSTEM_PROMPTS_PROFILE
        );
        expect(skill.type).toBe('prompt');
        expect(skill.source).toBe('system-prompts-github');
        expect(skill.requires?.runtimes).toEqual(['generic']);
    });

    it('keeps the default profile for skill repositories', () => {
        const skill = mapRepoToSkill({ full_name: 'acme/skills', name: 'skills', html_url: 'https://github.com/acme/skills' });
        expect(skill.type).toBe('skill');
        expect(skill.source).toBe('github-skills');
    });
});
