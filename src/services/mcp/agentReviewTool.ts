/**
 * review_change: the review view in an agent's chat (electron/mcp/views/
 * review-change.html) answers a queued change with it.
 *
 * It runs through the same store calls as the app's review pop-up
 * (approveChange, rejectChange, resolveFlag), so approving in chat and in the
 * app do exactly the same thing.
 *
 * Invariants:
 * - The main process refuses this tool for clients not set to "Can approve in
 *   chat". This module checks options.approveInChat again, so a bug there
 *   cannot open the gate on its own.
 * - An edit takes approve or reject; a flag takes keep or remove. Any other
 *   pairing is refused, so a stale view cannot delete a record by mistake.
 */
import { approveChange, getReviewState, rejectChange, resolveFlag } from './agentReviewStore';

export const REVIEW_TOOL = 'review_change';

/** Tools the bridge answers itself rather than through runAgentTool. */
export const BRIDGE_TOOL_NAMES = [REVIEW_TOOL] as const;

export const APPROVE_REFUSED =
    'Approving in chat is off for this connection. Approve or reject the change in AI Model DB. The user can allow approving in chat for this connection in Settings > Agent Access.';

type Decision = 'approve' | 'reject' | 'keep' | 'remove';
const STATUS: Record<Decision, 'approved' | 'rejected' | 'kept' | 'removed'> = {
    approve: 'approved', reject: 'rejected', keep: 'kept', remove: 'removed',
};

export async function runReviewChange(rawArgs: unknown, options: { approveInChat?: boolean }) {
    if (options.approveInChat !== true) throw new Error(APPROVE_REFUSED);
    const args = rawArgs && typeof rawArgs === 'object' ? rawArgs as Record<string, unknown> : {};
    const reviewId = typeof args.review_id === 'string' ? args.review_id : '';
    const decision = args.decision as Decision;
    if (!reviewId) throw new Error('review_id is required.');
    if (!(decision in STATUS)) throw new Error('decision must be approve, reject, keep or remove.');

    const change = getReviewState().pending.find(c => c.id === reviewId);
    if (!change) throw new Error('This change is no longer pending. It may have been answered in AI Model DB already.');

    if (change.type === 'flag') {
        if (decision !== 'keep' && decision !== 'remove') throw new Error('This is a flag: answer keep or remove.');
        await resolveFlag(change.id, decision === 'keep');
    } else {
        if (decision !== 'approve' && decision !== 'reject') throw new Error('This is an edit: answer approve or reject.');
        if (decision === 'approve') await approveChange(change.id);
        else rejectChange(change.id);
    }
    return { review_id: change.id, id: change.recordId, status: STATUS[decision] };
}
