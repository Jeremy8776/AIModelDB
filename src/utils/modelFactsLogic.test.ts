import { describe, expect, it } from 'vitest';
import { model } from '../services/mcp/agentFixtures.test-utils';
import { NO_FILTERS } from '../hooks/useUIState';
import { applySidebarFilters } from './filterLogic';
import { memoryFit, memoryNeededGb } from './memoryFit';
import { capabilityTag, hasCapability } from './modelCapabilities';
import { parseContextTokens, parseNumberTest, parseParameterCount, shortCount } from './modelNumbers';
import { isRetired, mergeRetirements, nextRetirement, retiresSoon } from './retirement';

const open = { weights_available: true, api_available: false, on_premise_friendly: true };

describe('numbers in text', () => {
    it.each([['70B', 70e9], ['8x7B', 56e9], ['1.5T', 1.5e12], ['7 billion', 7e9], ['1,048,576', 1048576], ['', null], ['unknown', null]])('reads %s', (text, value) => {
        expect(parseParameterCount(text)).toBe(value);
    });
    it('treats a context of 0 as not known', () => expect(parseContextTokens('0')).toBeNull());
    it('reads a typed test', () => {
        expect(parseNumberTest('>1m', '>=')).toEqual({ op: '>', value: 1e6 });
        expect(parseNumberTest('200k', '>=')).toEqual({ op: '>=', value: 200000 });
        expect(parseNumberTest('lots', '>=')).toBeNull();
    });
    it('writes short counts', () => expect([1048576, 131072, 7.5e9].map(shortCount)).toEqual(['1M', '131K', '7.5B']));
});

describe('memory estimate', () => {
    const llm = (parameters: string) => model({ id: parameters, domain: 'LLM', parameters, hosting: open });
    it('counts chat models at 4 bits and others at 16 bits', () => {
        expect(memoryNeededGb(llm('7B'))).toBeCloseTo(5.55);
        expect(memoryNeededGb({ ...llm('7B'), domain: 'ImageGen' })).toBeCloseTo(15.7);
    });
    it('says fits, tight or too big', () => {
        expect(memoryFit(llm('7B'), 24)).toBe('fits');
        expect(memoryFit(llm('32B'), 24)).toBe('tight');
        expect(memoryFit(llm('70B'), 24)).toBe('too-big');
    });
    it('says nothing without a size, open weights or a setting', () => {
        expect(memoryFit(model({ id: 'a', parameters: '7B', hosting: { ...open, weights_available: false } }), 24)).toBeNull();
        expect(memoryFit(model({ id: 'a', parameters: null, hosting: open }), 24)).toBeNull();
        expect(memoryFit(llm('7B'), null)).toBeNull();
    });
});

describe('retirement dates', () => {
    const now = new Date('2027-01-01T12:00:00Z');
    it('takes the first host to stop, and ignores hosts without a date', () => {
        const retirements = [{ host: 'A', date: '2027-06-01' }, { host: 'B', date: '2027-02-01' }, { host: 'C', date: null }];
        expect(nextRetirement({ retirements })?.host).toBe('B');
        expect(nextRetirement({ retirements: [{ host: 'C', date: null }] })).toBeNull();
    });
    it('knows soon from past', () => {
        expect(retiresSoon({ host: 'A', date: '2027-03-01' }, now)).toBe(true);
        expect(retiresSoon({ host: 'A', date: '2027-09-01' }, now)).toBe(false);
        expect(isRetired({ host: 'A', date: '2027-01-01' }, now)).toBe(true);
    });
    it('clears a date that its host withdrew, and keeps the other hosts', () => {
        const stored = [{ host: 'A', date: '2027-06-01' }, { host: 'B', date: '2027-02-01' }];
        expect(mergeRetirements(stored, [{ host: 'A', date: null }])).toEqual([stored[1]]);
        expect(mergeRetirements([stored[0]], [{ host: 'A', date: null }])).toBeUndefined();
    });
});

describe('capabilities', () => {
    it('reads every spelling', () => {
        expect(hasCapability({ tags: ['Function-Calling'] }, 'tools')).toBe(true);
        expect(hasCapability({ tags: [capabilityTag('reasoning')] }, 'reasoning')).toBe(true);
        expect(hasCapability({ tags: ['toolbox'] }, 'tools')).toBe(false);
    });
});

describe('sidebar filters', () => {
    const list = [
        model({ id: 'big', context_window: '1M' }),
        model({ id: 'small', context_window: '8K' }),
        model({ id: 'unknown', context_window: null }),
    ];
    it('leaves models without a value out and counts them', () => {
        const result = applySidebarFilters(list, { ...NO_FILTERS, minContext: 100_000 });
        expect(result.list.map(m => m.id)).toEqual(['big']);
        expect(result.unknown).toBe(1);
    });
    it('changes nothing when no filter is set', () => {
        expect(applySidebarFilters(list, NO_FILTERS)).toEqual({ list, unknown: 0 });
    });
});
