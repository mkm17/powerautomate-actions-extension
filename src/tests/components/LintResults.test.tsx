import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import LintResults from '../../components/LintResults';
import { ILintIssue } from '../../services/LintService';

const issues: ILintIssue[] = [
    { severity: 'error', rule: 'no-hardcoded-secrets', message: 'Hardcoded password', path: 'actions.HTTP', actionName: 'HTTP' },
    { severity: 'warning', rule: 'empty-branch', message: 'Empty else branch', path: 'actions.Check' },
];

describe('LintResults', () => {
    it('collapses and expands the issues', () => {
        render(<LintResults issues={issues} />);
        expect(screen.getByText('Hardcoded password')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { expanded: true }));
        expect(screen.queryByText('Hardcoded password')).not.toBeInTheDocument();
        expect(screen.getByText(/Lint results/)).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { expanded: false }));
        expect(screen.getByText('Empty else branch')).toBeInTheDocument();
    });

    it('shows the action of an issue as a link', () => {
        const onSelectAction = jest.fn();
        render(<LintResults issues={issues} onSelectAction={onSelectAction} />);

        fireEvent.click(screen.getByText('HTTP'));

        expect(onSelectAction).toHaveBeenCalledWith('HTTP');
    });
});
