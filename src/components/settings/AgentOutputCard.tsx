/**
 * Settings > Agent Access > Output: how tool results read in the agent.
 *
 * format: the text block agents read (JSON, or Markdown tables for CLI agents).
 * detail and fields: how much each search row carries. Structured results
 * (structuredContent) always follow the published output schema.
 */
import React from 'react';
import { useTranslation } from 'react-i18next';
import { SlidersHorizontal } from 'lucide-react';

type Api = NonNullable<NonNullable<Window['electronAPI']>['mcp']>;

interface Props {
    api: Api;
    status: McpServerStatus;
    busy: boolean;
    run: (action: () => Promise<McpServerStatus | null>) => void;
}

const CARD = 'rounded-xl border border-border bg-bg-card p-4 space-y-4';

export function AgentOutputCard({ api, status, busy, run }: Props) {
    const { t } = useTranslation();
    const output = status.output;
    const save = (next: Partial<McpOutputSettings>) => run(() => api.setOutput({ ...output, ...next }));
    const allFields = output.fields.length === 0;
    const toggleField = (field: string, on: boolean) => {
        const current = allFields ? status.outputFields : output.fields;
        const next = on ? [...current, field] : current.filter(f => f !== field);
        // Every field ticked means "all", stored as an empty list so new fields show up too.
        // An empty list cannot also mean "none", so the last ticked field cannot be unticked.
        if (next.length === 0) return;
        save({ fields: next.length === status.outputFields.length ? [] : next });
    };
    const isLastTicked = (field: string) => !allFields && output.fields.length === 1 && output.fields[0] === field;

    const radio = (name: string, value: string, checked: boolean, label: string, onPick: () => void) => (
        <label key={value} className="flex items-center gap-2 cursor-pointer text-sm">
            <input type="radio" name={name} value={value} checked={checked} disabled={busy} onChange={onPick} className="accent-accent" />
            {label}
        </label>
    );

    return (
        <div className={CARD}>
            <h4 className="font-medium flex items-center gap-2">
                <SlidersHorizontal size={16} className="text-text-secondary" />
                {t('settings.agentAccess.output.title')}
            </h4>
            <div className="grid gap-4 sm:grid-cols-2">
                <fieldset className="space-y-1">
                    <legend className="text-xs font-medium text-text-secondary mb-1">{t('settings.agentAccess.output.format')}</legend>
                    {radio('mcpFormat', 'json', output.format === 'json', t('settings.agentAccess.output.json'), () => save({ format: 'json' }))}
                    {radio('mcpFormat', 'markdown', output.format === 'markdown', t('settings.agentAccess.output.markdown'), () => save({ format: 'markdown' }))}
                </fieldset>
                <fieldset className="space-y-1">
                    <legend className="text-xs font-medium text-text-secondary mb-1">{t('settings.agentAccess.output.detail')}</legend>
                    {radio('mcpDetail', 'compact', output.detail === 'compact', t('settings.agentAccess.output.compact'), () => save({ detail: 'compact' }))}
                    {radio('mcpDetail', 'full', output.detail === 'full', t('settings.agentAccess.output.full'), () => save({ detail: 'full' }))}
                </fieldset>
            </div>
            <fieldset>
                <legend className="text-xs font-medium text-text-secondary mb-1">{t('settings.agentAccess.output.fields')}</legend>
                <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {status.outputFields.map(field => (
                        <label key={field} className="flex items-center gap-1.5 text-xs cursor-pointer">
                            <input
                                type="checkbox"
                                checked={allFields || output.fields.includes(field)}
                                disabled={busy || isLastTicked(field)}
                                title={isLastTicked(field) ? t('settings.agentAccess.output.lastField') : undefined}
                                onChange={(e) => toggleField(field, e.target.checked)}
                                className="accent-accent"
                            />
                            <code>{field}</code>
                        </label>
                    ))}
                </div>
            </fieldset>
            <p className="text-xs text-text-secondary">{t('settings.agentAccess.output.hint')}</p>
        </div>
    );
}
