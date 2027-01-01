/**
 * The command that installs a skill: the one its source gives, else one built from its repository.
 * Built when read, not stored, so records from earlier syncs get one too.
 */
import type { Skill } from '../types';

const SAFE_PART = /^[A-Za-z0-9_][\w.-]*$/;

export function skillInstallCommand(skill: Skill): string | null {
    if (skill.install_command) return skill.install_command;
    const { owner, repo, path } = skill.source_repo ?? {};
    // Rules, prompts and plugins do not install with this tool.
    if (skill.type !== 'skill' || !owner || !repo || !SAFE_PART.test(owner) || !SAFE_PART.test(repo)) return null;
    const wholeRepo = `${owner}/${repo}`;
    if (skill.id.toLowerCase() === wholeRepo.toLowerCase()) return `npx skills add ${wholeRepo}`;
    const folder = (path ?? '').replace(/\/SKILL\.md$/i, '').split('/').pop();
    const name = folder || skill.id.split('/').pop() || '';
    return SAFE_PART.test(name) ? `npx skills add ${wholeRepo} --skill ${name}` : null;
}
