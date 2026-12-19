import React from 'react';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import PplintSettings, { groupRules, PROFILE_DESCRIPTIONS } from '../../components/PplintSettings';
import { LintService } from '../../services/LintService';

const catalog = [
    { name: 'descriptive-action-names', docs: { description: 'Ensures action names are descriptive.' } },
    { name: 'no-hardcoded-secrets', docs: { description: 'Detects likely hardcoded secrets.' } },
    { name: 'some-new-rule', docs: { description: 'A rule this screen does not know yet.' } },
];

const getRuleCatalog = jest.fn();
const lintService = { getRuleCatalog } as unknown as LintService;

describe('PplintSettings', () => {
    beforeEach(() => { getRuleCatalog.mockResolvedValue(catalog); });

    it('shows what each rule checks, grouped by topic', async () => {
        render(<PplintSettings configText="" onSave={jest.fn()} lintService={lintService} />);

        expect(await screen.findByText('Ensures action names are descriptive.')).toBeInTheDocument();
        expect(screen.getByText('Detects likely hardcoded secrets.')).toBeInTheDocument();
        expect(screen.getByText('Naming')).toBeInTheDocument();
        expect(screen.getByText('Security')).toBeInTheDocument();
        expect(screen.getByText('Other')).toBeInTheDocument();
    });

    it('describes the selected profile', async () => {
        render(<PplintSettings configText='{ "profile": "relaxed" }' onSave={jest.fn()} lintService={lintService} />);

        expect(await screen.findByText(PROFILE_DESCRIPTIONS.relaxed)).toBeInTheDocument();
    });

    it('puts rules it does not know in the Other group', () => {
        const groups = groupRules([{ name: 'empty-branch' }, { name: 'brand-new' }]);

        expect(groups).toEqual([
            { title: 'Structure and reliability', rules: [{ name: 'empty-branch' }] },
            { title: 'Other', rules: [{ name: 'brand-new' }] },
        ]);
    });
});
