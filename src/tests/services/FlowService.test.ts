import { FlowService, ICurrentFlow, RELOAD_FLOW_PAGE_MESSAGE } from "../../services/FlowService";
import { ActionType, AppElement } from "../../models";

const ENV = "Default-11111111-2222-3333-4444-555555555555";
const FLOW_ID = "0b6b3f0e-8f8e-4c8e-9d0a-1234567890ab";
const FLOW_URL = `https://make.powerautomate.com/environments/${ENV}/flows/${FLOW_ID}/details`;

describe("FlowService", () => {
    let session: Record<string, any>;
    let fetchMock: jest.Mock;
    let service: FlowService;

    beforeEach(() => {
        session = {};
        (global as any).chrome = {
            storage: {
                session: {
                    get: jest.fn(async (key: string) => (key in session ? { [key]: session[key] } : {})),
                    set: jest.fn(async (items: Record<string, any>) => { Object.assign(session, items); }),
                    remove: jest.fn(async (key: string) => { delete session[key]; }),
                }
            }
        };
        fetchMock = jest.fn();
        (global as any).fetch = fetchMock;
        service = new FlowService();
    });

    afterEach(() => {
        delete (global as any).chrome;
        delete (global as any).fetch;
    });

    const request = (url: string, authorization?: string, tabId = 5) => ({
        tabId,
        url,
        requestHeaders: authorization ? [{ name: "Authorization", value: authorization }] : [],
    } as unknown as chrome.webRequest.WebRequestHeadersDetails);

    const flowResponse = (body: any, status = 200) => ({ ok: status >= 200 && status < 300, status, json: async () => body });

    describe("parseFlowUrl", () => {
        it.each([
            [`https://make.powerautomate.com/environments/${ENV}/flows/${FLOW_ID}/details`],
            [`https://make.powerautomate.com/environments/${ENV}/flows/${FLOW_ID}?v3=true`],
            [`https://make.powerautomate.com/environments/${ENV}/solutions/fd140aaf-4df4-11dd-bd17-0019b9312238/flows/${FLOW_ID}`],
            [`https://make.powerapps.com/environments/${ENV}/flows/${FLOW_ID}/edit`],
        ])("reads the environment and flow from %s", (url) => {
            expect(FlowService.parseFlowUrl(url)).toEqual({ environmentId: ENV, flowId: FLOW_ID });
        });

        it("returns null outside a flow", () => {
            expect(FlowService.parseFlowUrl(`https://make.powerautomate.com/environments/${ENV}/flows`)).toBeNull();
        });
    });

    describe("captureToken", () => {
        it("keeps each token together with the API host it was sent to", async () => {
            await service.captureToken(request("https://emea.api.flow.microsoft.com/providers/x", "Bearer legacy"));
            await service.captureToken(request("https://abc.environment.api.powerplatform.com/powerautomate/flows", "Bearer modern"));

            expect(session["flowApiToken_5"]).toEqual({
                legacyApiUrl: "https://emea.api.flow.microsoft.com/",
                legacyToken: "Bearer legacy",
                apiUrl: "https://abc.environment.api.powerplatform.com/",
                apiToken: "Bearer modern",
            });
        });

        it("keeps every token when the page sends requests at the same time", async () => {
            await Promise.all([
                service.captureToken(request("https://abc.environment.api.powerplatform.com/powerautomate/flows/1", "Bearer modern")),
                service.captureToken(request("https://api.flow.microsoft.com/providers/x", "Bearer legacy")),
            ]);

            expect(session["flowApiToken_5"]).toEqual({
                apiUrl: "https://abc.environment.api.powerplatform.com/",
                apiToken: "Bearer modern",
                legacyApiUrl: "https://api.flow.microsoft.com/",
                legacyToken: "Bearer legacy",
            });
        });

        it("ignores APIs that do not serve flows, such as the tenant API", async () => {
            await service.captureToken(request("https://abc.environment.api.powerplatform.com/powerautomate/flows/1", "Bearer modern"));
            await service.captureToken(request("https://abc.tenant.api.powerplatform.com/powerautomate/environments", "Bearer tenant"));

            expect(session["flowApiToken_5"]).toEqual({
                apiUrl: "https://abc.environment.api.powerplatform.com/",
                apiToken: "Bearer modern",
            });
        });

        it("ignores requests without a bearer token or outside a tab", async () => {
            await service.captureToken(request("https://emea.api.flow.microsoft.com/x"));
            await service.captureToken(request("https://emea.api.flow.microsoft.com/x", "Bearer t", -1));

            expect(session).toEqual({});
        });
    });

    describe("getCurrentFlow", () => {
        it("asks to open a flow when the tab shows none", async () => {
            const result = await service.getCurrentFlow({ tabId: 5, tabUrl: "https://make.powerautomate.com/" });
            expect(result.error).toBe("Open a flow in Power Automate first.");
        });

        it("asks to reload the page when no token was seen yet", async () => {
            const result = await service.getCurrentFlow({ tabId: 5, tabUrl: FLOW_URL });
            expect(result.error).toBe(RELOAD_FLOW_PAGE_MESSAGE);
            expect(fetchMock).not.toHaveBeenCalled();
        });

        it("reads the flow through the legacy API with the legacy token", async () => {
            session["flowApiToken_5"] = { legacyApiUrl: "https://emea.api.flow.microsoft.com/", legacyToken: "Bearer legacy" };
            fetchMock.mockResolvedValue(flowResponse({ name: FLOW_ID, properties: { displayName: "My flow", definition: { actions: {} }, connectionReferences: {} } }));

            const result = await service.getCurrentFlow({ tabId: 5, tabUrl: FLOW_URL });

            expect(fetchMock).toHaveBeenCalledWith(
                `https://emea.api.flow.microsoft.com/providers/Microsoft.ProcessSimple/environments/${ENV}/flows/${FLOW_ID}?api-version=2016-11-01`,
                { headers: { Authorization: "Bearer legacy", Accept: "application/json" } });
            expect(result.flow?.displayName).toBe("My flow");
        });

        it("tries the new API first and falls back to the legacy one", async () => {
            session["flowApiToken_5"] = {
                apiUrl: "https://abc.environment.api.powerplatform.com/", apiToken: "Bearer modern",
                legacyApiUrl: "https://emea.api.flow.microsoft.com/", legacyToken: "Bearer legacy",
            };
            fetchMock
                .mockResolvedValueOnce(flowResponse({}, 404))
                .mockResolvedValueOnce(flowResponse({ properties: { displayName: "Legacy", definition: {} } }));

            const result = await service.getCurrentFlow({ tabId: 5, tabUrl: FLOW_URL });

            expect(fetchMock.mock.calls[0][0]).toBe(`https://abc.environment.api.powerplatform.com/powerautomate/flows/${FLOW_ID}?api-version=1`);
            expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe("Bearer modern");
            expect(result.flow?.displayName).toBe("Legacy");
        });

        it("explains an expired session", async () => {
            session["flowApiToken_5"] = { legacyApiUrl: "https://emea.api.flow.microsoft.com/", legacyToken: "Bearer old" };
            fetchMock.mockResolvedValue(flowResponse({}, 401));

            const result = await service.getCurrentFlow({ tabId: 5, tabUrl: FLOW_URL });

            expect(result.error).toContain("expired (401)");
        });
    });

    describe("handleMessage", () => {
        it("answers only GetCurrentFlow messages", async () => {
            const sendResponse = jest.fn();
            const other = service.handleMessage({ actionType: ActionType.StartRecording, message: null, from: AppElement.ReactApp, to: AppElement.Background }, null, sendResponse);
            expect(other).toBeUndefined();

            const handled = service.handleMessage({ actionType: ActionType.GetCurrentFlow, message: { tabId: 5, tabUrl: "x" }, from: AppElement.ReactApp, to: AppElement.Background }, null, sendResponse);
            expect(handled).toBe(true);
            await new Promise(resolve => setTimeout(resolve, 0));
            expect(sendResponse).toHaveBeenCalledWith({ error: "Open a flow in Power Automate first." });
        });
    });

    describe("toActions", () => {
        const flow: ICurrentFlow = {
            flowId: FLOW_ID,
            environmentId: ENV,
            displayName: "My flow",
            connectionReferences: {
                shared_sharepointonline: { iconUri: "https://icons/sp.png", brandColor: "#036C70" },
            },
            definition: {
                actions: {
                    Get_items: {
                        type: "OpenApiConnection",
                        inputs: { host: { connectionName: "shared_sharepointonline", operationId: "GetItems", apiId: "/providers/Microsoft.PowerApps/apis/shared_sharepointonline" } },
                        runAfter: {},
                    },
                    Try: {
                        type: "Scope",
                        runAfter: { Get_items: ["Succeeded"] },
                        actions: {
                            Check: {
                                type: "If",
                                actions: { Yes_action: { type: "Compose", inputs: "a" } },
                                else: { actions: { No_action: { type: "Compose", inputs: "b", runAfter: {} } } },
                            },
                            Pick: {
                                type: "Switch",
                                runAfter: { Check: ["Succeeded"] },
                                cases: { Case_1: { actions: { In_case: { type: "Compose" } } } },
                                default: { actions: { In_default: { type: "Compose" } } },
                            },
                        },
                    },
                    Old_style: {
                        type: "ApiConnection",
                        inputs: { host: { connection: { name: "@parameters('$connections')['shared_sharepointonline']['connectionId']" } } },
                    },
                },
            },
        };

        it("lists every action, including those in nested branches, with its path", () => {
            const actions = FlowService.toActions(flow);

            expect(actions.map(a => a.url)).toEqual([
                "Get_items",
                "Try",
                "Try / Check",
                "Try / Check / Yes_action",
                "Try / Check / else / No_action",
                "Try / Pick",
                "Try / Pick / Case_1 / In_case",
                "Try / Pick / default / In_default",
                "Old_style",
            ]);
        });

        it("builds a copyable action without the top-level runAfter", () => {
            const tryAction = FlowService.toActions(flow).find(a => a.title === "Try")!;
            const actionJson = JSON.parse(tryAction.actionJson);

            expect(tryAction.id).toBe(`flow-${FLOW_ID}-Try`);
            expect(actionJson.operationName).toBe("Try");
            expect(actionJson.operationDefinition.runAfter).toEqual({});
            expect(actionJson.operationDefinition.actions.Pick.runAfter).toEqual({ Check: ["Succeeded"] });
            expect(flow.definition.actions.Try.runAfter).toEqual({ Get_items: ["Succeeded"] });
        });

        it("takes the icon and colour from the connection reference, also for older flows", () => {
            const actions = FlowService.toActions(flow);
            const getItems = actions.find(a => a.title === "Get_items")!;

            expect(getItems.icon).toBe("https://icons/sp.png");
            expect(getItems.method).toBe("GetItems");
            expect(JSON.parse(getItems.actionJson).brandColor).toBe("#036C70");
            expect(actions.find(a => a.title === "Old_style")!.icon).toBe("https://icons/sp.png");
            expect(actions.find(a => a.title === "Yes_action")!.method).toBe("Compose");
        });
    });
});
