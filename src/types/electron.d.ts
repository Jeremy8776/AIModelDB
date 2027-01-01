
interface McpServerStatus {
    enabled: boolean;
    running: boolean;
    /** Agents were paused from the tray icon. */
    paused?: boolean;
    port: number;
    url: string;
    /** Empty while tokenLocked. */
    token: string;
    /** The stored token is encrypted but the keychain cannot read it yet. */
    tokenLocked?: boolean;
    /** False when the OS has no keychain and the token is saved in plain text. */
    tokenEncrypted?: boolean;
    error: string | null;
    authorisedApps: string[];
    writeMode: 'direct' | 'review';
    output: McpOutputSettings;
    /** Model row fields the user can pick for output. */
    outputFields: string[];
    clients: McpClientAccess[];
}

interface McpOutputSettings {
    format: 'json' | 'markdown';
    detail: 'compact' | 'full';
    fields: string[];
}

interface McpClientAccess {
    id: string;
    name: string;
    access: 'read-write' | 'read-only' | 'approve-in-chat';
    /** false for the static token from Settings, and for agents set up with Connect. */
    oauth: boolean;
    /** An agent set up with Connect, with a token of its own. */
    agent?: boolean;
}

interface McpAgent {
    id: string;
    name: string;
    installed: boolean;
    configPath: string;
    status: 'none' | 'current' | 'shared' | 'stale' | 'unreadable' | 'launcher';
    restartHint: string;
}

/** electron/background.js */
interface BackgroundStatus {
    keepRunning: boolean;
    startAtSignIn: boolean;
    /** Only in the installed app, on Windows and macOS. */
    canStartAtSignIn: boolean;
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
    /** Set by the main process from Settings > Agent Access and the calling client. */
    options?: {
        writeMode?: 'direct' | 'review';
        output?: { detail?: 'compact' | 'full'; fields?: string[] };
        client?: string;
        /** True only for clients set to "Can approve in chat". */
        approveInChat?: boolean;
    };
}

interface McpToolResult {
    callId: string;
    ok: boolean;
    value?: unknown;
    error?: string;
}

/** Sent by electron/updates.js. The fields that are set depend on `status`. */
interface UpdateStatusEvent {
    status: 'checking-for-update' | 'update-available' | 'update-not-available' | 'download-progress' | 'update-downloaded' | 'update-error';
    version?: string;
    releaseDate?: string;
    path?: string;
    percent?: number;
    bytesPerSecond?: number;
    transferred?: number;
    total?: number;
    /** update-available: this platform cannot update itself, so link to the release instead. */
    manualDownload?: boolean;
    /** update-error */
    message?: string;
    /** update-error: a code from electron/updates.js or electron/update-verify.js. */
    reason?: string;
    /** update-error: nobody asked and no file is bad (offline at start), so do not show it. */
    background?: boolean;
}

interface ElectronAPI {
    getAppVersion: () => Promise<string>;
    getPlatform: () => Promise<string>;
    getSystemInfo?: () => Promise<{ platform: string; version: string; arch: string }>;
    /** Opens the folder of app.log (electron/app-log.js) in the file manager. */
    openLogFolder?: () => void;
    openExternal: (url: string) => void;
    checkForUpdates: () => void;
    downloadUpdate: () => void;
    installUpdate: () => void;
    /** Returns an unsubscribe function for this listener only. */
    onUpdateStatus: (callback: (data: UpdateStatusEvent) => void) => () => void;
    isElectron: boolean;
    signalReady: () => void;
    encryptString: (text: string) => Promise<string | null>;
    decryptString: (encryptedHex: string) => Promise<string | null>;
    /**
     * requestId lets proxyCancel stop the call. longRunning raises the time limit for LLM POSTs.
     * On an HTTP error, status is set, errorBody is a short redacted snippet and retryAfter is in seconds.
     * nextUrl is the rel="next" target of a Link header, when it stays on the same host.
     */
    proxyRequest: (options: { url: string; method?: string; headers?: any; body?: any; requestId?: string; longRunning?: boolean }) => Promise<{ success: boolean; data?: any; error?: string; status?: number; errorBody?: string; retryAfter?: number; nextUrl?: string }>;
    proxyCancel?: (requestId: string) => Promise<void>;
    /** User-approved AI hosts outside the fixed list. Approving always shows a native prompt. */
    listCustomOrigins?: () => Promise<string[]>;
    approveCustomOrigin?: (url: string) => Promise<{ approved: boolean; origin?: string; error?: string }>;
    removeCustomOrigin?: (origin: string) => Promise<string[]>;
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
        setWriteMode: (mode: 'direct' | 'review') => Promise<McpServerStatus | null>;
        setClientAccess: (id: string, access: McpClientAccess['access']) => Promise<McpServerStatus | null>;
        revokeClient: (id: string) => Promise<McpServerStatus | null>;
        setOutput: (output: McpOutputSettings) => Promise<McpServerStatus | null>;
        onToolCall: (callback: (request: McpToolCall) => void) => () => void;
        sendToolResult: (result: McpToolResult) => void;
    };
    background?: {
        get: () => Promise<BackgroundStatus | null>;
        set: (patch: { keepRunning?: boolean; startAtSignIn?: boolean }) => Promise<BackgroundStatus | null>;
        setLabels: (labels: Record<string, string>) => void;
    };
    minimize: () => void;
    maximize: () => void;
    close: () => void;
}

interface Window {
    electronAPI?: ElectronAPI;
}
