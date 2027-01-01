import { act, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { LIGHT_THEME } from '../data/themes/light';
import { SYSTEM_PRESETS } from '../data/themePresets';
import { modeOf, textOn } from '../utils/themeColors';
import { FOLLOW_SYSTEM, ThemeProvider, useTheme } from './ThemeContext';

let isLight = false;
let onChange: (() => void) | undefined;

beforeEach(() => {
    isLight = false;
    onChange = undefined;
    vi.mocked(localStorage.getItem).mockReturnValue(null);
    window.matchMedia = vi.fn(() => ({
        get matches() { return isLight; },
        addEventListener: (_: string, listener: () => void) => { onChange = listener; },
        removeEventListener: vi.fn(),
    })) as never;
});

function Probe() {
    const { theme, applyPreset, setCustomColors, customColors } = useTheme();
    return (
        <>
            <output>{theme}</output>
            {SYSTEM_PRESETS.map(preset => <button key={preset.id} onClick={() => applyPreset(preset)}>{preset.id}</button>)}
            <button onClick={() => setCustomColors({ ...customColors, background: '#ffffff' })}>white</button>
        </>
    );
}

const mode = () => document.documentElement.getAttribute('data-theme');
const press = (name: string) => act(() => { screen.getByRole('button', { name }).click(); });

describe('light and dark', () => {
    it('follow the background colour, also one that the user picked', () => {
        render(<ThemeProvider><Probe /></ThemeProvider>);
        expect(mode()).toBe('dark');
        press('white');
        expect(mode()).toBe('light');
        press('retro');
        expect(mode()).toBe('dark');
        press('sketch');
        expect(mode()).toBe('light');
    });

    it('follow the system while that preset is on, and not after', () => {
        render(<ThemeProvider><Probe /></ThemeProvider>);
        press(FOLLOW_SYSTEM);
        expect(mode()).toBe('dark');
        isLight = true;
        act(() => onChange?.());
        expect(mode()).toBe('light');
        expect(document.documentElement.style.getPropertyValue('--bg')).toBe(LIGHT_THEME.colors!.background);
    });
});

describe('theme colours', () => {
    it('reads a mode from a full colour only', () => {
        expect([modeOf('#000'), modeOf('#f5f3ef'), modeOf('#f')]).toEqual(['dark', 'light', null]);
    });
    it('puts black text on a pale accent', () => {
        expect([textOn('#8b5cf6'), textOn('#4ade80')]).toEqual(['#ffffff', '#000000']);
    });
});
