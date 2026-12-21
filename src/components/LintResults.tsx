import { useState } from "react";
import { Icon, MessageBar, MessageBarType } from "@fluentui/react";
import { ILintIssue, LintSeverity } from "../services/LintService";

export interface ILintResultsProps {
    issues: ILintIssue[];
    onSelectAction?: (actionName: string) => void;
    /** Take all the height left, e.g. when the action list below is collapsed. */
    fill?: boolean;
}

const SEVERITY_ICONS: Record<LintSeverity, { iconName: string; color: string }> = {
    error: { iconName: 'StatusErrorFull', color: '#a4262c' },
    warning: { iconName: 'WarningSolid', color: '#c19c00' },
    info: { iconName: 'InfoSolid', color: '#0078d4' },
};

const LintResults: React.FC<ILintResultsProps> = ({ issues, onSelectAction, fill }) => {
    const [collapsed, setCollapsed] = useState(false);
    const count = (severity: LintSeverity) => issues.filter(issue => issue.severity === severity).length;

    if (issues.length === 0) {
        return <MessageBar messageBarType={MessageBarType.success}>No problems found.</MessageBar>;
    }

    return <div className={`App-Lint-Results${fill && !collapsed ? ' App-Lint-Results--fill' : ''}`}>
        <button type="button" className="App-Section-Toggle" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}
            title={collapsed ? 'Show the lint results' : 'Hide the lint results'}>
            <Icon iconName={collapsed ? 'ChevronRight' : 'ChevronDown'} />
            <span>Lint results · Errors: <b>{count('error')}</b> · Warnings: <b>{count('warning')}</b> · Info: <b>{count('info')}</b></span>
        </button>
        {!collapsed && issues.map((issue, index) => {
            const icon = SEVERITY_ICONS[issue.severity] || SEVERITY_ICONS.warning;
            return <div key={index} className="App-Lint-Issue">
                <Icon iconName={icon.iconName} style={{ color: icon.color }} title={issue.severity} />
                <div>
                    <div>{issue.message}</div>
                    <div className="App-Lint-Issue-Details">
                        {issue.rule}
                        {issue.actionName && <> · {onSelectAction
                            ? <button type="button" className="App-Lint-Action-Link" onClick={() => onSelectAction(issue.actionName!)} title="Show this action in the flow">{issue.actionName}</button>
                            : issue.actionName}</>}
                    </div>
                </div>
            </div>;
        })}
    </div>;
};

export default LintResults;
