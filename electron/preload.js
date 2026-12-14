const { contextBridge, ipcRenderer } = require('electron');

// Expose protected methods that allow the renderer process to use
// the ipcRenderer without exposing the entire object
contextBridge.exposeInMainWorld('electronAPI', {
    // App info
    getAppVersion: () => ipcRenderer.invoke('get-app-version'),
    getPlatform: () => ipcRenderer.invoke('get-platform'),

    // Tell the main process React has mounted, so it can reveal the window
    signalReady: () => ipcRenderer.send('renderer-ready'),

    // Open external URLs in default browser
    openExternal: (url) => ipcRenderer.send('open-external', url),

    // Auto-updater methods
    checkForUpdates: () => ipcRenderer.send('check-for-updates'),
    installUpdate: () => ipcRenderer.send('install-update'),
    downloadUpdate: () => ipcRenderer.send('download-update'),
    onUpdateStatus: (callback) => {
        ipcRenderer.on('update-status', (event, data) => callback(data));
    },
    removeUpdateListener: () => {
        ipcRenderer.removeAllListeners('update-status');
    },

    // Check if running in Electron
    isElectron: true,

    // SafeStorage methods
    encryptString: (text) => ipcRenderer.invoke('encrypt-string', text),
    decryptString: (encryptedHex) => ipcRenderer.invoke('decrypt-string', encryptedHex),

    // Proxy request
    proxyRequest: (options) => ipcRenderer.invoke('proxy-request', options),

    // Proxy image - fetches images via Node.js to bypass CDN restrictions
    proxyImage: (imageUrl) => ipcRenderer.invoke('proxy-image', imageUrl),

    // Proxy import URL - fetches CSV/JSON/XLSX securely from arbitrary URLs by checking private IP blocks
    proxyImportUrl: (url) => ipcRenderer.invoke('proxy-import-url', url),

    // Translation
    translateText: (text, targetLang) => ipcRenderer.invoke('translate-text', text, targetLang),

    // Local MCP server for agents (Settings > Agent Access)
    mcp: {
        getStatus: () => ipcRenderer.invoke('mcp-get-status'),
        setEnabled: (enabled) => ipcRenderer.invoke('mcp-set-enabled', enabled),
        setPort: (port) => ipcRenderer.invoke('mcp-set-port', port),
        regenerateToken: () => ipcRenderer.invoke('mcp-regenerate-token'),
        revokeSso: () => ipcRenderer.invoke('mcp-revoke-sso'),
        listAgents: () => ipcRenderer.invoke('mcp-list-agents'),
        connectAgent: (id) => ipcRenderer.invoke('mcp-connect-agent', id),
        disconnectAgent: (id) => ipcRenderer.invoke('mcp-disconnect-agent', id),
        setWriteMode: (mode) => ipcRenderer.invoke('mcp-set-write-mode', mode),
        setClientAccess: (id, access) => ipcRenderer.invoke('mcp-set-client-access', id, access),
        revokeClient: (id) => ipcRenderer.invoke('mcp-revoke-client', id),
        setOutput: (output) => ipcRenderer.invoke('mcp-set-output', output),
        // Returns an unsubscribe function, so a React effect can clean up.
        onToolCall: (callback) => {
            const listener = (_event, request) => callback(request);
            ipcRenderer.on('mcp-tool-call', listener);
            return () => ipcRenderer.removeListener('mcp-tool-call', listener);
        },
        sendToolResult: (result) => ipcRenderer.send('mcp-tool-result', result),
    },

    // Window Controls
    minimize: () => ipcRenderer.send('window-minimize'),
    maximize: () => ipcRenderer.send('window-maximize'),
    close: () => ipcRenderer.send('window-close'),
});

// Log that preload script has loaded
console.log('[Electron] Preload script loaded');
