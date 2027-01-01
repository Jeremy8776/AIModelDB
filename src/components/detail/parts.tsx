/** Small building blocks of the MCP and Skills detail panels. */
import type { ReactNode } from 'react';
import { ExternalLink, FileText, MessageSquare, Wrench } from 'lucide-react';
import { openExternalUrl } from '../../utils/electron';

export function Section({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section>
            <h3 className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-text-secondary">{title}</h3>
            {children}
        </section>
    );
}

/** One fact: what it is at the start of the line, its value at the end. */
export function Fact({ label, children, className = 'text-text' }: { label: string; children: ReactNode; className?: string }) {
    return (
        <div className="flex items-center justify-between gap-3">
            <span className="text-text-secondary">{label}</span>
            <span className={`text-end ${className}`}>{children}</span>
        </div>
    );
}

export function LinkRow({ icon, label, url }: { icon: ReactNode; label: string; url: string }) {
    return (
        <button
            type="button"
            onClick={() => openExternalUrl(url)}
            className="flex w-full items-center gap-2 rounded-lg border border-border bg-bg px-2 py-1.5 text-start text-sm hover:bg-bg-input"
        >
            <span className="text-text-secondary">{icon}</span>
            <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{label}</span>
                <span className="block truncate text-xs text-text-secondary">{url}</span>
            </span>
            <ExternalLink size={12} className="shrink-0 text-text-secondary" />
        </button>
    );
}

export function TagList({ tags }: { tags: string[] }) {
    return (
        <div className="flex flex-wrap gap-1">
            {tags.map((tag, i) => <span key={i} className="rounded bg-bg-input px-2 py-0.5 text-xs text-text-secondary">{tag}</span>)}
        </div>
    );
}

const CAPABILITY_ICONS: Record<string, typeof Wrench> = {
    tool: Wrench, tools: Wrench, resource: FileText, resources: FileText, prompt: MessageSquare, prompts: MessageSquare,
};

/** What a server or skill offers: tools, resources, prompts. Null when it does not say. */
export function Capabilities({ names }: { names?: string[] | null }) {
    if (!names?.length) return null;
    return (
        <div className="mt-2 flex flex-wrap gap-1">
            {names.map(name => {
                const Icon = CAPABILITY_ICONS[name.toLowerCase()];
                return (
                    <span key={name} className="inline-flex items-center gap-1 rounded-full bg-accent/10 px-1.5 py-0.5 text-[10px] font-medium text-accent">
                        {Icon && <Icon size={11} />}
                        {name}
                    </span>
                );
            })}
        </div>
    );
}
