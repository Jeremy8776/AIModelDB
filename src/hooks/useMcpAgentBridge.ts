/**
 * Answers tool calls from agents connected over MCP (electron/mcp).
 *
 * The main process forwards each tools/call (and resources/list, resources/read)
 * here because the data lives in the renderer. Reads run against the latest
 * lists. Writes either land at once or, in "Queue for my review" mode, become
 * pending changes the user approves in the review pop-up (AgentReviewModal),
 * or in the agent's chat (review_change) for clients trusted to approve there.
 *
 * Invariants:
 * - Before the first agent change to a list (models, MCP servers or skills) in a
 *   session, that list is saved as a history snapshot, so Settings > History can
 *   roll the agent's edits back. A failed snapshot fails the write. If that snapshot is
 *   deleted later (Settings > History), the next write takes a new one.
 * - dataRef is updated synchronously after a write, so back-to-back writes from
 *   an agent build on each other instead of racing React's render.
 * - If a sync changed a list meanwhile, the same tool is re-run on the newer list.
 *   That re-run happens inside React's state updater, so it must not throw: if
 *   it fails, the newer list is kept as it is and the failure is logged.
 *   shortcut: the agent has already been told the write succeeded; upgrade by
 *   re-running outside the updater if syncs during agent writes become common.
 * - Each change goes to its own list: models, MCP servers or skills.
 * - A record the user removes after an agent flagged it is added to that list's
 *   ignore setting, as a normal delete does. Otherwise the next sync restores it.
 * - Does nothing outside Electron (no window.electronAPI.mcp).
 */
import { useEffect, useRef } from 'react';
import { safeText } from '../i18n/safeText';
import { Model, MCPServer, Skill } from '../types';
import { AgentData, AgentToolResult, runAgentTool } from '../services/mcp/agentTools';
import { readOutputOptions } from '../services/mcp/agentRows';
import { buildFlagChange, buildPendingChange, hasWrites, PendingChange, queuedValue, withoutRecord } from '../services/mcp/agentReview';
import { addPending, getReviewState, loadReviewStore, recordValidation, setReviewApplier } from '../services/mcp/agentReviewStore';
import { REVIEW_TOOL, runReviewChange } from '../services/mcp/agentReviewTool';
import { getSnapshots } from '../services/storage/historyStorage';
import { SnapshotKind, SnapshotRecords, takeSnapshot } from '../services/storage/snapshots';
import { useSettings } from '../context/SettingsContext';
import { knownIds } from '../utils/recordIds';

const IGNORE_SETTING = { model: 'ignoredModels', mcp_server: 'ignoredMcpServers', skill: 'ignoredSkills' } as const;

type Setter<T> = React.Dispatch<React.SetStateAction<T[]>>;

interface Options {
    models: Model[];
    setModels: Setter<Model>;
    servers: MCPServer[];
    setServers: Setter<MCPServer>;
    skills: Skill[];
    setSkills: Setter<Skill>;
    isLoading: boolean;
    log: (message: string) => void;
}

interface Lists { models: Model[]; servers: MCPServer[]; skills: Skill[] }

export function useMcpAgentBridge(options: Options) {
    const { models, servers, skills, isLoading } = options;
    const dataRef = useRef<Lists & { isLoading: boolean }>({ models, servers, skills, isLoading });
    dataRef.current = { models, servers, skills, isLoading };
    const optionsRef = useRef(options);
    optionsRef.current = options;
    const snapshotIds = useRef<Partial<Record<SnapshotKind, string>>>({});
    const { settings, saveSettings } = useSettings();
    const settingsRef = useRef({ settings, saveSettings });
    settingsRef.current = { settings, saveSettings };

    useEffect(() => {
        const bridge = window.electronAPI?.mcp;
        if (!bridge) return undefined;
        void loadReviewStore();

        const agentData = (): AgentData => ({ ...dataRef.current, validations: getReviewState().validations });

        async function snapshotOnce<K extends SnapshotKind>(kind: K, current: SnapshotRecords[K][]) {
            const taken = snapshotIds.current[kind];
            if (taken && (await getSnapshots()).some(meta => meta.id === taken)) return;
            snapshotIds.current[kind] = await takeSnapshot(kind, current, {
                description: safeText('settings.history.beforeAgent', 'Before agent edits (MCP)'), origin: 'agent',
            });
        }

        /** Stores a write result in the right list(s). */
        async function applyResult(name: string, args: unknown, result: AgentToolResult, data: AgentData) {
            const { setModels, setServers, setSkills } = optionsRef.current;
            // Runs inside a state updater, so it must not throw (see the header).
            const rerun = (lists: Partial<Lists>): AgentToolResult => {
                try {
                    return runAgentTool(name, args, { ...data, ...lists });
                } catch (error) {
                    optionsRef.current.log(`[MCP] ${name} could not be re-applied after a sync: ${error instanceof Error ? error.message : String(error)}`);
                    return { value: null };
                }
            };
            if (result.nextModels) {
                await snapshotOnce('model', data.models);
                const next = result.nextModels;
                dataRef.current = { ...dataRef.current, models: next };
                setModels(prev => (prev === data.models ? next : rerun({ models: prev }).nextModels ?? prev));
            }
            if (result.nextServers) {
                await snapshotOnce('mcp_server', data.servers);
                const next = result.nextServers;
                dataRef.current = { ...dataRef.current, servers: next };
                setServers(prev => (prev === data.servers ? next : rerun({ servers: prev }).nextServers ?? prev));
            }
            if (result.nextSkills) {
                await snapshotOnce('skill', data.skills);
                const next = result.nextSkills;
                dataRef.current = { ...dataRef.current, skills: next };
                setSkills(prev => (prev === data.skills ? next : rerun({ skills: prev }).nextSkills ?? prev));
            }
            if (result.validation) recordValidation(result.validation);
            optionsRef.current.log(`[MCP] ${name}: ${JSON.stringify(result.value)}`);
        }

        /** Keeps the next sync from bringing the record back, from any source it was merged from. */
        function ignoreRecord(kind: PendingChange['kind'], id: string, records: { id: string }[]) {
            const key = IGNORE_SETTING[kind];
            const current = settingsRef.current;
            const ignored = [...new Set([...(current.settings[key] ?? []), ...knownIds(records.find(r => r.id === id) ?? { id })])];
            // Updated here too, so that two removals before the next render do not lose one.
            settingsRef.current = { ...current, settings: { ...current.settings, [key]: ignored } };
            current.saveSettings({ [key]: ignored });
        }

        setReviewApplier({
            approve: async (change: PendingChange) => {
                const data = agentData();
                const result = runAgentTool(change.tool, change.args, data, { client: change.client });
                await applyResult(change.tool, change.args, result, data);
            },
            resolveFlag: async (change: PendingChange, keep: boolean) => {
                if (keep) return;
                const { setModels, setServers, setSkills, log } = optionsRef.current;
                const data = dataRef.current;
                if (change.kind === 'model') {
                    await snapshotOnce('model', data.models);
                    dataRef.current = { ...data, models: withoutRecord(data.models, change.recordId) };
                    setModels(prev => withoutRecord(prev, change.recordId));
                } else if (change.kind === 'mcp_server') {
                    await snapshotOnce('mcp_server', data.servers);
                    dataRef.current = { ...data, servers: withoutRecord(data.servers, change.recordId) };
                    setServers(prev => withoutRecord(prev, change.recordId));
                } else {
                    await snapshotOnce('skill', data.skills);
                    dataRef.current = { ...data, skills: withoutRecord(data.skills, change.recordId) };
                    setSkills(prev => withoutRecord(prev, change.recordId));
                }
                const list = { model: data.models, mcp_server: data.servers, skill: data.skills }[change.kind];
                ignoreRecord(change.kind, change.recordId, list);
                log(`[MCP] Removed flagged ${change.kind} ${change.recordName}`);
            },
        });

        const unsubscribe = bridge.onToolCall(async ({ callId, name, args, options: callOptions }) => {
            try {
                if (dataRef.current.isLoading) throw new Error('The database is still loading. Try again in a few seconds.');
                const client = typeof callOptions?.client === 'string' ? callOptions.client : undefined;
                const approveInChat = callOptions?.approveInChat === true;
                if (name === REVIEW_TOOL) {
                    const answer = await runReviewChange(args, { approveInChat });
                    optionsRef.current.log(`[MCP] review_change: ${JSON.stringify(answer)}`);
                    bridge.sendToolResult({ callId, ok: true, value: answer });
                    return;
                }
                const reviewMode = callOptions?.writeMode === 'review';
                const data = agentData();
                const result = runAgentTool(name, args, data, { output: readOutputOptions(callOptions?.output), client });
                let value = result.value;

                if (hasWrites(result)) {
                    if (reviewMode) {
                        const change = buildPendingChange({ id: crypto.randomUUID(), tool: name, args, result, data, client });
                        addPending(change);
                        value = { ...(value as object), ...queuedValue(change, approveInChat) };
                    } else {
                        await applyResult(name, args, result, data);
                    }
                } else if (result.validation) {
                    recordValidation(result.validation);
                }
                if (result.flag) {
                    const flag = buildFlagChange(crypto.randomUUID(), result.flag, client);
                    addPending(flag);
                    value = { ...(value as object), ...queuedValue(flag, approveInChat) };
                }
                bridge.sendToolResult({ callId, ok: true, value });
            } catch (error) {
                bridge.sendToolResult({ callId, ok: false, error: error instanceof Error ? error.message : String(error) });
            }
        });
        return () => {
            unsubscribe();
            setReviewApplier(null);
        };
    }, []);
}
