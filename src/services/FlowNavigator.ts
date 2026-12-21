export interface IGoToFlowActionRequest {
    name: string;
    /** Path to the action: the blocks (Scope, Condition, Switch, loop) and branches it sits in, outermost first. */
    parents?: string[];
}

export interface IGoToFlowActionResult {
    found: boolean;
    editor?: "new" | "classic";
    message?: string;
}

const HIGHLIGHT_MS = 2000;
const WAIT_STEP_MS = 100;
const WAIT_TIMEOUT_MS = 3000;
const EXPAND_DELAY_MS = 600;

// Shows an action of the open flow in the Power Automate designer.
// New designer: uses the designer's own "Go to operation" search, which expands the groups the action is in, pans the
// canvas to it and opens its panel (the canvas only renders the nodes in view, so the action may not be in the page yet).
// Classic designer: expands the parent cards along the action's path, then scrolls to the action's card and expands it.
export class FlowNavigator {

    constructor(private doc: Document = document, private delay: (ms: number) => Promise<void> = FlowNavigator.sleep) {
    }

    public async goToAction(request: IGoToFlowActionRequest): Promise<IGoToFlowActionResult> {
        const isNewDesigner = !!this.doc.querySelector(".react-flow");
        const result = isNewDesigner
            ? await this.goToActionInNewDesigner(request.name)
            : await this.goToActionInClassicDesigner(request.name, request.parents || []);
        return result.found ? result : { ...result, message: `Could not find "${request.name}" in the designer.` };
    }

    private async goToActionInNewDesigner(name: string): Promise<IGoToFlowActionResult> {
        const searchResult = await this.findInOperationSearch(name);
        if (searchResult) {
            searchResult.click();
            await this.delay(EXPAND_DELAY_MS);
            const card = this.findNewDesignerCard(name);
            if (card) { this.highlight(card); }
            return { found: true, editor: "new" };
        }
        // The search is not available: fall back to the card, which is only there when it is in view.
        const card = this.findNewDesignerCard(name);
        if (!card) {
            return { found: false, editor: "new" };
        }
        card.click();
        this.highlight(card);
        return { found: true, editor: "new" };
    }

    private async findInOperationSearch(name: string): Promise<HTMLElement | null> {
        const resultId = `flow-op-search-result-${FlowNavigator.toSearchResultId(name)}`;
        const panelSelector = '[data-automation-id="msla-panel-root-NodeSearch"]';
        let panel = this.doc.querySelector<HTMLElement>(panelSelector);
        if (!panel) {
            const searchButton = this.doc.querySelector<HTMLElement>("#control-search-button");
            if (!searchButton) { return null; }
            searchButton.click();
            panel = await this.waitFor(() => this.doc.querySelector<HTMLElement>(panelSelector));
            if (!panel) { return null; }
        }
        const searchPanel = panel;
        const findResult = () => searchPanel.querySelector<HTMLElement>(`[data-automation-id="${resultId}"]`);
        const input = searchPanel.querySelector<HTMLInputElement>("input");
        if (input) {
            // Filter the list so a long one still shows the action.
            this.setInputValue(input, name.replace(/_/g, " "));
            const filtered = await this.waitFor(findResult, 1000);
            if (filtered) { return filtered; }
            this.setInputValue(input, "");
        }
        return this.waitFor(findResult, 1000);
    }

    private findNewDesignerCard(name: string): HTMLElement | null {
        const node = Array.from(this.doc.querySelectorAll<HTMLElement>(".react-flow__node"))
            .find(n => n.getAttribute("data-id") === name);
        return node ? (node.querySelector<HTMLElement>('[data-automation-id^="card-"]') || node) : null;
    }

    private async goToActionInClassicDesigner(name: string, parents: string[]): Promise<IGoToFlowActionResult> {
        // Classic cards hold no action name, only the title, which shows the name with spaces for underscores.
        // Condition branches have no card of their own; a Switch case's card shows the case name.
        // A card holds the cards of its children, so each lookup searches only inside the parent found before it
        // (two Switches both have a "Default" case).
        let scope: ParentNode = this.doc;
        for (const parent of parents) {
            if (parent === "else") { continue; }
            const card = this.findClassicCard(parent === "default" ? "Default" : parent, scope);
            if (!card) { continue; }
            if (FlowNavigator.isCollapsedClassicCard(card)) {
                card.querySelector<HTMLElement>(".msla-card-title-group")?.click();
                await this.delay(EXPAND_DELAY_MS);
            }
            scope = card;
        }
        const card = this.findClassicCard(name, scope);
        if (!card) {
            return { found: false, editor: "classic" };
        }
        if (FlowNavigator.isCollapsedClassicCard(card)) {
            card.querySelector<HTMLElement>(".msla-card-title-group")?.click();
        }
        card.scrollIntoView({ block: "center", behavior: "smooth" });
        this.highlight(card);
        return { found: true, editor: "classic" };
    }

    private findClassicCard(name: string, scope: ParentNode = this.doc): HTMLElement | undefined {
        const titles = [name, name.replace(/_/g, " ")];
        return Array.from(scope.querySelectorAll<HTMLElement>(".msla-card")).find(c => {
            const title = (c.querySelector(".msla-card-title")?.textContent || "").trim();
            return titles.includes(title);
        });
    }

    // A collapsed card shows only its header.
    private static isCollapsedClassicCard(card: HTMLElement): boolean {
        return card.getBoundingClientRect().height < 60;
    }

    // The designer builds the id from the action name in lower case, with every character other than a letter or a digit as "_".
    public static toSearchResultId(name: string): string {
        return name.toLowerCase().replace(/[^a-z0-9]/g, "_");
    }

    private setInputValue(input: HTMLInputElement, value: string) {
        const view = this.doc.defaultView || window;
        const setter = Object.getOwnPropertyDescriptor((view as any).HTMLInputElement.prototype, "value")?.set;
        if (setter) { setter.call(input, value); } else { input.value = value; }
        input.dispatchEvent(new Event("input", { bubbles: true }));
    }

    private async waitFor<T>(find: () => T | null, timeout: number = WAIT_TIMEOUT_MS): Promise<T | null> {
        for (let waited = 0; ; waited += WAIT_STEP_MS) {
            const found = find();
            if (found || waited >= timeout) { return found; }
            await this.delay(WAIT_STEP_MS);
        }
    }

    private highlight(element: HTMLElement) {
        const previous = element.style.outline;
        element.style.outline = "3px solid #ffb900";
        setTimeout(() => { element.style.outline = previous; }, HIGHLIGHT_MS);
    }

    private static sleep(ms: number): Promise<void> {
        return new Promise(resolve => setTimeout(resolve, ms));
    }
}
