import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './App.css';
import { ActionType, IDataChromeMessage, AppElement, ICommunicationChromeMessage, IInitialState, Mode } from './models';
import { IActionModel } from './models/IActionModel';
import { ISettingsModel } from './models/ISettingsModel';
import { StorageService } from './services/StorageService';
import { ExtensionCommunicationService, PredefinedActionsService, PlaceholderService, FlowService, ICurrentFlow, IGetCurrentFlowResponse, IGoToFlowActionResult } from './services';
import { DefaultButton, Icon, MessageBar, MessageBarType, Pivot, PivotItem, PrimaryButton, Spinner, SpinnerSize } from '@fluentui/react';
import ActionsList from './components/ActionsList';
import Settings from './components/Settings';
import PredefinedActionsList from './components/PredefinedActionsList';
import LintResults from './components/LintResults';
import { Constants } from './constants/Constants';
import { ILintIssue, LintService } from './services/LintService';

// The content script answers with no payload when it could not build the clipboard content.
const V3_COPY_FAILED_MESSAGE = 'Could not copy the actions - reload the Power Automate page and try again';

function App(initialState?: IInitialState | undefined) {
  const storageService = useMemo(() => { return new StorageService(); }, []);
  const communicationService = useMemo(() => { return new ExtensionCommunicationService(); }, []);
  const predefinedActionsService = useMemo(() => { return new PredefinedActionsService(); }, []);
  const lintService = useMemo(() => { return new LintService(); }, []);
  const placeholderService = useMemo(() => new PlaceholderService(), []);
  const [isRecording, setIsRecording] = useState<boolean>(initialState?.isRecording || false);
  const [isPowerAutomatePage, setIsPowerAutomatePage] = useState<boolean>(initialState?.isPowerAutomatePage || false);
  const [isRecordingPage, setIsRecordingPage] = useState<boolean>(initialState?.isRecordingPage || false);
  const [hasActionsOnPageToCopy, setHasActionsOnPageToCopy] = useState<boolean>(initialState?.hasActionsOnPageToCopy || false);
  const [actions, setActions] = useState<IActionModel[]>(initialState?.actions || []);
  const [myClipboardActions, setMyClipboardActions] = useState<IActionModel[]>(initialState?.myClipboardActions || []);
  const [currentMode, setCurrentMode] = useState<Mode>(initialState?.currentMode || Mode.Requests);
  const [favoriteActions, setFavoriteActions] = useState<IActionModel[]>(initialState?.favoriteActions || []);
  const [predefinedActions, setPredefinedActions] = useState<IActionModel[]>([]);
  const [predefinedActionsLoading, setPredefinedActionsLoading] = useState<boolean>(false);
  const [isV3PowerAutomateEditor, setIsV3PowerAutomateEditor] = useState<boolean>(false);
  const [hoverMessage, setHoverMessage] = useState<string | null>(null);
  const [notificationMessage, setNotificationMessage] = useState<string | null>(null);
  const [isSuccessNotification, setIsSuccessNotification] = useState<boolean>(false);
  const [searchTerm, setSearchTerm] = useState<string>('');
  const [showSettings, setShowSettings] = useState<boolean>(false);
  const [settings, setSettings] = useState<ISettingsModel | null>(null);
  const [recordingTimeLeft, setRecordingTimeLeft] = useState<number | null>(null);
  const [currentFlow, setCurrentFlow] = useState<ICurrentFlow | null>(null);
  const [currentFlowActions, setCurrentFlowActions] = useState<IActionModel[]>([]);
  const [isCurrentFlowLoading, setIsCurrentFlowLoading] = useState<boolean>(false);
  const [lintIssues, setLintIssues] = useState<ILintIssue[] | null>(null);
  const [isLinting, setIsLinting] = useState<boolean>(false);
  const [areFlowActionsCollapsed, setAreFlowActionsCollapsed] = useState<boolean>(false);
  const recordingTimerRef = useRef<NodeJS.Timeout | null>(null);
  const countdownTimerRef = useRef<NodeJS.Timeout | null>(null);

  const listenToMessage = useCallback((message: ICommunicationChromeMessage, sender: chrome.runtime.MessageSender, sendResponse: (response?: any) => void) => {
    if (message.to !== AppElement.ReactApp) { return console.log('Incorrect message destination'); }
    switch (message.actionType) {
      case ActionType.ActionUpdated:
        message.message && setActions(message.message);
        break;
      case ActionType.MyClipboardActionsUpdated:
        message.message && setMyClipboardActions(message.message);
        break;
    }
  }, []);

  const getRecordingPageSetting = useCallback(async (isRecordingPageSetting: boolean | null) => {
    if (isRecordingPageSetting !== null) {
      setIsRecordingPage(isRecordingPageSetting);
    } else {
      communicationService.sendRequest({ actionType: ActionType.CheckRecordingPage, message: "Check Recording Page" }, AppElement.ReactApp, AppElement.Content, (response) => {
        setIsRecordingPage(response);
      });
    }
  }, [communicationService]);

  const getClassicPASetting = useCallback(async (isPAEditorPage: boolean | null) => {
    if (isPAEditorPage !== null) {
      setIsPowerAutomatePage(isPAEditorPage);
    } else {
      communicationService.sendRequest({ actionType: ActionType.CheckPowerAutomatePage, message: "Check PowerAutomate Page" }, AppElement.ReactApp, AppElement.Content, (response) => {
        setIsPowerAutomatePage(response)
      });
    }
  }, [communicationService]);

  const getNewPASetting = useCallback(async (isNewPAEditorPage: boolean | null) => {
    if (isNewPAEditorPage !== null) {
      setIsV3PowerAutomateEditor(isNewPAEditorPage);
    } else {
      communicationService.sendRequest({ actionType: ActionType.CheckIsNewPowerAutomateEditorV3, message: "Check If Page is a new Power Automate editor" }, AppElement.ReactApp, AppElement.Content, (response) => {
        setIsV3PowerAutomateEditor(response);
      });
    }
  }, [communicationService]);

  const stopRecordingTimer = useCallback(async () => {
    if (recordingTimerRef.current) {
      clearTimeout(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setRecordingTimeLeft(null);
    
    await storageService.setRecordingStartTime(null);
  }, [storageService]);

  const startRecordingTimer = useCallback(async (maxRecordingTimeMinutes: number, startTime?: number) => {
    const currentStartTime = startTime || Date.now();
    const maxTimeMs = maxRecordingTimeMinutes * 60 * 1000;
    
    if (startTime) {
      const elapsedMs = Date.now() - startTime;
      const remainingMs = maxTimeMs - elapsedMs;
      const remainingSeconds = Math.ceil(remainingMs / 1000);
      setRecordingTimeLeft(remainingSeconds);
      
      recordingTimerRef.current = setTimeout(() => {
        const message: IDataChromeMessage = { 
          actionType: ActionType.StopRecording, 
          message: "Stop recording - time limit reached" 
        };
        communicationService.sendRequest(message, AppElement.ReactApp, AppElement.Background, (response) => {
          setIsRecording(response);
          setNotificationMessage(`Recording stopped automatically after ${maxRecordingTimeMinutes} minutes`);
          setIsSuccessNotification(false);
          stopRecordingTimer();
        });
      }, remainingMs);
    } else {
      setRecordingTimeLeft(maxRecordingTimeMinutes * 60);
      
      recordingTimerRef.current = setTimeout(() => {
        const message: IDataChromeMessage = { 
          actionType: ActionType.StopRecording, 
          message: "Stop recording - time limit reached" 
        };
        communicationService.sendRequest(message, AppElement.ReactApp, AppElement.Background, (response) => {
          setIsRecording(response);
          setNotificationMessage(`Recording stopped automatically after ${maxRecordingTimeMinutes} minutes`);
          setIsSuccessNotification(false);
          stopRecordingTimer();
        });
      }, maxTimeMs);
      
      await storageService.setRecordingStartTime(currentStartTime);
    }

    countdownTimerRef.current = setInterval(() => {
      setRecordingTimeLeft(prevTime => {
        if (prevTime === null || prevTime <= 1) {
          return null;
        }
        return prevTime - 1;
      });
    }, 1000);
  }, [communicationService, stopRecordingTimer, storageService]);

  const sendRecordingStatus = useCallback(async () => {
    if (isRecording) {
      const message: IDataChromeMessage = { 
        actionType: ActionType.StopRecording, 
        message: "Stop recording" 
      };
      communicationService.sendRequest(message, AppElement.ReactApp, AppElement.Background, async (response) => {
        setIsRecording(response);
        await stopRecordingTimer();
      });
    } else {
      const settings = await storageService.getSettings();
      const message: IDataChromeMessage = { 
        actionType: ActionType.StartRecording, 
        message: "Start recording" 
      };
      
      communicationService.sendRequest(message, AppElement.ReactApp, AppElement.Background, (response) => {
        setIsRecording(response);
        
        if (response && settings.maximumRecordingTimeMinutes && settings.maximumRecordingTimeMinutes > 0) {
          startRecordingTimer(settings.maximumRecordingTimeMinutes);
        }
      });
    }
  }, [communicationService, isRecording, storageService, stopRecordingTimer, startRecordingTimer]);

  const loadAllPredefinedFromSettings = useCallback(async (s: ISettingsModel) => {
    if (!s?.showPredefinedActions) {
      setPredefinedActions([]);
      return;
    }

    setPredefinedActionsLoading(true);
    try {
      const parts: IActionModel[][] = [];
      if (s.loadDefaultPredefinedActions) {
        const defaults = await predefinedActionsService.fetchDefaultPredefinedActions();
        parts.push(defaults);
      }
      if (s.predefinedActionsUrl && s.predefinedActionsUrl.trim() !== '') {
        const fromUrl = await predefinedActionsService.fetchPredefinedActions(s.predefinedActionsUrl);
        parts.push(fromUrl);
      }
      const combined = ([] as IActionModel[]).concat(...parts);
      const deduplicated = predefinedActionsService.deduplicateActions(combined);
      setPredefinedActions(deduplicated);
    } catch (error) {
      console.error('Failed to load predefined actions (defaults/custom):', error);
      setPredefinedActions([]);
    } finally {
      setPredefinedActionsLoading(false);
    }
  }, [predefinedActionsService]);

  const handleSettingsChange = useCallback(async (updatedSettings: ISettingsModel) => {
    setSettings(updatedSettings);
    
    // Reload predefined actions from defaults and/or custom URL
    await loadAllPredefinedFromSettings(updatedSettings);
  }, [loadAllPredefinedFromSettings]);

  const handleCopyPredefinedAction = useCallback((action: IActionModel) => {
    if (isV3PowerAutomateEditor) {
      communicationService.sendRequest(
        { actionType: ActionType.SetSelectedActionsIntoClipboardV3, message: [action] },
        AppElement.ReactApp,
        AppElement.Content,
        (response) => {
          if (!response) {
            setNotificationMessage(V3_COPY_FAILED_MESSAGE);
            setIsSuccessNotification(false);
            return;
          }
          navigator.clipboard.writeText(response);
          setNotificationMessage("Action copied — paste it in the Power Automate editor");
          setIsSuccessNotification(true);
        }
      );
    } else {
      communicationService.sendRequest(
        { actionType: ActionType.CopyAction, message: [action] },
        AppElement.ReactApp,
        AppElement.Content
      );
      setNotificationMessage("Action copied — paste it in the Power Automate editor");
      setIsSuccessNotification(true);
    }
  }, [communicationService, isV3PowerAutomateEditor]);

  const refreshPredefinedActions = useCallback(async () => {
    if (!settings) return;
    setPredefinedActionsLoading(true);
    try {
      await predefinedActionsService.clearCache();
      await loadAllPredefinedFromSettings(settings);
      setNotificationMessage('Predefined actions refreshed successfully');
      setIsSuccessNotification(true);
    } catch (error) {
      console.error('Failed to refresh predefined actions:', error);
      setNotificationMessage('Failed to refresh predefined actions');
      setIsSuccessNotification(false);
    } finally {
      setPredefinedActionsLoading(false);
    }
  }, [settings, predefinedActionsService, loadAllPredefinedFromSettings]);

  const initData = useCallback(async () => {
    const settings = await storageService.getSettings();
    setSettings(settings);

    getRecordingPageSetting(settings.isRecordingPage ?? null);
    getClassicPASetting(settings.isClassicPowerAutomatePage ?? null);
    getNewPASetting(settings.isModernPowerAutomatePage ?? null);

    communicationService.sendRequest({ actionType: ActionType.CheckIfPageHasActionsToCopy, message: "Check If Page has actions to copy" }, AppElement.ReactApp, AppElement.Content, (response) => {
      setHasActionsOnPageToCopy(response)
    });

    storageService.getRecordedActions().then((actions) => {
      setActions(actions);
    });

    storageService.getMyClipboardActions().then((actions) => {
      setMyClipboardActions(actions);
    });

    storageService.getFavoriteActions().then((actions) => {
      setFavoriteActions(actions);
    });

    // Load predefined actions (defaults/custom)
    await loadAllPredefinedFromSettings(settings);

    storageService.getIsRecordingValue().then((isRecording) => {
      setIsRecording(isRecording);
      
      if (isRecording && settings.recordingStartTime && settings.maximumRecordingTimeMinutes) {
        const elapsedMs = Date.now() - settings.recordingStartTime;
        const maxTimeMs = settings.maximumRecordingTimeMinutes * 60 * 1000;
        const remainingMs = maxTimeMs - elapsedMs;
        
        if (remainingMs > 0) {
          const remainingSeconds = Math.ceil(remainingMs / 1000);
          setRecordingTimeLeft(remainingSeconds);
          startRecordingTimer(settings.maximumRecordingTimeMinutes, settings.recordingStartTime);
        } else {
          const message: IDataChromeMessage = { 
            actionType: ActionType.StopRecording, 
            message: "Stop recording - time limit already reached" 
          };
          communicationService.sendRequest(message, AppElement.ReactApp, AppElement.Background, (response) => {
            setIsRecording(response);
            setNotificationMessage(`Recording was stopped automatically - time limit exceeded`);
            setIsSuccessNotification(false);
            stopRecordingTimer();
          });
        }
      }
    });

  }, [communicationService, storageService, getRecordingPageSetting, getClassicPASetting, getNewPASetting, startRecordingTimer, stopRecordingTimer, loadAllPredefinedFromSettings]);

  useEffect(() => {
    initData();
  }, [initData]);

  useEffect(() => {
    chrome.runtime.onMessage.addListener(listenToMessage);
    return () => {
      chrome.runtime.onMessage.removeListener(listenToMessage);
    };
  }, [listenToMessage]);

  useEffect(() => {
    return () => {
      stopRecordingTimer();
    };
  }, [stopRecordingTimer]);

  const copyAllActionsFromPage = useCallback(() => {
    const message = {
      actionType: ActionType.CopyAllActionsFromPage,
      message: "Copy All Actions From the Page",
    }
    communicationService.sendRequest(message, AppElement.ReactApp, AppElement.Content);
  }, [communicationService])

  const clearActionList = useCallback(() => {
    switch (currentMode) {
      case Mode.Requests:
        storageService.clearRecordedActions();
        setActions([]);
        break;
      case Mode.CopiedActions:
        storageService.clearMyClipboardActions();
        setMyClipboardActions([]);
        break;
      case Mode.Favorites:
        storageService.clearFavoriteActions();
        setFavoriteActions([]);
        break;
      case Mode.PredefinedActions:
        setPredefinedActions([]);
        break;
      case Mode.CurrentFlow:
        setCurrentFlow(null);
        setCurrentFlowActions([]);
        setLintIssues(null);
        break;
    }
  }, [currentMode, storageService])

  const copyItems = useCallback(() => {
    const selectedActions = currentMode === Mode.Requests ? actions?.filter(a => a.isSelected) :
      currentMode === Mode.CopiedActions ? myClipboardActions?.filter(a => a.isSelected) :
        currentMode === Mode.Favorites ? favoriteActions?.filter(a => a.isSelected) :
          currentMode === Mode.PredefinedActions ? predefinedActions?.filter(a => a.isSelected) :
            currentMode === Mode.CurrentFlow ? currentFlowActions?.filter(a => a.isSelected) :
              [];

    if (!selectedActions || selectedActions.length === 0) {
      setNotificationMessage("No actions selected");
      setIsSuccessNotification(false);
      return;
    }

    const message: IDataChromeMessage = {
      actionType: ActionType.CopyAction,
      message: selectedActions,
    }
    communicationService.sendRequest(message, AppElement.ReactApp, AppElement.Content);
  }, [actions, myClipboardActions, favoriteActions, predefinedActions, currentFlowActions, currentMode, communicationService])

  const deleteAction = useCallback((action: IActionModel, oldActions: IActionModel[], setActionsFunc: (value: React.SetStateAction<IActionModel[]>)
    => void, actionType: ActionType) => {
    const message: IDataChromeMessage = {
      actionType: actionType,
      message: action,
    }
    communicationService.sendRequest(message, AppElement.ReactApp, AppElement.Background, (response) => {
      const myArray = [...(oldActions || [])];
      const index = myArray.findIndex((a) => a.id === action.id);
      myArray.splice(index, 1);
      setActionsFunc(myArray);
    });
  }, [communicationService])

  const deleteRecordedAction = useCallback((action: IActionModel) => {
    deleteAction(action, actions, setActions, ActionType.DeleteAction);
  }, [actions, setActions, deleteAction])

  const deleteMyClipboardAction = useCallback((action: IActionModel) => {
    deleteAction(action, myClipboardActions, setMyClipboardActions, ActionType.DeleteMyClipboardAction);
  }, [myClipboardActions, setMyClipboardActions, deleteAction])

  const editAction = useCallback((action: IActionModel, setActionsFunc: (value: React.SetStateAction<IActionModel[]>)
    => void, actionType: ActionType) => {
    const message: IDataChromeMessage = {
      actionType: actionType,
      message: action,
    }
    communicationService.sendRequest(message, AppElement.ReactApp, AppElement.Background, (response) => {
      if (response) {
        setActionsFunc(response);
      }
    });
  }, [communicationService])

  const editRecordedAction = useCallback((action: IActionModel) => {
    editAction(action, setActions, ActionType.UpdateAction);
  }, [setActions, editAction])

  const editMyClipboardAction = useCallback((action: IActionModel) => {
    editAction(action, setMyClipboardActions, ActionType.UpdateMyClipboardAction);
  }, [setMyClipboardActions, editAction])

  const editFavoriteAction = useCallback((action: IActionModel) => {
    storageService.updateFavoriteAction(action).then((updatedFavorites) => {
      setFavoriteActions(updatedFavorites);
    });
  }, [storageService])

  const updateFavoriteStatusInLists = useCallback((actionId: string, isFavorite: boolean) => {
    setActions(prevActions =>
      (prevActions ?? []).map(action =>
        action.id === actionId ? { ...action, isFavorite } : action
      )
    );

    setMyClipboardActions(prevActions =>
      (prevActions ?? []).map(action =>
        action.id === actionId ? { ...action, isFavorite } : action
      )
    );

    setPredefinedActions(prevActions =>
      (prevActions ?? []).map(action =>
        action.id === actionId ? { ...action, isFavorite } : action
      )
    );

    setCurrentFlowActions(prevActions =>
      (prevActions ?? []).map(action =>
        action.id === actionId ? { ...action, isFavorite } : action
      )
    );
  }, [])

  const deleteFavoriteAction = useCallback((action: IActionModel) => {
    storageService.removeFavoriteAction(action).then((updatedFavorites) => {
      setFavoriteActions(updatedFavorites);
      updateFavoriteStatusInLists(action.id, false);
    });
  }, [storageService, updateFavoriteStatusInLists])

  const getMyClipboardActions = useCallback(() => {
    const message: IDataChromeMessage = {
      actionType: ActionType.GetElementsFromMyClipboard,
      message: "Get My Clipboard Actions",
    }
    communicationService.sendRequest(message, AppElement.ReactApp, AppElement.Content);
  }, [communicationService])

  const changeSelection = useCallback((action: IActionModel, oldActions: IActionModel[], setActionsFunc: (value: React.SetStateAction<IActionModel[]>) => void) => {
    const allActions = [...(oldActions || [])];
    const index = allActions.findIndex(a => a.id === action.id);
    allActions[index].isSelected = !action.isSelected;
    setActionsFunc(allActions);
  }, [])

  const toggleFavorite = useCallback((action: IActionModel) => {
    if (action.isFavorite) {
      storageService.removeFavoriteAction(action).then((updatedFavorites) => {
        setFavoriteActions(updatedFavorites);
        updateFavoriteStatusInLists(action.id, false);
      });
    } else {
      const favoriteAction = { ...action, isFavorite: true };
      storageService.addFavoriteAction(favoriteAction).then((updatedFavorites) => {
        setFavoriteActions(updatedFavorites);
        updateFavoriteStatusInLists(action.id, true);
      });
    }
  }, [storageService, updateFavoriteStatusInLists])

  const changeSelectionRecordedAction = useCallback((action: IActionModel) => {
    changeSelection(action, actions, setActions);
  }, [actions, changeSelection])

  const changeCopiedActionSelection = useCallback((action: IActionModel) => {
    changeSelection(action, myClipboardActions, setMyClipboardActions);
  }, [changeSelection, myClipboardActions])

  const changeFavoriteActionSelection = useCallback((action: IActionModel) => {
    changeSelection(action, favoriteActions, setFavoriteActions);
  }, [changeSelection, favoriteActions])

  const changePredefinedActionSelection = useCallback((action: IActionModel) => {
    changeSelection(action, predefinedActions, setPredefinedActions);
  }, [changeSelection, predefinedActions])

  const changeCurrentFlowActionSelection = useCallback((action: IActionModel) => {
    changeSelection(action, currentFlowActions, setCurrentFlowActions);
  }, [changeSelection, currentFlowActions])

  const removeCurrentFlowAction = useCallback((action: IActionModel) => {
    setCurrentFlowActions(prevActions => (prevActions ?? []).filter(a => a.id !== action.id));
  }, [])

  const loadCurrentFlow = useCallback(() => {
    setIsCurrentFlowLoading(true);
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      const request = { tabId: tab?.id ?? -1, tabUrl: tab?.url ?? '' };
      // Read here rather than through the background: the background only captures the token, so a service worker
      // that is restarted while the flow is read cannot drop the answer.
      new FlowService().getCurrentFlow(request)
        .catch((error): IGetCurrentFlowResponse => ({ error: `Could not read the flow: ${error?.message || error}` }))
        .then((response: IGetCurrentFlowResponse) => {
          setIsCurrentFlowLoading(false);
          if (!response.flow) {
            setNotificationMessage(response.error || 'Could not read the flow - reload the Power Automate page and try again');
            setIsSuccessNotification(false);
            return;
          }
          const favoriteIds = new Set((favoriteActions ?? []).map(a => a.id));
          setLintIssues(null);
          setCurrentFlow(response.flow);
          setCurrentFlowActions(FlowService.toActions(response.flow).map(a => ({ ...a, isFavorite: favoriteIds.has(a.id) })));
          setNotificationMessage(`Loaded "${response.flow.displayName}"`);
          setIsSuccessNotification(true);
        });
    });
  }, [favoriteActions])

  const goToFlowAction = useCallback((name: string, parents: string[] = []) => {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const tab = tabs && tabs[0];
      const tabId = tab?.id;
      if (tabId === undefined) { return; }
      // The side panel stays open across tabs: only navigate when this tab still shows the loaded flow.
      const location = FlowService.parseFlowUrl(tab?.url || '');
      if (currentFlow && location?.flowId.toLowerCase() !== currentFlow.flowId.toLowerCase()) {
        setNotificationMessage(`This tab does not show "${currentFlow.displayName}" - open that flow or load the flow of this tab`);
        setIsSuccessNotification(false);
        return;
      }
      const message: ICommunicationChromeMessage = {
        actionType: ActionType.GoToFlowAction,
        message: { name, parents },
        from: AppElement.ReactApp,
        to: AppElement.Content
      };
      const showResult = (result?: IGoToFlowActionResult) => {
        const reason = chrome.runtime.lastError?.message;
        if (!result) {
          setNotificationMessage(`Could not reach the Power Automate page${reason ? ` (${reason})` : ''} - reload it and try again`);
          setIsSuccessNotification(false);
          return;
        }
        if (!result.found) {
          setNotificationMessage(result.message || `Could not find "${name}" in the designer`);
          setIsSuccessNotification(false);
        }
      };
      // The designer is in the top frame; if that frame does not answer, ask every frame (only the top one replies).
      chrome.tabs.sendMessage(tabId, message, { frameId: 0 }, (result?: IGoToFlowActionResult) => {
        if (result || !chrome.runtime.lastError) { showResult(result); return; }
        chrome.tabs.sendMessage(tabId, message, showResult);
      });
    });
  }, [currentFlow])

  const goToCurrentFlowAction = useCallback((action: IActionModel) => {
    const parts = action.url.split(' / ');
    goToFlowAction(action.title, parts.slice(0, -1));
  }, [goToFlowAction])

  const goToLintIssueAction = useCallback((actionName: string) => {
    const action = currentFlowActions.find(a => a.title === actionName);
    goToFlowAction(actionName, action ? action.url.split(' / ').slice(0, -1) : []);
  }, [currentFlowActions, goToFlowAction])

  const lintCurrentFlow = useCallback(async () => {
    if (!currentFlow) { return; }
    setIsLinting(true);
    const latestSettings = await storageService.getSettings();
    const result = await lintService.lint(currentFlow, latestSettings.pplintConfig);
    setIsLinting(false);
    if (result.error) {
      setNotificationMessage(result.error);
      setIsSuccessNotification(false);
      return;
    }
    setLintIssues(result.issues);
  }, [currentFlow, lintService, storageService])

  const downloadCurrentFlow = useCallback(() => {
    if (!currentFlow) { return; }
    const content = JSON.stringify({
      name: currentFlow.flowId,
      properties: {
        displayName: currentFlow.displayName,
        definition: currentFlow.definition,
        connectionReferences: currentFlow.connectionReferences
      }
    }, null, 2);
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([content], { type: 'application/json' }));
    link.download = `${currentFlow.displayName.replace(/[\\/:*?"<>|]/g, '_')}.json`;
    link.click();
    URL.revokeObjectURL(link.href);
  }, [currentFlow])

  const filteredCurrentFlowActions = useMemo(() => {
    if (!searchTerm || searchTerm.trim() === '') { return currentFlowActions; }
    const term = searchTerm.toLowerCase();
    return currentFlowActions.filter(a => a.title.toLowerCase().includes(term) || a.url.toLowerCase().includes(term));
  }, [currentFlowActions, searchTerm])

  const insertSelectedActionsToClipboard = useCallback(() => {
    const selectedActions = currentMode === Mode.Requests ? actions?.filter(a => a.isSelected) :
      currentMode === Mode.CopiedActions ? myClipboardActions?.filter(a => a.isSelected) :
        currentMode === Mode.Favorites ? favoriteActions?.filter(a => a.isSelected) :
          currentMode === Mode.PredefinedActions ? predefinedActions?.filter(a => a.isSelected) :
            currentMode === Mode.CurrentFlow ? currentFlowActions?.filter(a => a.isSelected) :
              [];

    if (!selectedActions || selectedActions.length === 0) {
      setNotificationMessage("No actions selected");
      setIsSuccessNotification(false);
      return;
    }

    communicationService.sendRequest({ actionType: ActionType.SetSelectedActionsIntoClipboardV3, message: selectedActions }, AppElement.ReactApp, AppElement.Content, (response) => {
      if (!response) {
        setNotificationMessage(V3_COPY_FAILED_MESSAGE);
        setIsSuccessNotification(false);
        return;
      }
      navigator.clipboard.writeText(response);
      setNotificationMessage("Actions have been copied - now you can paste them in the Power Automate editor");
      setIsSuccessNotification(true);
    });
  }, [actions, myClipboardActions, favoriteActions, predefinedActions, currentFlowActions, currentMode, communicationService])

  const filterActionsBySearch = useCallback((actionsToFilter: IActionModel[]) => {
    if (!searchTerm || searchTerm.trim() === '') {
      return actionsToFilter;
    }
    return actionsToFilter?.filter(action =>
      action.title.toLowerCase().includes(searchTerm.toLowerCase())
    ) || [];
  }, [searchTerm])

  const filteredActions = useMemo(() => filterActionsBySearch(actions), [actions, filterActionsBySearch]);
  const filteredMyClipboardActions = useMemo(() => filterActionsBySearch(myClipboardActions), [myClipboardActions, filterActionsBySearch]);
  const filteredFavoriteActions = useMemo(() => filterActionsBySearch(favoriteActions), [favoriteActions, filterActionsBySearch]);

  const formatTimeLeft = useCallback((seconds: number): string => {
    const minutes = Math.floor(seconds / 60);
    const remainingSeconds = seconds % 60;
    return `${minutes}:${remainingSeconds.toString().padStart(2, '0')}`;
  }, []);

  const renderRecordButton = useCallback(() => {
    const recordingTitle = isRecording 
      ? (recordingTimeLeft ? `Stop Recording (${formatTimeLeft(recordingTimeLeft)} left)` : "Stop Recording")
      : "Start Recording";
    
    const hoverText = isRecording 
      ? (recordingTimeLeft ? `Stop Action Recording (${formatTimeLeft(recordingTimeLeft)} remaining)` : "Stop Action Recording")
      : "Start Action Recording";

    return isRecordingPage && !isPowerAutomatePage && <>{isRecording ?
      <Icon
        className="App-icon"
        iconName='CircleStopSolid'
        title={recordingTitle}
        onClick={sendRecordingStatus}
        onMouseEnter={() => { setHoverMessage(hoverText) }}
        onMouseLeave={() => { setHoverMessage(null) }}>
      </Icon> :
      <Icon
        className="App-icon"
        iconName='Record2'
        title={recordingTitle}
        onClick={sendRecordingStatus}
        onMouseEnter={() => { setHoverMessage(hoverText) }}
        onMouseLeave={() => { setHoverMessage(null) }}>
      </Icon>
    }</>
  }, [isRecording, isRecordingPage, isPowerAutomatePage, sendRecordingStatus, recordingTimeLeft, formatTimeLeft])

  const renderClearButton = useCallback(() => {
    return (isRecordingPage || isPowerAutomatePage || hasActionsOnPageToCopy) && <Icon
      className="App-icon"
      iconName='Clear'
      title="Clear Items"
      onClick={clearActionList}
      onMouseEnter={() => { setHoverMessage("Remove All Items from the Current List") }}
      onMouseLeave={() => { setHoverMessage(null) }}
    ></Icon>;
  }, [clearActionList, isPowerAutomatePage, isRecordingPage, hasActionsOnPageToCopy])

  const renderCopyButton = useCallback(() => {
    return isPowerAutomatePage && !isV3PowerAutomateEditor && <Icon
      className="App-icon"
      iconName='Copy'
      title="Copy Items"
      onClick={copyItems}
      onMouseEnter={() => { setHoverMessage("Copy Items to the 'My Clipboard' Section") }}
      onMouseLeave={() => { setHoverMessage(null) }}
    ></Icon>;
  }, [copyItems, isPowerAutomatePage, isV3PowerAutomateEditor])

  const renderGetClipboardActions = useCallback(() => {
    return isPowerAutomatePage && !isV3PowerAutomateEditor && <Icon
      className="App-icon"
      iconName='DoubleChevronDown12'
      title="Get 'My Clipboard Actions'"
      onClick={getMyClipboardActions}
      onMouseEnter={() => { setHoverMessage("Retrieve Actions from the 'My Clipboard' Section") }}
      onMouseLeave={() => { setHoverMessage(null) }}
    ></Icon>;
  }, [getMyClipboardActions, isPowerAutomatePage, isV3PowerAutomateEditor])

  const renderCopyAllActionsFromPage = useCallback(() => {
    return hasActionsOnPageToCopy && !isPowerAutomatePage && <Icon
      className="App-icon"
      iconName='SetAction'
      title="Copy All Actions from the Page"
      onClick={copyAllActionsFromPage}
      onMouseEnter={() => { setHoverMessage("Copy All Actions from the Page") }}
      onMouseLeave={() => { setHoverMessage(null) }}
    ></Icon>;
  }, [copyAllActionsFromPage, hasActionsOnPageToCopy, isPowerAutomatePage])

  const renderInsertToClipboardV3Button = useCallback(() => {
    return isV3PowerAutomateEditor && <Icon
      className="App-icon"
      iconName='Copy'
      title="Add Selected Actions to Clipboard"
      onClick={insertSelectedActionsToClipboard}
      onMouseEnter={() => { setHoverMessage("Add Selected Actions to Clipboard") }}
      onMouseLeave={() => { setHoverMessage(null) }}
    ></Icon>;
  }, [insertSelectedActionsToClipboard, isV3PowerAutomateEditor])

  const onSettingsChanged = useCallback((newSettings: ISettingsModel) => {
    getRecordingPageSetting(newSettings.isRecordingPage ?? null);
    getClassicPASetting(newSettings.isClassicPowerAutomatePage ?? null);
    getNewPASetting(newSettings.isModernPowerAutomatePage ?? null);
    
    // Handle predefined actions settings change
    handleSettingsChange(newSettings);
  }, [getRecordingPageSetting, getClassicPASetting, getNewPASetting, handleSettingsChange]);

  const renderSettingsButton = useCallback(() => {
    return <Icon
      className="App-icon"
      iconName='Settings'
      title="Settings"
      onClick={() => setShowSettings(!showSettings)}
      onMouseEnter={() => { setHoverMessage("Open Extension Settings") }}
      onMouseLeave={() => { setHoverMessage(null) }}
      styles={{
        root: {
          color: showSettings ? '#0078d4' : 'white',
          backgroundColor: showSettings ? 'rgba(255, 255, 255, 0.1)' : 'transparent',
          borderRadius: '4px'
        }
      }}
    ></Icon>;
  }, [showSettings])

  return (
    <div className="App">
      <header className="App-header">
        {renderRecordButton()}
        {renderClearButton()}
        {renderCopyButton()}
        {renderGetClipboardActions()}
        {renderCopyAllActionsFromPage()}
        {renderInsertToClipboardV3Button()}
        <div style={{ marginLeft: 'auto' }}>
          {renderSettingsButton()}
        </div>
      </header>
      {notificationMessage ? <MessageBar
        messageBarType={isSuccessNotification ? MessageBarType.success : MessageBarType.warning}
        isMultiline={false}
        onDismiss={() => setNotificationMessage(null)}
        messageBarIconProps={{ iconName: isSuccessNotification ? 'Completed' : 'Warning' }}
      >{notificationMessage}
      </MessageBar> : hoverMessage ? <MessageBar
        messageBarType={MessageBarType.info}
        messageBarIconProps={{ iconName: 'Info' }}
      >{hoverMessage}
      </MessageBar> : null}

      {showSettings ? (
        <div style={{
          flex: 1,
          overflowY: 'auto',
          padding: '20px'
        }}>
          <Settings
            storageService={storageService}
            onSettingsChange={onSettingsChanged}
            placeholderService={placeholderService}
            onFavoritesImported={async () => {
              const favorites = await storageService.getFavoriteActions();
              setFavoriteActions(favorites);
            }}
          />
        </div>
      ) : (
        <Pivot
          className="App-Pivot"
          overflowBehavior="menu"
          overflowAriaLabel="More tabs"
          onLinkClick={(item: PivotItem | undefined) => {
            const mode = item?.props.itemKey;
            if (mode !== undefined) { setCurrentMode(Number(mode) as Mode); }
          }}>
          {<PivotItem
            headerText="Recorded"
            itemKey={String(Mode.Requests)}
            headerButtonProps={{ title: 'Recorded requests' }}
          >
            <ActionsList
              actions={filteredActions}
              mode={Mode.Requests}
              changeSelectionFunc={changeSelectionRecordedAction}
              deleteActionFunc={deleteRecordedAction}
              editActionFunc={editRecordedAction}
              showButton={false}
              toggleFavoriteFunc={toggleFavorite}
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
              placeholderService={placeholderService}
            />
          </PivotItem>}
          {<PivotItem
            headerText="Copied"
            itemKey={String(Mode.CopiedActions)}
            headerButtonProps={{ title: 'Copied actions' }}
          >
            <ActionsList
              actions={filteredMyClipboardActions}
              mode={Mode.CopiedActions}
              changeSelectionFunc={changeCopiedActionSelection}
              deleteActionFunc={deleteMyClipboardAction}
              editActionFunc={editMyClipboardAction}
              showButton={false}
              toggleFavoriteFunc={toggleFavorite}
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
              placeholderService={placeholderService}
            />
          </PivotItem>}
          {<PivotItem
            headerText="Favorites"
            itemKey={String(Mode.Favorites)}
          >
            <ActionsList
              actions={filteredFavoriteActions}
              mode={Mode.Favorites}
              changeSelectionFunc={changeFavoriteActionSelection}
              deleteActionFunc={deleteFavoriteAction}
              editActionFunc={editFavoriteAction}
              showButton={false}
              searchTerm={searchTerm}
              onSearchChange={setSearchTerm}
              placeholderService={placeholderService}
            />
          </PivotItem>}
          {(isPowerAutomatePage || isV3PowerAutomateEditor) && (
            <PivotItem headerText="Flow" itemKey={String(Mode.CurrentFlow)} headerButtonProps={{ title: 'The flow open in this tab' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 20px', flexWrap: 'wrap' }}>
                <PrimaryButton
                  text={currentFlow ? 'Reload flow' : 'Load current flow'}
                  iconProps={{ iconName: 'Download' }}
                  onClick={loadCurrentFlow}
                  disabled={isCurrentFlowLoading}
                />
                {Constants.LintEnabled && currentFlow && <DefaultButton text="Lint flow" iconProps={{ iconName: 'TestBeakerSolid' }} onClick={lintCurrentFlow} disabled={isLinting} />}
                {currentFlow && <DefaultButton text="Download JSON" iconProps={{ iconName: 'Save' }} onClick={downloadCurrentFlow} />}
                {(isCurrentFlowLoading || isLinting) && <Spinner size={SpinnerSize.small} />}
                {currentFlow && <span title={currentFlow.flowId}><b>{currentFlow.displayName}</b> ({currentFlowActions.length} actions)</span>}
              </div>
              {Constants.LintEnabled && lintIssues && <LintResults issues={lintIssues} onSelectAction={goToLintIssueAction} fill={areFlowActionsCollapsed} />}
              {currentFlow && <button type="button" className="App-Section-Toggle App-Section-Toggle--bar" aria-expanded={!areFlowActionsCollapsed}
                onClick={() => setAreFlowActionsCollapsed(!areFlowActionsCollapsed)}
                title={areFlowActionsCollapsed ? 'Show the actions' : 'Hide the actions'}>
                <Icon iconName={areFlowActionsCollapsed ? 'ChevronRight' : 'ChevronDown'} />
                <span>Actions ({currentFlowActions.length})</span>
              </button>}
              {!(currentFlow && areFlowActionsCollapsed) && <ActionsList
                actions={filteredCurrentFlowActions}
                mode={Mode.CurrentFlow}
                onTitleClick={goToCurrentFlowAction}
                titleClickHint="Show this action in the flow"
                changeSelectionFunc={changeCurrentFlowActionSelection}
                deleteActionFunc={removeCurrentFlowAction}
                showButton={false}
                toggleFavoriteFunc={toggleFavorite}
                searchTerm={searchTerm}
                onSearchChange={setSearchTerm}
                placeholderService={placeholderService}
              />}
            </PivotItem>
          )}
          {settings?.showPredefinedActions && (
            <PivotItem headerText="Predefined" itemKey={String(Mode.PredefinedActions)} headerButtonProps={{ title: 'Predefined actions' }}>
              <PredefinedActionsList
                actions={predefinedActions}
                isLoading={predefinedActionsLoading}
                onRefresh={refreshPredefinedActions}
                changeSelectionFunc={changePredefinedActionSelection}
                toggleFavoriteFunc={toggleFavorite}
                onCopyAction={handleCopyPredefinedAction}
                placeholderService={placeholderService}
                searchTerm={searchTerm}
                onSearchChange={setSearchTerm}
              />
            </PivotItem>
          )}
        </Pivot>
      )}
    </div >
  );
}

export default App;
