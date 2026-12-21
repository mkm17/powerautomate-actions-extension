export class Constants {
    public static readonly MSGraphUrl = 'https://graph.microsoft.com/';
    public static readonly PowerAutomateUrl = 'make.powerautomate.com';
    public static readonly PowerAppsUrl = 'make.powerapps.com';

    public static readonly SharePointIcon = 'https://conn-afd-prod-endpoint-bmc9bqahasf3grgk.b01.azurefd.net/releases/v1.0.1723/1.0.1723.3986/sharepointonline/icon.png';
    public static readonly FlowActionIcon = 'data:image/svg+xml;base64,' + btoa('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><rect width="32" height="32" fill="#486991"/><path d="M9 11h14v2H9zm0 4h14v2H9zm0 4h9v2H9z" fill="#fff"/></svg>');
    public static readonly HttpRequestIcon = 'https://content.powerapps.com/resource/makerx/static/pauto/images/designeroperations/http.a0aaded8.png';

    public static readonly MyClipboardItemClass = 'fl-MyClipboardRecommendationItem';
    public static readonly MyClipboardItemNameClass = 'fl-MyClipboardRecommendationItem-copy';
    public static readonly MyClipboardItemIconClass = 'fl-MyClipboardRecommendationItem-icon';
    public static readonly MyClipboardItemDetailsId = 'fl-IconButton-tooltip';

    public static readonly CopyTextareaClassName = 'copyTextareaPowerAutomateCode';
    public static readonly BlogActionClass = 'powerAutomateCode';

    public static readonly SharePointPageClass = 'SPPageChrome';
    public static readonly SharePointPageClass2 = 'spoAppComponent';
    public static readonly SharePointClassicPageClass = 's4-ribbonrow';

    public static readonly PowerAutomateNewEditorClassV3 = 'fl-V3DesignerPage';
    public static readonly PowerAutomateLocalStorageKeyV3 = 'msla-clipboard';

    public static readonly GraphExplorerUrl = 'https://developer.microsoft.com/en-us/graph/graph-explorer';
    public static readonly SharePointAdminUrl = 'layouts/15/online/AdminHome.aspx';
    public static readonly SPIframeFixUrl = 'https://webshell.suite.office.com/iframe/TokenFactoryIframe';

    // Flow linting (pplint) is not released yet: set to true to show the Lint flow button,
    // the lint results and the lint section in Settings.
    public static readonly LintEnabled = false;

    // Predefined Actions
    public static readonly PredefinedActionsGitHubApiUrl = 'https://api.github.com/repos/mkm17/powerautomate-actions-extension/contents/predefined-actions';
    public static readonly PredefinedActionsBaseUrl = 'https://raw.githubusercontent.com/mkm17/powerautomate-actions-extension/refs/heads/main/predefined-actions';
}