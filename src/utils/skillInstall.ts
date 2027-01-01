/**
 * The command that installs a skill: the one its source gives, else one built from its repository.
 * Built when read, not stored, so records from earlier syncs get one too.
 *
 * Invariant: the text of a source is only given when it is one command of a known installer. Anyone can
 * list a skill in a directory, and this line is offered for copying to people and to agents.
 */
import type { Skill } from '../types';

const INSTALLERS = new Set(['npx', 'npm', 'pnpm', 'bunx', 'uvx', 'uv', 'pipx', 'pip', 'hf', 'gh', 'aider', '/plugin']);
/** Words without a character that a shell acts on. Some directories put the name in plain quotes. */
const ONE_COMMAND = /^(?:[\w@+=:./[\]-]+|"[\w@+=:./[\] -]+")(?: +(?:[\w@+=:./[\]-]+|"[\w@+=:./[\] -]+"))*$/;

const isKnownCommand = (command: string): boolean => ONE_COMMAND.test(command) && INSTALLERS.has(command.split(' ')[0]);

const SAFE_PART = /^[A-Za-z0-9_][\w.-]*$/;

export function skillInstallCommand(skill: Skill): string | null {
    const given = skill.install_command?.trim();
    if (given && isKnownCommand(given)) return given;
    const { owner, repo, path } = skill.source_repo ?? {};
    // Rules, prompts and plugins do not install with this tool.
    if (skill.type !== 'skill' || !owner || !repo || !SAFE_PART.test(owner) || !SAFE_PART.test(repo)) return null;
    const wholeRepo = `${owner}/${repo}`;
    if (skill.id.toLowerCase() === wholeRepo.toLowerCase()) return `npx skills add ${wholeRepo}`;
    const folder = (path ?? '').replace(/\/SKILL\.md$/i, '').split('/').pop();
    const name = folder || skill.id.split('/').pop() || '';
    return SAFE_PART.test(name) ? `npx skills add ${wholeRepo} --skill ${name}` : null;
}
