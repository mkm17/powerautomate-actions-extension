import { getRuleCatalog, lintFlow, PREDEFINED_PROFILES, resolveLinterConfig } from "pplint";
import type { ConfigProfile, RuleMeta, RuleReport } from "pplint";
import { ICurrentFlow } from "./FlowService";

export type LintSeverity = "error" | "warning" | "info";

export const LINT_PROFILES: ConfigProfile[] = ["recommended", "strict", "relaxed", "enterprise"];
export const DEFAULT_LINT_CONFIG = { profile: "recommended" };

export interface ILintIssue {
    severity: LintSeverity;
    rule: string;
    message: string;
    path: string;
    actionName?: string;
}

export interface ILintResult {
    issues: ILintIssue[];
    error?: string;
}

// A rule as the settings screen shows it: enabled or not, and its severity override ('default' keeps the profile's).
export interface ILintRuleSetting {
    name: string;
    description: string;
    enabled: boolean;
    severity: LintSeverity | "default";
}

type RuleEntry = string | { name: string; severity?: LintSeverity;[key: string]: unknown };

const SEVERITY_ORDER: Record<LintSeverity, number> = { error: 0, warning: 1, info: 2 };

export class LintService {

    // The config has the format of a .pplintrc.json file; an empty one means the recommended profile.
    public static parseConfig(configText?: string): { config?: Record<string, any>; error?: string } {
        if (!configText || configText.trim() === "") {
            return { config: { ...DEFAULT_LINT_CONFIG } };
        }
        try {
            const config = JSON.parse(configText);
            if (!config || typeof config !== "object" || Array.isArray(config)) {
                return { error: "The lint configuration must be a JSON object." };
            }
            return { config };
        } catch (e) {
            return { error: `The lint configuration is not valid JSON: ${(e as Error).message}` };
        }
    }

    public async lint(flow: ICurrentFlow, configText?: string): Promise<ILintResult> {
        const { config, error } = LintService.parseConfig(configText);
        if (error || !config) {
            return { issues: [], error };
        }
        try {
            const flowExport = JSON.stringify({
                name: flow.flowId,
                properties: {
                    displayName: flow.displayName,
                    definition: flow.definition,
                    connectionReferences: flow.connectionReferences
                }
            });
            const reports = await lintFlow(resolveLinterConfig(config), flowExport);
            return { issues: reports.map(LintService.toIssue).sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]) };
        } catch (e) {
            return { issues: [], error: `Linting failed: ${(e as Error).message}` };
        }
    }

    public static toIssue(report: RuleReport): ILintIssue {
        const actionMatch = /^(?:actions|triggers)\.([^.]+)/.exec(report.propPath || "");
        return {
            severity: (report.severity as LintSeverity) || "warning",
            rule: report.rule?.name || "",
            message: report.message,
            path: report.propPath,
            actionName: actionMatch ? actionMatch[1] : undefined
        };
    }

    public getRuleCatalog(): Promise<RuleMeta[]> {
        return getRuleCatalog();
    }

    public static getProfileRules(profile: string): RuleEntry[] {
        const profileConfig = PREDEFINED_PROFILES[profile as ConfigProfile];
        return ((profileConfig?.rules || []) as RuleEntry[]);
    }

    // The rules a config enables: its own rule list, or else its profile's, minus disabledRules.
    public static getRuleSettings(config: Record<string, any>, catalog: RuleMeta[]): ILintRuleSetting[] {
        const entries: RuleEntry[] = Array.isArray(config.rules) ? config.rules : LintService.getProfileRules(config.profile || "recommended");
        const disabled: string[] = Array.isArray(config.disabledRules) ? config.disabledRules : [];
        const byName = new Map(entries.map(entry => typeof entry === "string" ? [entry, undefined] : [entry.name, entry.severity]));
        return catalog.map(meta => ({
            name: meta.name,
            description: meta.docs?.description || "",
            enabled: byName.has(meta.name) && !disabled.includes(meta.name),
            severity: byName.get(meta.name) || "default"
        }));
    }

    // Writes the rule settings back as an explicit rule list, keeping every other key of the config.
    public static applyRuleSettings(config: Record<string, any>, rules: ILintRuleSetting[]): Record<string, any> {
        const existing: RuleEntry[] = Array.isArray(config.rules) ? config.rules : LintService.getProfileRules(config.profile || "recommended");
        const existingByName = new Map(existing.map(entry => [typeof entry === "string" ? entry : entry.name, entry]));
        const updated: Record<string, any> = { ...config };
        delete updated.disabledRules;
        updated.rules = rules.filter(rule => rule.enabled).map(rule => {
            const previous = existingByName.get(rule.name);
            const options = previous && typeof previous === "object" ? { ...previous } : { name: rule.name };
            if (rule.severity === "default") {
                delete options.severity;
            } else {
                options.severity = rule.severity;
            }
            return Object.keys(options).length === 1 ? rule.name : options;
        });
        return updated;
    }

    // Choosing a profile starts from that profile's own rules again.
    public static applyProfile(config: Record<string, any>, profile: string): Record<string, any> {
        const updated: Record<string, any> = { ...config, profile };
        delete updated.rules;
        delete updated.disabledRules;
        return updated;
    }
}
