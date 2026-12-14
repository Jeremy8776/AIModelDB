/*
 * Shared script for the MCP Apps views (inlined into each view by ../views.js).
 *
 * Talks to the host over postMessage JSON-RPC as the MCP Apps extension
 * (2026-01-26) describes: ui/initialize, then ui/notifications/initialized;
 * tool results arrive as ui/notifications/tool-result; tools/call and
 * ui/open-link are requests to the host.
 *
 * Security: data is only ever placed with textContent or attributes set
 * through el(), never parsed as HTML, so a record cannot inject markup or script.
 */
(function () {
    'use strict';
    const pending = new Map();
    const REQUEST_TIMEOUT_MS = 30000;
    let nextId = 1;
    let resultHandler = function () {};
    const host = window.parent;

    function send(message) { host.postMessage(message, '*'); }

    // A host that never answers must not leave buttons disabled for good.
    function request(method, params) {
        const id = nextId++;
        send({ jsonrpc: '2.0', id: id, method: method, params: params || {} });
        return new Promise(function (resolve, reject) {
            const timer = setTimeout(function () {
                pending.delete(id);
                reject(new Error('The host did not answer.'));
            }, REQUEST_TIMEOUT_MS);
            pending.set(id, {
                resolve: function (value) { clearTimeout(timer); resolve(value); },
                reject: function (error) { clearTimeout(timer); reject(error); },
            });
        });
    }

    function notify(method, params) { send({ jsonrpc: '2.0', method: method, params: params || {} }); }

    function applyHostContext(context) {
        if (!context) return;
        const root = document.documentElement;
        if (context.theme === 'dark' || context.theme === 'light') root.setAttribute('data-theme', context.theme);
        const vars = context.styles && context.styles.variables;
        if (vars && typeof vars === 'object') {
            Object.keys(vars).forEach(function (key) {
                if (/^--[a-z0-9-]+$/.test(key) && typeof vars[key] === 'string') root.style.setProperty(key, vars[key]);
            });
        }
    }

    window.addEventListener('message', function (event) {
        if (event.source !== host) return;
        const msg = event.data;
        if (!msg || msg.jsonrpc !== '2.0') return;
        if (msg.method === undefined && pending.has(msg.id)) {
            const entry = pending.get(msg.id);
            pending.delete(msg.id);
            if (msg.error) entry.reject(new Error(msg.error.message || 'Request failed'));
            else entry.resolve(msg.result);
            return;
        }
        if (msg.method === 'ui/notifications/tool-result') resultHandler(msg.params || {});
        else if (msg.method === 'ui/notifications/host-context-changed') applyHostContext(msg.params);
        else if (msg.method === 'ui/resource-teardown' && msg.id !== undefined) send({ jsonrpc: '2.0', id: msg.id, result: {} });
    });

    function reportSize() {
        notify('ui/notifications/size-changed', { width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight });
    }

    /** Builds an element. children: strings become text nodes. */
    function el(tag, attrs, children) {
        const node = document.createElement(tag);
        Object.keys(attrs || {}).forEach(function (key) {
            const value = attrs[key];
            if (value === undefined || value === null || value === false) return;
            if (key === 'onclick') node.addEventListener('click', value);
            else if (key === 'className') node.className = value;
            else node.setAttribute(key, String(value));
        });
        (children || []).forEach(function (child) {
            if (child === null || child === undefined || child === false) return;
            node.appendChild(typeof child === 'string' || typeof child === 'number' ? document.createTextNode(String(child)) : child);
        });
        return node;
    }

    function show(value) {
        if (value === null || value === undefined || value === '') return '-';
        if (Array.isArray(value)) return value.length ? value.map(show).join(', ') : '-';
        if (typeof value === 'object') return value.name ? String(value.name) : JSON.stringify(value);
        return String(value);
    }

    function isHttp(url) {
        try { const p = new URL(url).protocol; return p === 'http:' || p === 'https:'; } catch (e) { return false; }
    }

    function link(label, url) {
        if (!url || !isHttp(url)) return el('span', {}, [label]);
        return el('a', { href: '#', onclick: function (e) { e.preventDefault(); request('ui/open-link', { url: url }).catch(function () {}); } }, [label]);
    }

    /** Replaces the view's placeholder with the tool's error text. */
    function showError(text) {
        const root = document.getElementById('root');
        if (!root) return;
        root.textContent = '';
        root.appendChild(el('p', { className: 'error', role: 'alert' }, [text || 'The tool failed.']));
    }

    window.AIMDB = {
        el: el,
        show: show,
        link: link,
        isHttp: isHttp,
        callTool: function (name, args) {
            return request('tools/call', { name: name, arguments: args }).then(function (result) {
                if (result && result.isError) {
                    const text = (result.content || []).map(function (c) { return c.text || ''; }).join(' ');
                    throw new Error(text || 'The tool failed');
                }
                return result;
            });
        },
        /** Starts the view. render(structuredContent) runs for each tool result. */
        start: function (render) {
            resultHandler = function (params) {
                if (params && params.structuredContent) render(params.structuredContent);
                else if (params && params.isError) showError((params.content || []).map(function (c) { return c.text || ''; }).join(' '));
                reportSize();
            };
            request('ui/initialize', {
                protocolVersion: '2026-01-26',
                clientInfo: { name: 'AI Model DB view', version: '1.0.0' },
                appCapabilities: {},
            }).then(function (result) {
                applyHostContext(result && result.hostContext);
                notify('ui/notifications/initialized', {});
            }).catch(function () { notify('ui/notifications/initialized', {}); });
            if (typeof ResizeObserver === 'function') new ResizeObserver(reportSize).observe(document.body);
        },
        resized: reportSize,
    };
})();
