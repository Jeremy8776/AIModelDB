/**
 * Answers tool calls from agents connected over MCP (electron/mcp).
 *
 * The main process forwards each tools/call here because the data lives in the
 * renderer. Reads run against the latest lists; writes replace the models list
 * through setModels, which the persistence hook saves on its usual debounce.
 *
 * Invariants:
 * - Before the first agent write in a session, the current database is saved
 *   as a history snapshot, so Settings > History can roll the agent's edits back.
 * - modelsRef is updated synchronously after a write, so back-to-back writes
 *   from an agent build on each other instead of racing React's render.
 * - Does nothing outside Electron (no window.electronAPI.mcp).
 */
import { useEffect, useRef } from 'react';
import { Model, MCPServer, Skill } from '../types';
import { runAgentTool } from '../services/mcp/agentTools';
import { buildMeta, saveSnapshot } from '../services/storage/historyStorage';

interface Options {
    models: Model[];
    setModels: React.Dispatch<React.SetStateAction<Model[]>>;
    servers: MCPServer[];
    skills: Skill[];
    isLoading: boolean;
    log: (message: string) => void;
}

export function useMcpAgentBridge({ models, setModels, servers, skills, isLoading, log }: Options) {
    const dataRef = useRef({ models, servers, skills, isLoading });
    dataRef.current = { models, servers, skills, isLoading };
    const logRef = useRef(log);
    logRef.current = log;
    const snapshotTaken = useRef(false);

    useEffect(() => {
        const bridge = window.electronAPI?.mcp;
        if (!bridge) return undefined;

        return bridge.onToolCall(async ({ callId, name, args }) => {
            try {
                if (dataRef.current.isLoading) throw new Error('The database is still loading. Try again in a few seconds.');
                const { models: current, servers: currentServers, skills: currentSkills } = dataRef.current;
                const result = runAgentTool(name, args, { models: current, servers: currentServers, skills: currentSkills });
                if (result.nextModels) {
                    if (!snapshotTaken.current) {
                        // No rollback point, no write: a failed snapshot fails the call.
                        await saveSnapshot(buildMeta(current, 'Before agent edits (MCP)'), current);
                        snapshotTaken.current = true;
                    }
                    const next = result.nextModels;
                    dataRef.current = { ...dataRef.current, models: next };
                    // If a sync changed the list meanwhile, apply the same write to the newer list.
                    setModels(prev => (prev === current
                        ? next
                        : runAgentTool(name, args, { models: prev, servers: currentServers, skills: currentSkills }).nextModels ?? prev));
                    logRef.current(`[MCP] ${name}: ${JSON.stringify(result.value)}`);
                }
                bridge.sendToolResult({ callId, ok: true, value: result.value });
            } catch (error) {
                bridge.sendToolResult({ callId, ok: false, error: error instanceof Error ? error.message : String(error) });
            }
        });
    }, [setModels]);
}
