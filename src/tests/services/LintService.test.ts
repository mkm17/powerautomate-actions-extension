import { LintService, DEFAULT_LINT_CONFIG } from "../../services/LintService";
import { ICurrentFlow } from "../../services/FlowService";

const flow: ICurrentFlow = {
    flowId: "0b6b3f0e-8f8e-4c8e-9d0a-1234567890ab",
    environmentId: "Default-env",
    displayName: "Update items",
    connectionReferences: {},
    definition: {
        $schema: "https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#",
        triggers: { manual: { type: "Request", kind: "Button", inputs: {} } },
        actions: {
            Compose_2: { type: "Compose", inputs: "x", runAfter: {} },
            Send_request: {
                type: "Http",
                inputs: { method: "GET", uri: "https://contoso.com", headers: { Authorization: "Bearer abc.def.ghi" } },
                runAfter: { Compose_2: ["Succeeded"] },
            },
        },
    },
};

describe("LintService", () => {
    const service = new LintService();

    describe("parseConfig", () => {
        it("uses the recommended profile for an empty config", () => {
            expect(LintService.parseConfig("")).toEqual({ config: DEFAULT_LINT_CONFIG });
        });

        it("reports invalid JSON and non-object configs", () => {
            expect(LintService.parseConfig("{ profile:")).toEqual({ error: expect.stringContaining("not valid JSON") });
            expect(LintService.parseConfig("[]")).toEqual({ error: "The lint configuration must be a JSON object." });
        });
    });

    describe("lint", () => {
        it("lints the loaded flow with pplint and lists errors first", async () => {
            const result = await service.lint(flow, "");

            expect(result.error).toBeUndefined();
            expect(result.issues.length).toBeGreaterThan(0);
            expect(result.issues.map(i => i.rule)).toContain("descriptive-action-names");
            const order = { error: 0, warning: 1, info: 2 };
            const severities = result.issues.map(i => order[i.severity]);
            expect(severities).toEqual([...severities].sort((a, b) => a - b));
        });

        it("names the action an issue belongs to", async () => {
            const result = await service.lint(flow, JSON.stringify({ rules: ["descriptive-action-names"] }));

            expect(result.issues.some(i => i.actionName === "Compose_2")).toBe(true);
        });

        it("runs only the rules of the config", async () => {
            const result = await service.lint(flow, JSON.stringify({ rules: ["no-literal-auth-header"] }));

            expect(new Set(result.issues.map(i => i.rule))).toEqual(new Set(["no-literal-auth-header"]));
        });

        it("returns the config error instead of linting", async () => {
            expect(await service.lint(flow, "{")).toEqual({ issues: [], error: expect.stringContaining("not valid JSON") });
        });

        it("reports an unknown rule", async () => {
            const result = await service.lint(flow, JSON.stringify({ rules: ["no-such-rule"] }));

            expect(result.error).toContain("Unknown rule: no-such-rule");
        });
    });

    describe("rule settings", () => {
        let catalog: Awaited<ReturnType<LintService["getRuleCatalog"]>>;

        beforeAll(async () => {
            catalog = await service.getRuleCatalog();
        });

        it("shows the profile's rules as enabled", () => {
            const profileRules = LintService.getProfileRules("recommended").map(r => typeof r === "string" ? r : r.name);
            const settings = LintService.getRuleSettings({ profile: "recommended" }, catalog);

            expect(settings.filter(r => r.enabled).map(r => r.name).sort()).toEqual([...profileRules].sort());
            expect(settings.length).toBe(catalog.length);
        });

        it("applies disabledRules", () => {
            const settings = LintService.getRuleSettings({ profile: "recommended", disabledRules: ["empty-branch"] }, catalog);

            expect(settings.find(r => r.name === "empty-branch")!.enabled).toBe(false);
        });

        it("writes a disabled rule and a severity override as an explicit rule list, keeping other keys", () => {
            const config = { profile: "recommended", globalNaming: { actions: { caseFormat: "PascalCase" } } };
            const settings = LintService.getRuleSettings(config, catalog)
                .map(r => r.name === "empty-branch" ? { ...r, enabled: false } : r)
                .map(r => r.name === "no-hardcoded-secrets" ? { ...r, severity: "warning" as const } : r);

            const updated = LintService.applyRuleSettings(config, settings);

            expect(updated.globalNaming).toEqual(config.globalNaming);
            expect(updated.rules).not.toContain("empty-branch");
            expect(updated.rules).toContainEqual({ name: "no-hardcoded-secrets", severity: "warning" });
            expect(LintService.getRuleSettings(updated, catalog)).toEqual(settings);
        });

        it("starts from the profile's rules again when the profile changes", () => {
            const updated = LintService.applyProfile({ profile: "recommended", rules: ["empty-branch"], disabledRules: ["x"] }, "strict");

            expect(updated).toEqual({ profile: "strict" });
        });
    });
});
