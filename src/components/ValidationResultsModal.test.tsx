/** Validation results: the headings of the change log table. */
import React from 'react';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import type { ValidationSummary } from '../types/validation';

vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

import { ValidationResultsModal } from './ValidationResultsModal';

const summary: ValidationSummary = {
    totalModels: 1, modelsUpdated: 1, errors: 0, webSearchUsed: false,
    fieldsUpdated: { description: 0, parameters: 0, context_window: 0, license: 1, release_date: 0, tags: 0, pricing: 0, other: 0 },
    updates: [],
};

describe('ValidationResultsModal', () => {
    // jsdom does no layout. A browser centres a th unless the th itself is aligned, so check the class there.
    it('aligns every heading to the start, like the values below it', () => {
        render(<ValidationResultsModal isOpen onClose={() => {}} summary={summary} />);
        const headings = screen.getAllByRole('columnheader');
        expect(headings.map(heading => heading.textContent)).toEqual(
            ['model', 'field', 'oldValue', 'newValue'].map(key => `validationResults.${key}`));
        headings.forEach(heading => expect(heading).toHaveClass('text-start'));
    });
});
