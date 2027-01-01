/**
 * Console Service
 * 
 * Captures fetch requests and console output for the in-app console.
 */

export interface ConsoleInterceptor {
    install: () => void;
    uninstall: () => void;
}

/**
 * Create a fetch interceptor that logs all HTTP requests and responses
 * 
 * @param onLog - Callback function to handle log messages
 * @param enabled - Whether the interceptor should be active
 * @returns ConsoleInterceptor with install/uninstall methods
 */
export function createFetchInterceptor(
    onLog: (message: string) => void,
    enabled: boolean
): ConsoleInterceptor {
    let originalFetch: typeof window.fetch | null = null;

    const install = () => {
        if (!enabled || originalFetch) return;

        originalFetch = window.fetch;
        window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
            const id = Math.random().toString(36).slice(2, 8);
            const url = typeof input === 'string' ? input : (input as URL).toString();
            const method = init?.method || 'GET';

            try {
                // Log request
                const headers = JSON.stringify(init?.headers || {});
                const body = init?.body
                    ? (typeof init.body === 'string' ? init.body : '[binary]')
                    : '';

                onLog(
                    `[REQ ${id}] ${url} ${method}\n` +
                    `Headers: ${headers}` +
                    (body ? `\nBody: ${body}` : '')
                );

                // Execute request
                const resp = await originalFetch!(input as any, init);

                // Log response
                const cloned = resp.clone();
                const text = await cloned.text().catch(() => '[non-text body]');
                onLog(
                    `[RES ${id}] ${resp.status} ${resp.statusText} ${url}\n` +
                    `${text?.slice(0, 2000)}`
                );

                return resp;
            } catch (err: any) {
                // Log error
                onLog(`[ERR ${id}] ${url}\n${err?.message || err}`);
                throw err;
            }
        };
    };

    const uninstall = () => {
        if (originalFetch) {
            window.fetch = originalFetch;
            originalFetch = null;
        }
    };

    return { install, uninstall };
}

/**
 * Create a console interceptor that captures console.log/info/warn/error calls
 * 
 * @param onLog - Callback function to handle log messages
 * @param enabled - Whether the interceptor should be active
 * @returns ConsoleInterceptor with install/uninstall methods
 */
export function createConsoleInterceptor(
    onLog: (message: string) => void,
    enabled: boolean
): ConsoleInterceptor {
    let originalConsole: {
        log: typeof console.log;
        info: typeof console.info;
        warn: typeof console.warn;
        error: typeof console.error;
    } | null = null;

    const toLine = (level: 'LOG' | 'INFO' | 'WARN' | 'ERROR', args: any[]): string => {
        const ts = new Date().toISOString();
        const msg = args.map(a => {
            try {
                if (typeof a === 'string') return a;
                if (a instanceof Error) return a.stack || a.message;
                return JSON.stringify(a);
            } catch {
                return String(a);
            }
        }).join(' ');
        return `[${level} ${ts}] ${msg}`;
    };

    const install = () => {
        if (!enabled || originalConsole) return;

        originalConsole = {
            log: console.log,
            info: console.info,
            warn: console.warn,
            error: console.error
        };

        console.log = (...args: any[]) => {
            try {
                onLog(toLine('LOG', args));
            } catch { /* swallow — never break the console pipe */ }
            originalConsole!.log(...args);
        };

        console.info = (...args: any[]) => {
            try {
                onLog(toLine('INFO', args));
            } catch { /* swallow — never break the console pipe */ }
            originalConsole!.info(...args);
        };

        console.warn = (...args: any[]) => {
            try {
                onLog(toLine('WARN', args));
            } catch { /* swallow — never break the console pipe */ }
            originalConsole!.warn(...args);
        };

        console.error = (...args: any[]) => {
            try {
                onLog(toLine('ERROR', args));
            } catch { /* swallow — never break the console pipe */ }
            originalConsole!.error(...args);
        };
    };

    const uninstall = () => {
        if (originalConsole) {
            console.log = originalConsole.log;
            console.info = originalConsole.info;
            console.warn = originalConsole.warn;
            console.error = originalConsole.error;
            originalConsole = null;
        }
    };

    return { install, uninstall };
}
