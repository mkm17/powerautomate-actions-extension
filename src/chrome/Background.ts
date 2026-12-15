import { ActionsService, BackgroundService, ExtensionCommunicationService, FlowService, StorageService } from "../services";

const storageService = new StorageService();
const actionsService = new ActionsService();
const communicationService = new ExtensionCommunicationService();

const backgroundService = new BackgroundService(storageService, communicationService, actionsService);
const flowService = new FlowService();

const main = async () => {

    chrome.runtime.onMessage.addListener(backgroundService.handleBackgroundAction);
    backgroundService.recordActions();

    chrome.runtime.onMessage.addListener(flowService.handleMessage);
    flowService.listen();
}

main();


