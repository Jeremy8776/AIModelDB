import { expect, it } from 'vitest';
import { skill } from '../services/mcp/agentFixtures.test-utils';
import { skillInstallCommand } from './skillInstall';

const repo = (path: string) => ({ owner: 'acme', repo: 'kit', path });

it('keeps the command of the source, else builds one from the repository', () => {
    expect(skillInstallCommand(skill({ install_command: 'hf skills add x' }))).toBe('hf skills add x');
    expect(skillInstallCommand(skill({ id: 'acme/kit', source_repo: repo('') }))).toBe('npx skills add acme/kit');
    expect(skillInstallCommand(skill({ id: 'acme/kit/pdf-tools', name: 'PDF Tools', source_repo: repo('') }))).toBe('npx skills add acme/kit --skill pdf-tools');
    expect(skillInstallCommand(skill({ id: 'acme/kit/x', source_repo: repo('skills/pdf/SKILL.md') }))).toBe('npx skills add acme/kit --skill pdf');
});

it('gives none for a prompt, without a repository, or with unsafe names', () => {
    expect(skillInstallCommand(skill({ type: 'prompt', source_repo: repo('') }))).toBeNull();
    expect(skillInstallCommand(skill({ source_repo: null }))).toBeNull();
    expect(skillInstallCommand(skill({ id: 'acme/kit/a;calc', source_repo: repo('') }))).toBeNull();
    expect(skillInstallCommand(skill({ id: 'x/y', source_repo: { owner: '-x', repo: 'kit', path: '' } }))).toBeNull();
});
