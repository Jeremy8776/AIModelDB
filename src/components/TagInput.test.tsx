import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { TagInput } from './TagInput';

function Filters({ onChange = () => { }, onSubmit = () => { } }: { onChange?: (tags: string[]) => void; onSubmit?: () => void }) {
    const [tags, setTags] = useState<string[]>([]);
    return (
        <form onSubmit={onSubmit}>
            <TagInput aria-label="tags" value={tags} onChange={next => { setTags(next); onChange(next); }} />
            <button type="button" onClick={() => setTags([])}>clear</button>
        </form>
    );
}
const box = () => screen.getByLabelText<HTMLInputElement>('tags');
const type = (value: string) => fireEvent.change(box(), { target: { value } });

describe('TagInput', () => {
    it('keeps commas and spaces while typing, and filters on each key', () => {
        const onChange = vi.fn();
        render(<Filters onChange={onChange} />);
        for (const text of ['a', 'a,', 'a, ', 'a, b', 'a, b c']) {
            type(text);
            expect(box().value).toBe(text);
        }
        expect(onChange.mock.calls.map(([tags]) => tags)).toEqual([['a'], ['a', 'b'], ['a', 'b c']]);
    });

    it('follows the parent when it clears the list', () => {
        render(<Filters />);
        type('a, b,');
        fireEvent.click(screen.getByText('clear'));
        expect(box().value).toBe('');
    });

    it('tidies the text on blur, and Enter does not submit the form', () => {
        render(<Filters />);
        type('a,, b ,');
        expect(fireEvent.keyDown(box(), { key: 'Enter' })).toBe(false); // prevented
        expect(box().value).toBe('a, b');
        type('a, b, ');
        fireEvent.blur(box());
        expect(box().value).toBe('a, b');
    });
});
