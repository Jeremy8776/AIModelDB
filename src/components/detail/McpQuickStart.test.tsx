import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { server } from '../../services/mcp/agentFixtures.test-utils';
import { hasQuickStart, McpQuickStart } from './McpQuickStart';

const local = server({ packages: [{ registryType: 'npm', identifier: '@acme/fs', environmentVariables: [{ name: 'API_KEY', isRequired: true }, { name: 'DEBUG' }] }] });

it('shows the plain command and the config of the chosen agent', () => {
    render(<McpQuickStart server={local} />);
    expect(screen.getByText('npx -y @acme/fs')).toBeTruthy();
    expect(screen.getByText(/^claude mcp add/)).toBeTruthy();
    expect(screen.getByText(/^Optional settings/)).toBeTruthy();
    fireEvent.click(screen.getByRole('combobox'));
    fireEvent.click(screen.getByRole('option', { name: /VS Code/ }));
    expect(screen.getByText(/"servers"/).textContent).toContain('<API_KEY>');
});

it('has nothing to show without a package or an endpoint', () => {
    expect(hasQuickStart(server())).toBe(false);
    expect(hasQuickStart(local)).toBe(true);
});
