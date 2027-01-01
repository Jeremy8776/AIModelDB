/** The sources of a Skills sync, in the order their records are merged: the makers' own collections first. */
import type { Skill } from '../../types';
import { fetchAnthropicSkills } from '../api/fetchers/skills/anthropic-skills';
import { fetchChatGptPrompts } from '../api/fetchers/skills/chatgpt-prompts';
import { fetchCoworkPlugins } from '../api/fetchers/skills/cowork-plugins';
import { CLINE_RULES_SOURCE, CURSOR_RULES_SOURCE, fetchRuleDirSkills } from '../api/fetchers/skills/github-rule-dirs';
import { fetchSkillsFromGitHubTopics, SYSTEM_PROMPTS_PROFILE } from '../api/fetchers/skills/github-skills';
import { fetchGooseExtensions } from '../api/fetchers/skills/goose-extensions';
import { fetchHuggingFaceSkills } from '../api/fetchers/skills/huggingface-skills';
import { fetchOfficialPluginsMarketplace } from '../api/fetchers/skills/plugins-marketplace';
import { fetchAiderConventions } from '../api/fetchers/skills/rule-packs';
import { fetchAgentSkillsTo, fetchSkillsDirectory } from '../api/fetchers/skills/skill-directories';
import type { SourceJob } from './runEntitySources';

interface ListOptions { gitHubToken?: string; abortSignal: AbortSignal; onWarning: (message: string) => void }

export function skillSourceJobs(signal: AbortSignal, gitHubToken?: string): SourceJob<Skill>[] {
    const list = (key: string, fetchList: (options: ListOptions) => Promise<Skill[]>, usesGitHub = false): SourceJob<Skill> => ({
        key, usesGitHub, run: async ({ add, warn }) => add(await fetchList({ gitHubToken, abortSignal: signal, onWarning: warn })),
    });
    return [
        { key: 'claude-plugins-official', run: async ({ add }) => { await fetchOfficialPluginsMarketplace({ abortSignal: signal, onPage: add }); } },
        { key: 'anthropic-skills', run: async ({ add }) => { await fetchAnthropicSkills({ abortSignal: signal, onPage: add }); } },
        { key: 'cowork-plugins', run: async ({ add }) => { await fetchCoworkPlugins({ abortSignal: signal, onPage: add }); } },
        list('huggingface-skills', fetchHuggingFaceSkills, true),
        list('github-skills', fetchSkillsFromGitHubTopics, true),
        list('goose-extensions', fetchGooseExtensions),
        list('awesome-cursorrules', options => fetchRuleDirSkills(CURSOR_RULES_SOURCE, options), true),
        list('cline-rules', options => fetchRuleDirSkills(CLINE_RULES_SOURCE, options), true),
        list('system-prompts-github', options => fetchSkillsFromGitHubTopics({ ...options, profile: SYSTEM_PROMPTS_PROFILE }), true),
        list('aider-conventions', fetchAiderConventions, true),
        list('awesome-chatgpt-prompts', fetchChatGptPrompts),
        list('skills-directory', fetchSkillsDirectory),
        list('agentskills-to', fetchAgentSkillsTo),
    ];
}
