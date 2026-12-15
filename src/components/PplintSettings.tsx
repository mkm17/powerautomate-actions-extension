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

    return <div>
        <Text variant="medium" block style={{ marginBottom: 8 }}>
            Rules used by "Lint flow" in the Current Flow tab. The JSON below has the format of a .pplintrc.json file.
        </Text>
        {message && <MessageBar messageBarType={message.type} onDismiss={() => setMessage(null)}>{message.text}</MessageBar>}
        <Dropdown
            label="Profile"
            options={PROFILE_OPTIONS}
            selectedKey={parsed.config?.profile || 'recommended'}
            disabled={!parsed.config}
            onChange={(e, option) => option && parsed.config && updateConfig(LintService.applyProfile(parsed.config, option.key as string))}
        />
        <div style={{ margin: '12px 0' }}>
            {parsed.config && rules.map(rule => <div key={rule.name} style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 6 }}>
                <Checkbox
                    checked={rule.enabled}
                    onChange={(e, checked) => changeRule(rule.name, { enabled: !!checked })}
                    title={rule.description}
                    label={rule.name}
                    styles={{ root: { flex: 1 } }}
                />
                <Dropdown
                    options={SEVERITY_OPTIONS}
                    selectedKey={rule.severity}
                    disabled={!rule.enabled}
                    onChange={(e, option) => option && changeRule(rule.name, { severity: option.key as ILintRuleSetting['severity'] })}
                    styles={{ root: { width: 140 } }}
                />
            </div>)}
        </div>
        <TextField
            label="Configuration (JSON)"
            multiline
            autoAdjustHeight
            value={draft}
            onChange={(e, value) => { setDraft(value || ''); setMessage(null); }}
            errorMessage={parsed.error}
            styles={{ field: { fontFamily: 'Consolas, monospace', fontSize: 12 } }}
        />
        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <PrimaryButton text="Save lint settings" onClick={save} disabled={!!parsed.error} />
            <DefaultButton text="Reset to recommended" onClick={() => updateConfig({ ...DEFAULT_LINT_CONFIG })} />
        </div>
    </div>;
};

export default PplintSettings;
