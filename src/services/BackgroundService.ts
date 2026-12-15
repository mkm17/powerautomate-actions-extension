import { ActionType, AppElement, ICommunicationChromeMessage } from "../models";
import { IBackgroundService, IStorageService, IExtensionCommunicationService, IActionService } from "./interfaces";

interface IRecordingPageCheck {
    url: string;
    isRecordingPage: boolean;
    checkedAt: number;
}

// A page can say "not a recording page" while it is still loading (the SharePoint chrome is not rendered yet),
// so a negative answer is only trusted for a short time; a positive one holds until the tab navigates.
const NOT_RECORDING_PAGE_RECHECK_MS = 2000;

export class BackgroundService implements IBackgroundService {
    private actionsWithBody: chrome.webRequest.WebRequestBodyDetails[] = [];
    private recordingPageChecks = new Map<number, IRecordingPageCheck>();

    constructor(private storageService: IStorageService, private communicationService: IExtensionCommunicationService, private actionsService: IActionService) {
    }

    public handleBackgroundAction = (message: ICommunicationChromeMessage, sender: chrome.runtime.MessageSender | null, sendResponse: (response?: any) => void) => {
        if (!this.isCorrectReceiver(message)) { console.log('Incorrect Background Action'); }
        switch (message.actionType) {
            case ActionType.StartRecording:
                this.storageService.setIsRecordingValue(true);
                sendResponse(true);
                break;
            case ActionType.StopRecording:
                this.storageService.setIsRecordingValue(false);
                sendResponse(false);
                break;
            case ActionType.DeleteAction:
                this.storageService.deleteRecordedAction(message.message);
                break;
            case ActionType.UpdateAction:
                this.storageService.updateRecordedAction(message.message).then((updatedActions) => {
                    sendResponse(updatedActions);
                });
                return true;
            case ActionType.DeleteMyClipboardAction:
                this.storageService.deleteMyClipboardAction(message.message);
                break;
            case ActionType.UpdateMyClipboardAction:
                this.storageService.updateMyClipboardAction(message.message).then((updatedActions) => {
                    sendResponse(updatedActions);
                });
                return true;
            default:
                console.log('Incorrect Action Type')
        }
    }

    private handleRequest = async (req: chrome.webRequest.WebRequestHeadersDetails) => {
        try {
            const isRecording = await this.storageService.getIsRecordingValue();
            if (isRecording) {
                const isRecordingPage = await this.checkIfPageIsRecordingPage(req.tabId);
                if (!isRecordingPage) { return; }

                const foundAction = this.actionsWithBody.find((action) => action.requestId === req.requestId);
                const newAction = this.actionsService.getCorrectAction(req, foundAction);
                if (!newAction) { return; }

                this.storageService.addNewRecordedAction(newAction);
                const actions = await this.storageService.getRecordedActions();
                this.communicationService.sendRequest(
                    { actionType: ActionType.ActionUpdated, message: actions },
                    AppElement.Background,
                    AppElement.ReactApp);

            }
        } catch (e) {
            console.log(e);
        }
    }

    public recordActions = () => {
        chrome.webRequest.onBeforeRequest.addListener((req) => {
            if (this.actionsWithBody.length >= 10) {
                this.actionsWithBody.shift();
            }

            this.actionsWithBody.push(req);
        }, {
            urls: ["<all_urls>"],
            types: ["xmlhttprequest"]
        },
            ["requestBody"]);

        chrome.tabs?.onRemoved?.addListener((tabId) => {
            this.recordingPageChecks.delete(tabId);
        });

        chrome.webRequest.onBeforeSendHeaders.addListener((req) => {
            this.handleRequest(req);
        }, {
            urls: ["<all_urls>"],
            types: ["xmlhttprequest"]
        }, [
            'requestHeaders',
        ]);
    }

    private isCorrectReceiver = (message: ICommunicationChromeMessage) => {
        return message.to === AppElement.Background;
    }

    // Requests are checked against the tab that sent them, not the tab that happens to be active, and only the
    // top frame is asked: with all_frames content scripts, a hidden iframe could otherwise answer first.
    private checkIfPageIsRecordingPage = async (tabId: number): Promise<boolean> => {
        if (tabId < 0) { return false; }

        const settings = await this.storageService.getSettings();
        if (settings.isRecordingPage === true) { return true; }

        const url = await this.getTabUrl(tabId);
        const previousCheck = this.recordingPageChecks.get(tabId);
        if (previousCheck && previousCheck.url === url
            && (previousCheck.isRecordingPage || Date.now() - previousCheck.checkedAt < NOT_RECORDING_PAGE_RECHECK_MS)) {
            return previousCheck.isRecordingPage;
        }

        const isRecordingPage = await this.askTabIfRecordingPage(tabId);
        this.recordingPageChecks.set(tabId, { url, isRecordingPage, checkedAt: Date.now() });
        return isRecordingPage;
    }

    private getTabUrl(tabId: number): Promise<string> {
        return new Promise((resolve) => {
            chrome.tabs.get(tabId, (tab) => {
                resolve(chrome.runtime.lastError || !tab?.url ? '' : tab.url);
            });
        });
    }

    private askTabIfRecordingPage(tabId: number): Promise<boolean> {
        const message: ICommunicationChromeMessage = {
            actionType: ActionType.CheckRecordingPage,
            message: 'Check Recording Page',
            from: AppElement.Background,
            to: AppElement.Content
        };
        return new Promise((resolve) => {
            chrome.tabs.sendMessage(tabId, message, { frameId: 0 }, (response) => {
                // No content script in the tab (e.g. it was open before the extension was installed).
                resolve(!chrome.runtime.lastError && response === true);
            });
        });
    }
}
