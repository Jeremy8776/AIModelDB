import { safeText } from '../i18n/safeText';

/**
 * True only for http(s) URLs. Guards the non-Electron `window.open` fallback
 * against `javascript:` / `data:` / `file:` schemes in untrusted source
 * metadata (repo / homepage / website URLs). In Electron the main process
 * enforces the same rule via validateExternalUrl before shell.openExternal.
 */
export function isHttpUrl(url: string): boolean {
    try {
        const protocol = new URL(url).protocol;
        return protocol === 'https:' || protocol === 'http:';
    } catch {
        return false;
    }
}

/**
 * Value for an `href` attribute built from untrusted data: the URL when it is
 * http(s), otherwise undefined so no `javascript:` / `data:` link is rendered.
 */
export function safeHref(url: string | null | undefined): string | undefined {
    return url && isHttpUrl(url) ? url : undefined;
}

/**
 * Open URL in user's default browser
 * @param url URL to open
 */
export function openExternal(url: string) {
    if (typeof window !== 'undefined' && (window as any).electronAPI?.openExternal) {
        (window as any).electronAPI.openExternal(url); // main validates the scheme
    } else if (isHttpUrl(url)) {
        // Fallback for non-Electron environments — http(s) only
        window.open(url, '_blank', 'noopener,noreferrer');
    }
}

/**
 * Handle click event for external links
 * @param e Click event
 * @param url URL to open
 */
export function handleExternalLink(e: React.MouseEvent, url: string) {
    e.preventDefault();
    openExternal(url);
}

/**
 * Source names that have no link button of the same name. The detail panel shows
 * these as plain chips; a source that already has a link is not shown twice.
 * Names match ignoring case, spaces and punctuation ("Hugging Face" = "HuggingFace").
 */
export function unlinkedSources(source: string | null | undefined, links: { label: string }[]): string[] {
    const key = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const linked = new Set(links.map((link) => key(link.label || '')));
    const seen = new Set<string>();
    return (source || '').split(',').map((s) => s.trim()).filter((name) => {
        const k = key(name);
        if (!name || linked.has(k) || seen.has(k)) return false;
        seen.add(k);
        return true;
    });
}

/**
 * Link buttons for the detail panel. A model's own `links` win; without them
 * the primary url (labelled with the first source name) and the repo are used.
 */
export function resolveDisplayLinks(model: {
    links?: { label: string; url: string }[];
    url?: string | null;
    repo?: string | null;
    source: string;
}): { label: string; url: string }[] {
    const allLinks = model.links || [];
    if (allLinks.length > 0) return allLinks;
    return [
        ...(model.url ? [{ label: model.source.split(',')[0].trim(), url: model.url }] : []),
        ...(model.repo ? [{ label: safeText('mcpDetail.repository', 'Repository'), url: model.repo }] : []),
    ];
}
