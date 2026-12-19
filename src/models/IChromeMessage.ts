export enum AppElement {
    ReactApp,
    Content,
    Background
}

export enum ActionType {
    StartRecording,
    StopRecording,
    CopyAction,
    CheckRecordingPage,
    CheckPowerAutomatePage,
    ActionUpdated,
    DeleteAction,
    UpdateAction,
    GetElementsFromMyClipboard,
    MyClipboardActionsUpdated,
    DeleteMyClipboardAction,
    UpdateMyClipboardAction,
    CheckIfPageHasActionsToCopy,
    CopyAllActionsFromPage,
    
    CheckIsNewPowerAutomateEditorV3,
    SetSelectedActionsIntoClipboardV3,
    GetCurrentFlow,
    GoToFlowAction,
}

export interface IDataChromeMessage {
    actionType: ActionType;
    message: any;
    callback?: (response: any) => void;
}

export interface ICommunicationChromeMessage  extends IDataChromeMessage{
    from: AppElement;
    to: AppElement;
}