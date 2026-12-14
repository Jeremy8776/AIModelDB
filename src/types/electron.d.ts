
interface McpServerStatus {
    enabled: boolean;
    running: boolean;
    port: number;
    url: string;
    token: string;
    error: string | null;
    authorisedApps: string[];
}

interface McpAgent {
    id: string;
    name: string;
    installed: boolean;
    configPath: string;
    status: 'none' | 'current' | 'stale' | 'unreadable' | 'launcher';
    restartHint: string;
}

interface McpAgentChange {
    ok: boolean;
    error?: string;
    agents: McpAgent[];
}

interface McpToolCall {
    callId: string;
    name: string;
    args: Record<string, unknown>;
}

interface McpToolResult {
    callId: string;
    ok: boolean;
    value?: unknown;
    error?: string;
}

interface ElectronAPI {
    getAppVersion: () => Promise<string>;
    getPlatform: () => Promise<string>;
    openExternal: (url: string) => void;
    checkForUpdates: () => void;
    downloadUpdate: () => void;
    installUpdate: () => void;
    onUpdateStatus: (callback: (data: any) => void) => void;
    removeUpdateListener: () => void;
    isElectron: boolean;
    signalReady: () => void;
    encryptString: (text: string) => Promise<string | null>;
    decryptString: (encryptedHex: string) => Promise<string | null>;
    proxyRequest: (options: { url: string; method?: string; headers?: any; body?: any }) => Promise<{ success: boolean; data?: any; error?: string }>;
    proxyImage: (imageUrl: string) => Promise<{ success: boolean; dataUrl?: string; error?: string }>;
    proxyImportUrl: (url: string) => Promise<{ success: boolean; base64?: string; contentType?: string | null; error?: string }>;
    translateText: (text: string, targetLang?: string) => Promise<{ text: string | null; error: string | null }>;
    mcp?: {
        getStatus: () => Promise<McpServerStatus | null>;
        setEnabled: (enabled: boolean) => Promise<McpServerStatus | null>;
        setPort: (port: number) => Promise<McpServerStatus | null>;
        regenerateToken: () => Promise<McpServerStatus | null>;
        revokeSso: () => Promise<McpServerStatus | null>;
        listAgents: () => Promise<McpAgent[] | null>;
        connectAgent: (id: string) => Promise<McpAgentChange | null>;
        disconnectAgent: (id: string) => Promise<McpAgentChange | null>;
        onToolCall: (callback: (request: McpToolCall) => void) => () => void;
        sendToolResult: (result: McpToolResult) => void;
    };
    minimize: () => void;
    maximize: () => void;
    close: () => void;
}

interface Window {
    electronAPI?: ElectronAPI;
}
