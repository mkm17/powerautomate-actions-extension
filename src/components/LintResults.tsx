import { Icon, MessageBar, MessageBarType } from "@fluentui/react";
import { ILintIssue, LintSeverity } from "../services/LintService";

export interface ILintResultsProps {
    issues: ILintIssue[];
    onSelectAction?: (actionName: string) => void;
}

const SEVERITY_ICONS: Record<LintSeverity, { iconName: string; color: string }> = {
    error: { iconName: 'StatusErrorFull', color: '#a4262c' },
    warning: { iconName: 'WarningSolid', color: '#c19c00' },
    info: { iconName: 'InfoSolid', color: '#0078d4' },
};

const LintResults: React.FC<ILintResultsProps> = ({ issues, onSelectAction }) => {
    const count = (severity: LintSeverity) => issues.filter(issue => issue.severity === severity).length;

    if (issues.length === 0) {
        return <MessageBar messageBarType={MessageBarType.success}>No problems found.</MessageBar>;
    }

    return <div className="App-Lint-Results">
        <div className="App-Lint-Summary">
            Errors: <b>{count('error')}</b> · Warnings: <b>{count('warning')}</b> · Info: <b>{count('info')}</b>
        </div>
        {issues.map((issue, index) => {
            const icon = SEVERITY_ICONS[issue.severity] || SEVERITY_ICONS.warning;
            return <div key={index} className="App-Lint-Issue">
                <Icon iconName={icon.iconName} style={{ color: icon.color }} title={issue.severity} />
                <div>
                    <div>{issue.message}</div>
                    <div className="App-Lint-Issue-Details">
                        {issue.rule}
                        {issue.actionName && <> · {onSelectAction
                            ? <span className="App-Lint-Action-Link" onClick={() => onSelectAction(issue.actionName!)} title="Show this action in the list">{issue.actionName}</span>
                            : issue.actionName}</>}
                    </div>
                </div>
            </div>;
        })}
    </div>;
};

export default LintResults;
