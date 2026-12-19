import { useCallback, useEffect, useMemo, useState } from "react";
import { Checkbox, DefaultButton, Dropdown, IDropdownOption, MessageBar, MessageBarType, PrimaryButton, Text, TextField } from "@fluentui/react";
import type { RuleMeta } from "pplint";
import { DEFAULT_LINT_CONFIG, ILintRuleSetting, LINT_PROFILES, LintService } from "../services/LintService";

export interface IPplintSettingsProps {
    configText: string;
    onSave: (configText: string) => void;
    lintService: LintService;
}

const SEVERITY_OPTIONS: IDropdownOption[] = [
    { key: 'default', text: 'Profile default' },
    { key: 'error', text: 'Error' },
    { key: 'warning', text: 'Warning' },
    { key: 'info', text: 'Info' },
];

const SEVERITY_HELP = 'Severity of what the rule finds. "Profile default" uses the level the profile gives this kind of rule; Error, Warning and Info override it.';

// What each profile changes; pplint itself has no description for them.
export const PROFILE_DESCRIPTIONS: Record<string, string> = {
    recommended: 'Balanced defaults. Security problems are errors, naming and structure warnings, performance hints info. Actions and triggers in PascalCase (triggers start with "When"), variables in camelCase with a "var" prefix.',
    strict: 'Everything except performance hints is an error. Stricter names: actions start with a verb (Get, Set, Create, Update, Delete, Send...), 8-40 characters, flow names may not start with Test, Copy or Temp. Also checks that action names do not start with the action type.',
    relaxed: 'Mostly hints: security problems are warnings, everything else info. Any name casing is accepted.',
    enterprise: 'snake_case action and trigger names (triggers start with "when_"), variables in SCREAMING_SNAKE_CASE with a "VAR_" prefix. Naming and security problems are errors. Also checks that action names do not start with the action type.',
};

// pplint gives every rule the same category, so the screen groups them by what they check.
const RULE_GROUPS: { title: string; rules: string[] }[] = [
    { title: 'Naming', rules: ['descriptive-action-names', 'descriptive-flow-names', 'trigger-naming-conventions', 'variable-naming-conventions', 'no-action-type-in-name'] },
    { title: 'Security', rules: ['no-hardcoded-secrets', 'no-literal-auth-header', 'http-request-trigger', 'no-anonymous-http-trigger'] },
    { title: 'Structure and reliability', rules: ['empty-branch', 'no-orphaned-actions', 'max-nesting-depth', 'request-trigger-needs-response', 'no-leftover-static-result', 'parse-json-requires-schema', 'no-unused-variable'] },
    { title: 'Performance', rules: ['foreach-concurrency-set', 'no-nested-foreach', 'require-trigger-conditions'] },
];

export const groupRules = <T extends { name: string }>(rules: T[]): { title: string; rules: T[] }[] => {
    const grouped = RULE_GROUPS.map(group => ({ title: group.title, rules: rules.filter(rule => group.rules.includes(rule.name)) }));
    const known = new Set(RULE_GROUPS.flatMap(group => group.rules));
    grouped.push({ title: 'Other', rules: rules.filter(rule => !known.has(rule.name)) });
    return grouped.filter(group => group.rules.length > 0);
};

const PROFILE_OPTIONS: IDropdownOption[] = LINT_PROFILES.map(profile => ({ key: profile, text: profile }));

const format = (config: Record<string, any>) => JSON.stringify(config, null, 2);

// The pplint configuration as a profile and rule list, and as raw .pplintrc.json text: both edit the same setting.
const PplintSettings: React.FC<IPplintSettingsProps> = ({ configText, onSave, lintService }) => {
    const [catalog, setCatalog] = useState<RuleMeta[]>([]);
    const [draft, setDraft] = useState<string>(configText || format(DEFAULT_LINT_CONFIG));
    const [message, setMessage] = useState<{ text: string; type: MessageBarType } | null>(null);

    useEffect(() => { lintService.getRuleCatalog().then(setCatalog); }, [lintService]);
    useEffect(() => { setDraft(configText || format(DEFAULT_LINT_CONFIG)); }, [configText]);

    const parsed = useMemo(() => LintService.parseConfig(draft), [draft]);
    const rules = useMemo(() => parsed.config ? LintService.getRuleSettings(parsed.config, catalog) : [], [parsed, catalog]);

    const updateConfig = useCallback((config: Record<string, any>) => {
        setDraft(format(config));
        setMessage(null);
    }, []);

    const changeRule = useCallback((name: string, change: Partial<ILintRuleSetting>) => {
        if (!parsed.config) { return; }
        updateConfig(LintService.applyRuleSettings(parsed.config, rules.map(rule => rule.name === name ? { ...rule, ...change } : rule)));
    }, [parsed, rules, updateConfig]);

    const save = useCallback(() => {
        if (parsed.error) {
            setMessage({ text: parsed.error, type: MessageBarType.error });
            return;
        }
        onSave(draft);
        setMessage({ text: 'Lint settings saved', type: MessageBarType.success });
    }, [parsed, draft, onSave]);

    const profile = parsed.config?.profile || 'recommended';

    return <div style={{ textAlign: 'left' }}>
        <Text variant="medium" block style={{ marginBottom: 8 }}>
            Rules used by "Lint flow" in the Flow tab. Pick a profile, then turn single rules on or off and change their severity; the JSON at the bottom shows the result in the .pplintrc.json format.
        </Text>
        {message && <MessageBar messageBarType={message.type} onDismiss={() => setMessage(null)}>{message.text}</MessageBar>}
        <Dropdown
            label="Profile"
            options={PROFILE_OPTIONS}
            selectedKey={profile}
            disabled={!parsed.config}
            onChange={(e, option) => option && parsed.config && updateConfig(LintService.applyProfile(parsed.config, option.key as string))}
        />
        {PROFILE_DESCRIPTIONS[profile] && <Text variant="small" block className="Pplint-Help">{PROFILE_DESCRIPTIONS[profile]}</Text>}
        <div style={{ margin: '12px 0' }}>
            {parsed.config && <div className="Pplint-Rule Pplint-Rule-Header">
                <Text variant="small"><b>Rule</b> (on = checked)</Text>
                <Text variant="small" title={SEVERITY_HELP}><b>Severity</b> ⓘ</Text>
            </div>}
            {parsed.config && groupRules(rules).map(group => <div key={group.title}>
                <Text variant="mediumPlus" block className="Pplint-Group">{group.title}</Text>
                {group.rules.map(rule => <div key={rule.name} className="Pplint-Rule">
                    <div>
                        <Checkbox
                            checked={rule.enabled}
                            onChange={(e, checked) => changeRule(rule.name, { enabled: !!checked })}
                            label={rule.name}
                        />
                        {rule.description && <Text variant="small" block className="Pplint-Help Pplint-Rule-Description">{rule.description}</Text>}
                    </div>
                    <Dropdown
                        options={SEVERITY_OPTIONS}
                        selectedKey={rule.severity}
                        disabled={!rule.enabled}
                        title={SEVERITY_HELP}
                        ariaLabel={`Severity of ${rule.name}`}
                        onChange={(e, option) => option && changeRule(rule.name, { severity: option.key as ILintRuleSetting['severity'] })}
                    />
                </div>)}
            </div>)}
        </div>
        <TextField
            label="Configuration (JSON)"
            multiline
            autoAdjustHeight
            value={draft}
            onChange={(e, value) => { setDraft(value || ''); setMessage(null); }}
            errorMessage={parsed.error}
            description='Same settings as above, as JSON. "profile" picks the base, "rules" lists the rules that run (a name, or { "name", "severity" } plus rule options), "disabledRules" turns rules of the profile off. Edit it to set rule options the list above does not show.'
            styles={{ field: { fontFamily: 'Consolas, monospace', fontSize: 12 } }}
        />
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <PrimaryButton text="Save lint settings" onClick={save} disabled={!!parsed.error} />
            <DefaultButton text="Reset to recommended" onClick={() => updateConfig({ ...DEFAULT_LINT_CONFIG })} />
        </div>
    </div>;
};

export default PplintSettings;
