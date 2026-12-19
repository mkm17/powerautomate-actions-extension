import { Constants } from "../constants/Constants";
import { ActionType, IActionModel, ICommunicationChromeMessage } from "../models";

// Power Automate pages call these APIs with the signed-in user's token. The extension reuses that token, only to
// read the flow open in the same tab; it is kept in session storage (memory only) and never written to disk.
const FLOW_API_URLS = ["https://*.api.flow.microsoft.com/*", "https://*.api.powerplatform.com/*"];
const TOKEN_KEY_PREFIX = "flowApiToken_";
const LEGACY_API_VERSION = "2016-11-01";
const API_VERSION = "1";

export const RELOAD_FLOW_PAGE_MESSAGE = "Reload the Power Automate page, wait until the flow is shown, then try again.";

interface IFlowApiTokens {
    apiUrl?: string;
    apiToken?: string;
    legacyApiUrl?: string;
    legacyToken?: string;
}

export interface IFlowLocation {
    environmentId: string;
    flowId: string;
}

export interface ICurrentFlow {
    flowId: string;
    environmentId: string;
    displayName: string;
    definition: any;
    connectionReferences: Record<string, any>;
}

export interface IGetCurrentFlowRequest {
    tabId: number;
    tabUrl: string;
}

export interface IGetCurrentFlowResponse {
    flow?: ICurrentFlow;
    error?: string;
}

export class FlowService {

    // Token writes of one tab run one after another: the page sends many requests at once, and parallel
    // read-modify-write calls would otherwise overwrite each other's token.
    private tokenWrites: Promise<void> = Promise.resolve();

    public listen = () => {
        chrome.webRequest.onBeforeSendHeaders.addListener(
            (details) => { this.captureToken(details); },
            { urls: FLOW_API_URLS },
            ["requestHeaders"]);
        chrome.tabs?.onRemoved?.addListener((tabId) => {
            chrome.storage.session.remove(TOKEN_KEY_PREFIX + tabId);
        });
    }

    public handleMessage = (message: ICommunicationChromeMessage, sender: chrome.runtime.MessageSender | null, sendResponse: (response?: any) => void) => {
        if (message.actionType !== ActionType.GetCurrentFlow) { return; }
        this.getCurrentFlow(message.message as IGetCurrentFlowRequest)
            .then(sendResponse)
            .catch((error) => sendResponse({ error: `Could not read the flow: ${error?.message || error}` }));
        return true;
    }

    public captureToken = (details: chrome.webRequest.WebRequestHeadersDetails): Promise<void> => {
        if (details.tabId < 0) { return Promise.resolve(); }
        const token = details.requestHeaders?.find(h => h.name.toLowerCase() === "authorization")?.value;
        if (!token || !/^Bearer\s/i.test(token)) { return Promise.resolve(); }

        const url = new URL(details.url);
        const origin = `${url.protocol}//${url.hostname}/`;
        // Flows are served by the environment API (<env>.environment.api.powerplatform.com) and by the legacy
        // api.flow.microsoft.com; the page also calls other hosts, such as the tenant API, which have no flows.
        const isEnvironmentApi = url.hostname.endsWith(".environment.api.powerplatform.com");
        const isLegacyApi = url.hostname.endsWith("api.flow.microsoft.com");
        if (!isEnvironmentApi && !isLegacyApi) { return Promise.resolve(); }

        const key = TOKEN_KEY_PREFIX + details.tabId;
        const write = async () => {
            const stored = await chrome.storage.session.get(key);
            const tokens: IFlowApiTokens = stored[key] || {};
            // Each token is issued for its own API, so it is kept together with the host it was sent to.
            if (tokens[isEnvironmentApi ? "apiToken" : "legacyToken"] === token && tokens[isEnvironmentApi ? "apiUrl" : "legacyApiUrl"] === origin) { return; }
            if (isEnvironmentApi) {
                tokens.apiUrl = origin;
                tokens.apiToken = token;
            } else {
                tokens.legacyApiUrl = origin;
                tokens.legacyToken = token;
            }
            await chrome.storage.session.set({ [key]: tokens });
        };
        this.tokenWrites = this.tokenWrites.then(write, write);
        return this.tokenWrites;
    }

    public static parseFlowUrl(url: string): IFlowLocation | null {
        const environment = /\/environments\/([^/?#]+)/i.exec(url);
        const flow = /\/flows\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i.exec(url);
        if (!environment || !flow) { return null; }
        return { environmentId: decodeURIComponent(environment[1]), flowId: flow[1] };
    }

    public getCurrentFlow = async (request: IGetCurrentFlowRequest): Promise<IGetCurrentFlowResponse> => {
        const location = FlowService.parseFlowUrl(request.tabUrl || "");
        if (!location) {
            return { error: "Open a flow in Power Automate first." };
        }

        const key = TOKEN_KEY_PREFIX + request.tabId;
        const tokens: IFlowApiTokens = (await chrome.storage.session.get(key))[key] || {};
        const attempts: { url: string; token: string }[] = [];
        if (tokens.apiUrl && tokens.apiToken) {
            attempts.push({ url: `${tokens.apiUrl}powerautomate/flows/${location.flowId}?api-version=${API_VERSION}`, token: tokens.apiToken });
        }
        if (tokens.legacyApiUrl && tokens.legacyToken) {
            attempts.push({
                url: `${tokens.legacyApiUrl}providers/Microsoft.ProcessSimple/environments/${location.environmentId}/flows/${location.flowId}?api-version=${LEGACY_API_VERSION}`,
                token: tokens.legacyToken
            });
        }
        if (attempts.length === 0) {
            return { error: RELOAD_FLOW_PAGE_MESSAGE };
        }

        let lastError = RELOAD_FLOW_PAGE_MESSAGE;
        for (const attempt of attempts) {
            try {
                const response = await fetch(attempt.url, { headers: { Authorization: attempt.token, Accept: "application/json" } });
                if (response.ok) {
                    return { flow: FlowService.toCurrentFlow(await response.json(), location) };
                }
                lastError = response.status === 401 || response.status === 403
                    ? `The Power Automate session has expired (${response.status}). ${RELOAD_FLOW_PAGE_MESSAGE}`
                    : `Could not read the flow (${response.status}).`;
            } catch {
                lastError = "Could not reach the Power Automate API.";
            }
        }
        return { error: lastError };
    }

    public static toCurrentFlow(response: any, location: IFlowLocation): ICurrentFlow {
        const properties = response?.properties ?? response ?? {};
        return {
            flowId: location.flowId,
            environmentId: location.environmentId,
            displayName: properties.displayName || location.flowId,
            definition: properties.definition || {},
            connectionReferences: properties.connectionReferences || {}
        };
    }

    // Every action of the flow, including those inside Scope, Condition, Switch and loops, as a copyable action.
    public static toActions(flow: ICurrentFlow): IActionModel[] {
        const result: IActionModel[] = [];
        const visit = (actions: Record<string, any> | undefined, path: string[]) => {
            for (const [name, definition] of Object.entries(actions || {})) {
                if (!definition || typeof definition !== "object") { continue; }
                result.push(FlowService.toAction(flow, name, definition, path));
                const childPath = [...path, name];
                visit(definition.actions, childPath);
                visit(definition.else?.actions, [...childPath, "else"]);
                for (const [caseName, branch] of Object.entries<any>(definition.cases || {})) {
                    visit(branch?.actions, [...childPath, caseName]);
                }
                visit(definition.default?.actions, [...childPath, "default"]);
            }
        };
        visit(flow.definition?.actions, []);
        return result;
    }

    private static toAction(flow: ICurrentFlow, name: string, definition: any, path: string[]): IActionModel {
        const reference = flow.connectionReferences[FlowService.getConnectionKey(definition) || ""] || {};
        const icon = reference.iconUri || reference.api?.iconUri || FlowService.getFallbackIcon(definition);
        const operationDefinition = { ...JSON.parse(JSON.stringify(definition)), runAfter: {} };
        const actionJson = {
            id: `${flow.flowId}-${name}`,
            brandColor: reference.brandColor || reference.api?.brandColor || "#486991",
            icon,
            isTrigger: false,
            operationName: name,
            operationDefinition
        };
        return {
            id: `flow-${flow.flowId}-${name}`,
            title: name,
            url: path.length > 0 ? `${path.join(" / ")} / ${name}` : name,
            method: definition.inputs?.host?.operationId || definition.type || "",
            icon,
            actionJson: JSON.stringify(actionJson, null, 2)
        };
    }

    private static getConnectionKey(definition: any): string | undefined {
        const host = definition?.inputs?.host;
        if (!host) { return undefined; }
        if (typeof host.connectionName === "string") { return host.connectionName; }
        // Older flows: "@parameters('$connections')['shared_sharepointonline']['connectionId']"
        const match = /\$connections'\)\['([^']+)'\]/.exec(host.connection?.name || "");
        return match ? match[1] : undefined;
    }

    private static getFallbackIcon(definition: any): string {
        const apiId: string = definition?.inputs?.host?.apiId || definition?.inputs?.host?.api?.runtimeUrl || "";
        if (apiId.indexOf("sharepointonline") > -1) { return Constants.SharePointIcon; }
        if (definition?.type === "Http") { return Constants.HttpRequestIcon; }
        return Constants.FlowActionIcon;
    }
}
