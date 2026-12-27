/**
 * Text box for a comma separated list of tags.
 *
 * It keeps the text exactly as typed. Building the text from the tag list on each
 * key would remove a trailing comma or space, so a second tag could never start.
 * The parent still gets the new list on each key, so filters work while typing.
 *
 * When the parent changes the list itself ("Clear filters"), its list wins.
 */
import React, { useState } from 'react';

export const parseTags = (text: string): string[] =>
    Array.from(new Set(text.split(',').map(tag => tag.trim()).filter(Boolean)));

const sameTags = (a: string[], b: string[]) => a.length === b.length && a.every((tag, i) => tag === b[i]);

type TagInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type'> & {
    value: string[];
    onChange: (tags: string[]) => void;
};

export function TagInput({ value, onChange, onBlur, onKeyDown, ...rest }: TagInputProps) {
    const [typed, setTyped] = useState('');
    const text = sameTags(parseTags(typed), value) ? typed : value.join(', ');

    return (
        <input
            {...rest}
            type="text"
            value={text}
            onChange={e => {
                const tags = parseTags(e.target.value);
                setTyped(e.target.value);
                if (!sameTags(tags, value)) onChange(tags);
            }}
            onBlur={e => {
                setTyped(value.join(', '));
                onBlur?.(e);
            }}
            onKeyDown={e => {
                // Enter ends a tag here. It must not save the form around the box.
                if (e.key === 'Enter' && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    setTyped(value.join(', '));
                }
                onKeyDown?.(e);
            }}
        />
    );
}
