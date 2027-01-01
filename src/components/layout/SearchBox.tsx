/**
 * The search field with its suggestions.
 *
 * Accessibility: an editable combobox. The focus stays in the field and `aria-activedescendant`
 * names the highlighted suggestion. Nothing is highlighted at first, so Enter alone only closes
 * the list. Escape closes the list and keeps the text.
 */
import React from 'react';
import { Search, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import type { EntityType } from '../../types';
import { SEARCH_OPERATORS, type SearchIssue, type SearchOperator } from '../../utils/searchQuery';
import type { SearchSuggestion } from '../../utils/searchSuggestions';

export interface SearchBoxProps {
    query: string;
    onQueryChange: (query: string) => void;
    inputRef: React.RefObject<HTMLInputElement | null>;
    placeholder: string;
    /** Called only while the list is open. */
    suggest: (query: string, cursor: number) => SearchSuggestion[];
    onOpenResult: (entity: EntityType, id: string) => void;
    /** Filters in the query that were not applied. */
    issues?: SearchIssue[];
}

export function SearchBox({ query, onQueryChange, inputRef, placeholder, suggest, onOpenResult, issues = [] }: SearchBoxProps) {
    const { t } = useTranslation();
    const [isOpen, setIsOpen] = React.useState(false);
    const [isFocused, setIsFocused] = React.useState(false);
    const [cursor, setCursor] = React.useState(0);
    const [active, setActive] = React.useState(-1);
    const listId = React.useId();
    const optionId = (index: number) => `${listId}-${index}`;
    const nextCursor = React.useRef<number | null>(null);

    // `suggest` uses the matches of the deferred query (see AIModelDB), so the text is deferred with it.
    const typed = React.useDeferredValue(query);
    const typedCursor = React.useDeferredValue(cursor);
    const suggestions = React.useMemo(() => (isOpen ? suggest(typed, typedCursor) : []), [isOpen, suggest, typed, typedCursor]);
    const showList = isOpen && suggestions.length > 0;
    const highlighted = active < suggestions.length ? active : -1;

    // A hint puts the cursor behind what it wrote, which is not always the end of the text.
    React.useLayoutEffect(() => {
        if (nextCursor.current === null) return;
        inputRef.current?.setSelectionRange(nextCursor.current, nextCursor.current);
        nextCursor.current = null;
    }, [query, inputRef]);

    React.useEffect(() => {
        if (showList && highlighted >= 0) document.getElementById(`${listId}-${highlighted}`)?.scrollIntoView?.({ block: 'nearest' });
    }, [showList, highlighted, listId]);

    const hintText: Record<SearchOperator, { label: string; detail: string }> = {
        provider: { label: t('searchHints.provider', { defaultValue: 'Provider' }), detail: t('searchHints.providerDesc', { defaultValue: 'Filter models by provider' }) },
        source: { label: t('searchHints.source', { defaultValue: 'Source' }), detail: t('searchHints.sourceDesc', { defaultValue: 'Filter by source catalog' }) },
        domain: { label: t('searchHints.domain', { defaultValue: 'Domain' }), detail: t('searchHints.domainDesc', { defaultValue: 'Filter models by domain' }) },
        tag: { label: t('searchHints.tag', { defaultValue: 'Tag' }), detail: t('searchHints.tagDesc', { defaultValue: 'Filter by tag' }) },
        license: { label: t('searchHints.license', { defaultValue: 'License' }), detail: t('searchHints.licenseDesc', { defaultValue: 'Filter by license' }) },
        context: { label: t('searchHints.context', { defaultValue: 'Context' }), detail: t('searchHints.contextDesc', { defaultValue: 'Models with at least this context, such as context:>200k' }) },
        price: { label: t('searchHints.price', { defaultValue: 'Price' }), detail: t('searchHints.priceDesc', { defaultValue: 'US dollars per 1M tokens, such as price:<1' }) },
        size: { label: t('searchHints.size', { defaultValue: 'Size' }), detail: t('searchHints.sizeDesc', { defaultValue: 'Number of parameters, such as size:<32b' }) },
        downloads: { label: t('searchHints.downloads', { defaultValue: 'Downloads' }), detail: t('searchHints.downloadsDesc', { defaultValue: 'Number of downloads, such as downloads:>1m' }) },
        is: { label: t('searchHints.is', { defaultValue: 'Is' }), detail: t('searchHints.isDesc', { defaultValue: 'Favourite, commercial use, open weights or retiring' }) },
        has: { label: t('searchHints.has', { defaultValue: 'Has' }), detail: t('searchHints.hasDesc', { defaultValue: 'Models with tool use, reasoning or structured output' }) },
    };
    const entityText: Record<EntityType, string> = {
        models: t('entityTabs.models', { defaultValue: 'Models' }),
        mcp: t('entityTabs.mcp', { defaultValue: 'MCP Servers' }),
        skills: t('entityTabs.skills', { defaultValue: 'Skills' }),
    };

    const pick = (suggestion: SearchSuggestion) => {
        if (typed !== query) return; // the list still belongs to the text before the last key
        setActive(-1);
        if (suggestion.kind === 'result') {
            setIsOpen(false);
            onOpenResult(suggestion.entity, suggestion.id);
            return;
        }
        // The list stays open: after "license:" the values are the next step.
        nextCursor.current = suggestion.cursor;
        setCursor(suggestion.cursor);
        onQueryChange(suggestion.query);
        inputRef.current?.focus();
    };

    const handleKeyDown = (e: React.KeyboardEvent) => {
        if (e.nativeEvent.isComposing) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault();
            if (!isOpen) return setIsOpen(true);
            const step = e.key === 'ArrowDown' ? 1 : -1;
            // -1 is the field itself, so the arrows go round through it.
            const places = suggestions.length + 1;
            setActive((highlighted + 1 + step + places) % places - 1);
        } else if (e.key === 'Enter') {
            if (showList && highlighted >= 0) {
                e.preventDefault();
                pick(suggestions[highlighted]);
            } else {
                setIsOpen(false);
            }
        } else if (e.key === 'Escape' && showList) {
            e.preventDefault();
            e.stopPropagation();
            setIsOpen(false);
            setActive(-1);
        }
    };

    // The word that is being typed is not a mistake yet.
    const shownIssues = issues.filter(issue => !isFocused || !query.endsWith(issue.text));

    return (
        <div className="relative w-full max-w-md">
            <div className="flex w-full items-center gap-2 rounded-xl px-3 py-2 border transition-all border-border bg-bg-input text-text placeholder:text-text-secondary focus-within:ring-2 focus-within:ring-accent focus-within:border-transparent">
                <Search className="size-4 opacity-50 flex-shrink-0" aria-hidden="true" />
                <input
                    ref={inputRef}
                    type="text"
                    role="combobox"
                    aria-label={placeholder}
                    aria-autocomplete="list"
                    aria-expanded={showList}
                    aria-controls={showList ? listId : undefined}
                    aria-activedescendant={showList && highlighted >= 0 ? optionId(highlighted) : undefined}
                    autoComplete="off"
                    spellCheck={false}
                    value={query}
                    onChange={e => {
                        setCursor(e.target.selectionStart ?? e.target.value.length);
                        setActive(-1);
                        setIsOpen(true);
                        onQueryChange(e.target.value);
                    }}
                    onSelect={e => setCursor(e.currentTarget.selectionStart ?? query.length)}
                    onFocus={() => { setIsFocused(true); setIsOpen(true); }}
                    onBlur={() => { setIsFocused(false); setIsOpen(false); setActive(-1); }}
                    onKeyDown={handleKeyDown}
                    placeholder={placeholder}
                    className="w-full h-full !bg-transparent text-sm search-input-reset shadow-none appearance-none placeholder:opacity-70"
                />
                {query && (
                    <button
                        type="button"
                        onMouseDown={e => e.preventDefault()}
                        onClick={() => { onQueryChange(''); setCursor(0); inputRef.current?.focus(); }}
                        aria-label={t('header.clearSearch', { defaultValue: 'Clear search' })}
                        title={t('header.clearSearch', { defaultValue: 'Clear search' })}
                        className="shrink-0 rounded p-0.5 text-text-secondary hover:text-text"
                    >
                        <X className="size-4" />
                    </button>
                )}
            </div>
            {shownIssues.length > 0 && (
                <div role="status" className="px-3 pt-1 text-xs text-text-secondary">
                    {shownIssues.map(issue => (
                        <p key={issue.text}>
                            {issue.kind === 'unknown'
                                ? t('header.unknownFilter', { defaultValue: '"{{filter}}:" is not a filter. Filters: {{list}}', filter: issue.operator, list: SEARCH_OPERATORS.map(o => `${o}:`).join(' ') })
                                : t('header.unreadableFilter', { defaultValue: '"{{text}}" was ignored, because its value could not be read.', text: issue.text })}
                        </p>
                    ))}
                </div>
            )}
            {showList && (
                <div
                    id={listId}
                    role="listbox"
                    aria-label={t('header.suggestions', { defaultValue: 'Suggestions' })}
                    className="absolute start-0 end-0 top-11 z-50 max-h-96 overflow-y-auto rounded-lg border border-border bg-bg-card py-1 shadow-xl"
                >
                    {suggestions.map((suggestion, index) => {
                        const hint = suggestion.kind === 'hint' ? hintText[suggestion.operator] : null;
                        const label = suggestion.label ?? hint?.label;
                        const detail = suggestion.detail ?? (suggestion.label ? hint?.label : hint?.detail);
                        return (
                            <div
                                key={suggestion.kind === 'result' ? `${suggestion.entity}-${suggestion.id}` : `hint-${suggestion.query}`}
                                id={optionId(index)}
                                role="option"
                                aria-selected={index === highlighted}
                                onMouseDown={e => e.preventDefault()} // keep the focus in the field
                                onMouseEnter={() => setActive(index)}
                                onClick={() => pick(suggestion)}
                                className={`flex w-full cursor-pointer items-center justify-between gap-3 px-3 py-2 text-start text-sm text-text ${index === highlighted ? 'themed-select-item-active bg-bg-input' : ''}`}
                            >
                                <span className="min-w-0">
                                    <span className="block truncate font-medium"><bdi>{label}</bdi></span>
                                    {detail && <span className="block truncate text-xs text-text-secondary"><bdi>{detail}</bdi></span>}
                                </span>
                                <span className="shrink-0 rounded border border-border px-1.5 py-0.5 text-[10px] uppercase tracking-normal text-text-secondary">
                                    {suggestion.kind === 'result' ? entityText[suggestion.entity] : t('searchHints.badge', { defaultValue: 'Hint' })}
                                </span>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
}
