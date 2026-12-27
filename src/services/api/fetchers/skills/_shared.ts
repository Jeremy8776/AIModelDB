/** Shared helpers for the Skills fetchers. */

import { gitHubApiUrl, gitHubHeaders } from '../mcp/_shared';
import { fetchSourceJson, isAbortError } from '../../utils/source-http';

interface CommitEntry { commit?: { committer?: { date?: string }; author?: { date?: string } } }

/** Date of a repository's latest commit, for `updated_at`. Null when it cannot be read: the skills still count. */
export async function latestCommitDate(owner: string, repo: string, signal?: AbortSignal): Promise<string | null> {
    try {
        const data = await fetchSourceJson<CommitEntry[]>(gitHubApiUrl(`/repos/${owner}/${repo}/commits?per_page=1`), { headers: gitHubHeaders(), signal });
        const commit = Array.isArray(data) ? data[0]?.commit : undefined;
        return commit?.committer?.date || commit?.author?.date || null;
    } catch (err) {
        if (isAbortError(err)) throw err;
        return null;
    }
}
