import { act, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { UndoToast, type UndoToastData } from './UndoToast';

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

const closed = vi.fn();
function Parent() {
    const [data, setData] = useState<UndoToastData | null>({ message: 'Deleted', onUndo: () => {}, duration: 1000 });
    return <UndoToast data={data} onClose={() => { closed(); setData(null); }} />;
}

it('closes once when the time is over, without a React error', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { container } = render(<Parent />);
    act(() => { vi.advanceTimersByTime(900); });
    expect(container.textContent).toContain('Deleted');
    act(() => { vi.advanceTimersByTime(2000); });
    expect(container.textContent).toBe('');
    expect(closed).toHaveBeenCalledTimes(1);
    expect(error).not.toHaveBeenCalled();
});
