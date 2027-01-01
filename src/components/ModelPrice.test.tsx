/** The table, the comparison header and the detail panel show a price with its unit, and an unknown count as a dash. */
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import '../i18n';
import { model } from '../services/mcp/agentFixtures.test-utils';
import type { Pricing } from '../types';
import { settingsWrapper } from '../hooks/settings.test-utils';
import { DetailHeader } from './detail/DetailHeader';
import { PricingSection } from './detail/PricingSection';
import { ModelRow } from './ModelRow';
import { TableHeader } from './table/TableHeader';

const pricing = [{ model: 'Sonnet', input: 3, output: 15, unit: '1M tokens', currency: 'USD' }, { flat: 20, unit: 'month', currency: 'USD' }] as Pricing[];
const { Wrapper } = settingsWrapper({ currency: 'USD' });
const row = (over: Parameters<typeof model>[0]) =>
    render(<ModelRow m={model(over)} onOpen={() => { }} />, { wrapper: Wrapper }).container.textContent;

describe('prices', () => {
    it('show the unit in the table row', () => {
        const text = row({ pricing });
        expect(text).toContain('$6.00/1M blended');
        expect(text).toContain('$20.00/mo');
    });

    it('say Free for zero, and Local only for weights that can be downloaded', () => {
        const hosting = (weights_available: boolean) => ({ weights_available, api_available: true, on_premise_friendly: weights_available });
        const zero = [{ input: 0, output: 0, unit: '1M tokens', currency: 'USD' }] as Pricing[];
        expect(row({ pricing: zero, hosting: hosting(false) })).toContain('Free');
        expect(row({ pricing: zero, hosting: hosting(false) })).not.toMatch(/Local|\$0/);
        const local = row({ pricing: [], hosting: hosting(true), tags: ['webgpu', 'dataset:GBaker/MedQA', '24GB VRAM'] });
        expect(local).toContain('Local24GB VRAM');
        expect(local).not.toContain('Free');
    });

    it('name the source and the day in the detail panel, with a link', () => {
        const sourced = [{ ...pricing[0], source: 'OpenRouter', checkedAt: '2027-01-01', url: 'https://openrouter.ai/acme/one' }] as Pricing[];
        render(<PricingSection model={model({ pricing: sourced })} />, { wrapper: Wrapper });
        expect(screen.getByRole('link', { name: /OpenRouter price, read on/ })).toHaveProperty('href', 'https://openrouter.ai/acme/one');
    });

    it('show input and output with the unit once in the detail panel', () => {
        const { container } = render(<PricingSection model={model({ pricing })} />, { wrapper: Wrapper });
        expect(container.textContent).toContain('$3.00 input / $15.00 output');
        expect(container.textContent?.match(/per 1M tokens/g)).toHaveLength(1);
        expect(container.textContent).not.toMatch(/1K|request/);
    });

    it('sort by price, not by size, from the price column', () => {
        const onSortChange = vi.fn();
        render(<TableHeader sortKey="recent" sortDirection="desc" onSortChange={onSortChange} theme="dark" />);
        fireEvent.click(screen.getByRole('button', { name: /pricing/i }));
        expect(onSortChange).toHaveBeenCalledWith('pricing', 'desc');
    });
});

describe('download counts', () => {
    const header = (downloads: number | null) => render(
        <DetailHeader model={model({ downloads })} modelDetails={null} loadingDetails={false} onClose={() => { }} onDelete={() => { }} />, { wrapper: Wrapper }
    ).container.textContent;

    it('show a dash when unknown and 0 when really 0', () => {
        expect(row({ downloads: null })).toContain('· —');
        expect(row({ downloads: 0 })).toContain('· 0');
        expect(header(null)).toContain('— downloads');
        expect(header(0)).toContain('0 downloads');
    });
});
