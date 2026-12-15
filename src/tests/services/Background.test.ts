import { BackgroundService } from "../../services";
import { ActionType, AppElement, IActionModel, ICommunicationChromeMessage } from "../../models";
import { IExtensionCommunicationService } from "../../services/interfaces";

describe("BackgroundService", () => {
    let backgroundService: BackgroundService;
    let storageServiceMock: any;
    let actionsServiceMock: any;
    let communicationServiceMock: jest.Mocked<IExtensionCommunicationService>;

    beforeEach(() => {
        storageServiceMock = {
            getIsRecordingValue: jest.fn().mockImplementation(() => { return true; }),
            setIsRecordingValue: jest.fn().mockImplementation((value) => { return value; }),
            deleteRecordedAction: jest.fn().mockImplementation((message) => { }),
            updateRecordedAction: jest.fn().mockResolvedValue([]),
            deleteMyClipboardAction: jest.fn().mockImplementation((message) => { }),
            updateMyClipboardAction: jest.fn().mockResolvedValue([]),
            addNewRecordedAction: jest.fn().mockImplementation((value) => { return value; }),
            getRecordedActions: jest.fn().mockImplementation(() => { return []; }),
        }

        actionsServiceMock = {
            getTitleFromUrl: jest.fn().mockImplementation((url) => { return 'Example'; }),
            getHttpSharePointActionTemplate: jest.fn(),
            getHttpRequestActionTemplate: jest.fn(),
            getCorrectAction: jest.fn(),
        };

        communicationServiceMock = {
            sendRequest: jest.fn(),
        } as jest.Mocked<IExtensionCommunicationService>;

        backgroundService = new BackgroundService(storageServiceMock, communicationServiceMock, actionsServiceMock);
    });

    afterEach(() => {
        jest.clearAllMocks();
    });

    describe("handleBackgroundAction", () => {
        test("should start recording when ActionType is StartRecording", () => {
            const sendResponseMock = jest.fn();
            const message: ICommunicationChromeMessage = {
                actionType: ActionType.StartRecording,
                message: null,
                from: AppElement.Content,
                to: AppElement.Background,
            };

            backgroundService.handleBackgroundAction(
                message,
                null,
                sendResponseMock
            );

            expect(storageServiceMock.setIsRecordingValue).toHaveBeenCalledWith(true);
            expect(sendResponseMock).toHaveBeenCalledWith(true);
        });

        test("should end recording when ActionType is StopRecording", () => {
            const sendResponseMock = jest.fn();
            const message: ICommunicationChromeMessage = {
                actionType: ActionType.StopRecording,
                message: null,
                from: AppElement.Content,
                to: AppElement.Background,
            };

            backgroundService.handleBackgroundAction(
                message,
                null,
                sendResponseMock
            );

            expect(storageServiceMock.setIsRecordingValue).toHaveBeenCalledWith(false);
            expect(sendResponseMock).toHaveBeenCalledWith(false);
        });

        test("should remove action when ActionType is DeleteAction", () => {
            const sendResponseMock = jest.fn();
            const message: ICommunicationChromeMessage = {
                actionType: ActionType.DeleteAction,
                message: {} as IActionModel,
                from: AppElement.Content,
                to: AppElement.Background,
            };

            backgroundService.handleBackgroundAction(
                message,
                null,
                sendResponseMock
            );

            expect(storageServiceMock.deleteRecordedAction).toHaveBeenCalledWith(message.message);
        });

        test("should remove action when ActionType is DeleteMyClipboardAction", () => {
            const sendResponseMock = jest.fn();
            const message: ICommunicationChromeMessage = {
                actionType: ActionType.DeleteMyClipboardAction,
                message: {} as IActionModel,
                from: AppElement.Content,
                to: AppElement.Background,
            };

            backgroundService.handleBackgroundAction(
                message,
                null,
                sendResponseMock
            );

            expect(storageServiceMock.deleteMyClipboardAction).toHaveBeenCalledWith(message.message);
        });

        test("should update action when ActionType is UpdateAction", async () => {
            const sendResponseMock = jest.fn();
            const message: ICommunicationChromeMessage = {
                actionType: ActionType.UpdateAction,
                message: {} as IActionModel,
                from: AppElement.Content,
                to: AppElement.Background,
            };

            backgroundService.handleBackgroundAction(
                message,
                null,
                sendResponseMock
            );

            await Promise.resolve();

            expect(storageServiceMock.updateRecordedAction).toHaveBeenCalledWith(message.message);
            expect(sendResponseMock).toHaveBeenCalledWith([]);
        });

        test("should update clipboard action when ActionType is UpdateMyClipboardAction", async () => {
            const sendResponseMock = jest.fn();
            const message: ICommunicationChromeMessage = {
                actionType: ActionType.UpdateMyClipboardAction,
                message: {} as IActionModel,
                from: AppElement.Content,
                to: AppElement.Background,
            };

            backgroundService.handleBackgroundAction(
                message,
                null,
                sendResponseMock
            );

            await Promise.resolve();

            expect(storageServiceMock.updateMyClipboardAction).toHaveBeenCalledWith(message.message);
            expect(sendResponseMock).toHaveBeenCalledWith([]);
        });

        test("should do nothing when AppElement is incorrect", () => {
            const sendResponseMock = jest.fn();
            const message: ICommunicationChromeMessage = {
                actionType: ActionType.StopRecording,
                message: null,
                from: AppElement.Content,
                to: AppElement.Content,
            };

            backgroundService.handleBackgroundAction(
                message,
                null,
                sendResponseMock
            )
        });

    });

    describe("handleRequest", () => {
        it('should not create a new action if isRecording is false', async () => {
            storageServiceMock.getIsRecordingValue.mockResolvedValue(false);

            const req = {
                requestId: '123',
                url: 'https://example.com/_api/web/lists',
                method: 'GET',
                initiator: 'https://example.com',
                requestHeaders: [],
                requestBody: {
                    raw: null,
                },
                documentId: 'documentID',
                documentLifecycle: "prerender",
                frameType: "outermost_frame",
                frameId: 123,
                parentFrameId: 123,
                tabId: 123,
                timeStamp: 123,
                type: "xmlhttprequest"
            } as chrome.webRequest.WebRequestHeadersDetails;

            await backgroundService['handleRequest'](req);

            expect(storageServiceMock.addNewRecordedAction).not.toHaveBeenCalled();
            expect(communicationServiceMock.sendRequest).not.toHaveBeenCalled();
        });

        it('should create a new SharePoint action when isRecording is true and isRecordingPage is true', async () => {
            storageServiceMock.getIsRecordingValue.mockResolvedValue(true);
            backgroundService['checkIfPageIsRecordingPage'] = jest.fn().mockResolvedValue(true);
            actionsServiceMock.getTitleFromUrl.mockReturnValue('lists');

            const req = {
                requestId: '123',
                url: 'https://example.com/_api/web/lists',
                method: 'GET',
                initiator: 'https://example.com',
                requestHeaders: [{ name: 'Header1', value: 'Value1' }],
                documentId: 'documentID',
                documentLifecycle: "prerender",
                frameType: "outermost_frame",
                frameId: 123,
                parentFrameId: 123,
                tabId: 123,
                timeStamp: 123,
                type: "xmlhttprequest"
            } as chrome.webRequest.WebRequestHeadersDetails;

            const returnedValue = {
                icon: "https://conn-afd-prod-endpoint-bmc9bqahasf3grgk.b01.azurefd.net/releases/v1.0.1723/1.0.1723.3986/sharepointonline/icon.png",
                actionJson: test,
                id: '123',
                method: 'GET',
                url: 'https://example.com/_api/web/lists',
                title: 'lists',
                body: null,
            };

            actionsServiceMock.getCorrectAction.mockReturnValue(returnedValue);

            await backgroundService['handleRequest'](req);

            expect(storageServiceMock.addNewRecordedAction).toHaveBeenCalledWith(returnedValue);

            expect(storageServiceMock.getRecordedActions).toHaveBeenCalled();

            expect(communicationServiceMock.sendRequest).toHaveBeenCalledWith(
                { actionType: ActionType.ActionUpdated, message: [] },
                AppElement.Background,
                AppElement.ReactApp
            );
        });


        it('should omit creating a new SharePoint action when isRecording is true and isRecordingPage is true by type is incorrect', async () => {
            storageServiceMock.getIsRecordingValue.mockResolvedValue(true);
            backgroundService['checkIfPageIsRecordingPage'] = jest.fn().mockResolvedValue(true);
            actionsServiceMock.getTitleFromUrl.mockReturnValue('lists');

            const req = {
                requestId: '123',
                url: 'https://example.com/_api/web/lists',
                method: 'GET',
                initiator: 'https://example.com',
                requestHeaders: [{ name: 'Header1', value: 'Value1' }],
                documentId: 'documentID',
                documentLifecycle: "prerender",
                frameType: "outermost_frame",
                frameId: 123,
                parentFrameId: 123,
                tabId: 123,
                timeStamp: 123,
                type: "object"
            } as chrome.webRequest.WebRequestHeadersDetails;

            await backgroundService['handleRequest'](req);

            expect(storageServiceMock.addNewRecordedAction).not.toHaveBeenCalled();

            expect(storageServiceMock.getRecordedActions).not.toHaveBeenCalled();

            expect(communicationServiceMock.sendRequest).not.toHaveBeenCalled();
        });

        it('should create a new Http action for MS Graph when isRecording is true and isRecordingPage is true', async () => {
            storageServiceMock.getIsRecordingValue.mockResolvedValue(true);
            backgroundService['checkIfPageIsRecordingPage'] = jest.fn().mockResolvedValue(true);
            actionsServiceMock.getTitleFromUrl.mockReturnValue('lists');

            const req = {
                requestId: '123',
                url: 'https://graph.microsoft.com/_api/web/lists',
                method: 'GET',
                initiator: 'https://example.com/',
                requestHeaders: [{ name: 'Header1', value: 'Value1' }],
                documentId: 'documentID',
                documentLifecycle: "prerender",
                frameType: "outermost_frame",
                frameId: 123,
                parentFrameId: 123,
                tabId: 123,
                timeStamp: 123,
                type: "xmlhttprequest"
            } as chrome.webRequest.WebRequestHeadersDetails;

            const returnedValue = {
                icon: "https://content.powerapps.com/resource/makerx/static/pauto/images/designeroperations/http.a0aaded8.png",
                actionJson: undefined,
                id: '123',
                method: 'GET',
                url: 'https://graph.microsoft.com/_api/web/lists',
                title: 'lists',
                body: null,
            };

            actionsServiceMock.getCorrectAction.mockReturnValue(returnedValue);

            await backgroundService['handleRequest'](req);

            expect(storageServiceMock.addNewRecordedAction).toHaveBeenCalledWith(returnedValue);

            expect(storageServiceMock.getRecordedActions).toHaveBeenCalled();

            expect(communicationServiceMock.sendRequest).toHaveBeenCalledWith(
                { actionType: ActionType.ActionUpdated, message: [] },
                AppElement.Background,
                AppElement.ReactApp
            );
        });


        it('should do nothing when isRecording is true and isRecordingPage is false', async () => {
            storageServiceMock.getIsRecordingValue.mockResolvedValue(true);
            backgroundService['checkIfPageIsRecordingPage'] = jest.fn().mockResolvedValue(false);
            actionsServiceMock.getTitleFromUrl.mockReturnValue('lists');

            const req = {
                requestId: '123',
                url: 'https://graph.microsoft.com/_api/web/lists',
                method: 'GET',
                initiator: 'https://example.com/',
                requestHeaders: [{ name: 'Header1', value: 'Value1' }],
                documentId: 'documentID',
                documentLifecycle: "prerender",
                frameType: "outermost_frame",
                frameId: 123,
                parentFrameId: 123,
                tabId: 123,
                timeStamp: 123,
                type: "xmlhttprequest"
            } as chrome.webRequest.WebRequestHeadersDetails;

            await backgroundService['handleRequest'](req);

            expect(storageServiceMock.addNewRecordedAction).not.toHaveBeenCalled();

            expect(storageServiceMock.getRecordedActions).not.toHaveBeenCalled();

            expect(communicationServiceMock.sendRequest).not.toHaveBeenCalled();
        });

        it('should omit requests when isRecording is true and isRecordingPage is false but request type is not xmlhttprequest', async () => {
            storageServiceMock.getIsRecordingValue.mockResolvedValue(true);
            backgroundService['checkIfPageIsRecordingPage'] = jest.fn().mockResolvedValue(false);
            actionsServiceMock.getTitleFromUrl.mockReturnValue('lists');

            const req = {
                requestId: '123',
                url: 'https://graph.microsoft.com/_api/web/lists',
                method: 'GET',
                initiator: 'https://example.com/',
                requestHeaders: [{ name: 'Header1', value: 'Value1' }],
                documentId: 'documentID',
                documentLifecycle: "prerender",
                frameType: "outermost_frame",
                frameId: 123,
                parentFrameId: 123,
                tabId: 123,
                timeStamp: 123,
                type: "object"
            } as chrome.webRequest.WebRequestHeadersDetails;

            await backgroundService['handleRequest'](req);

            expect(storageServiceMock.addNewRecordedAction).not.toHaveBeenCalled();

            expect(storageServiceMock.getRecordedActions).not.toHaveBeenCalled();

            expect(communicationServiceMock.sendRequest).not.toHaveBeenCalled();
        });

    });
describe("checkIfPageIsRecordingPage", () => {
        let tabUrl: string;
        let pageAnswer: boolean | undefined;
        let tabsGet: jest.Mock;
        let tabsSendMessage: jest.Mock;
        const check = (tabId: number): Promise<boolean> => backgroundService['checkIfPageIsRecordingPage'](tabId);

        beforeEach(() => {
            tabUrl = 'https://contoso.sharepoint.com/sites/team';
            pageAnswer = true;
            tabsGet = jest.fn((tabId, callback) => callback({ id: tabId, url: tabUrl }));
            tabsSendMessage = jest.fn((tabId, message, options, callback) => callback(pageAnswer));
            (global as any).chrome = { tabs: { get: tabsGet, sendMessage: tabsSendMessage }, runtime: {} };
            storageServiceMock.getSettings = jest.fn().mockResolvedValue({ isRecordingPage: null });
        });

        afterEach(() => {
            delete (global as any).chrome;
        });

        it('asks only the top frame of the tab that sent the request', async () => {
            await expect(check(7)).resolves.toBe(true);

            expect(tabsSendMessage).toHaveBeenCalledWith(7,
                expect.objectContaining({ actionType: ActionType.CheckRecordingPage, to: AppElement.Content }),
                { frameId: 0 }, expect.any(Function));
        });

        it('remembers a positive answer until the tab navigates', async () => {
            await check(7);
            await check(7);
            expect(tabsSendMessage).toHaveBeenCalledTimes(1);

            tabUrl = 'https://contoso.sharepoint.com/sites/other';
            await check(7);
            expect(tabsSendMessage).toHaveBeenCalledTimes(2);
        });

        it('keeps the answers of different tabs apart', async () => {
            await check(7);
            pageAnswer = false;

            await expect(check(8)).resolves.toBe(false);
            await expect(check(7)).resolves.toBe(true);
        });

        it('asks again shortly after a negative answer, as the page may still be loading', async () => {
            const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
            pageAnswer = false;
            await expect(check(7)).resolves.toBe(false);

            pageAnswer = true;
            await expect(check(7)).resolves.toBe(false);
            expect(tabsSendMessage).toHaveBeenCalledTimes(1);

            now.mockReturnValue(3500);
            await expect(check(7)).resolves.toBe(true);
            expect(tabsSendMessage).toHaveBeenCalledTimes(2);
            now.mockRestore();
        });

        it('records every page when the recording page mode is forced in the settings', async () => {
            storageServiceMock.getSettings.mockResolvedValue({ isRecordingPage: true });
            pageAnswer = false;

            await expect(check(7)).resolves.toBe(true);
            expect(tabsSendMessage).not.toHaveBeenCalled();
        });

        it('treats a tab without the content script as not a recording page', async () => {
            tabsSendMessage.mockImplementation((tabId, message, options, callback) => {
                (global as any).chrome.runtime.lastError = { message: 'Receiving end does not exist.' };
                callback(undefined);
            });

            await expect(check(7)).resolves.toBe(false);
        });

        it('ignores requests that do not come from a tab', async () => {
            await expect(check(-1)).resolves.toBe(false);
            expect(tabsSendMessage).not.toHaveBeenCalled();
        });
    });
});
