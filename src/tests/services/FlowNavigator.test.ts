import { FlowNavigator } from '../../services/FlowNavigator';

const noDelay = () => Promise.resolve();
const navigator = () => new FlowNavigator(document, noDelay);

describe('FlowNavigator', () => {
    afterEach(() => { document.body.innerHTML = ''; });

    it('builds the id of the designer search result from the action name', () => {
        expect(FlowNavigator.toSearchResultId('When_a_file_is_created_(properties_only)')).toBe('when_a_file_is_created__properties_only_');
        expect(FlowNavigator.toSearchResultId('Set_TeamLeader_variable')).toBe('set_teamleader_variable');
    });

    it('opens the designer search and clicks the result in the new designer', async () => {
        document.body.innerHTML = `<div class="react-flow"></div><button id="control-search-button"></button>`;
        const onResult = jest.fn();
        const onInput = jest.fn();
        document.getElementById('control-search-button')!.addEventListener('click', () => {
            document.body.insertAdjacentHTML('beforeend', `
                <div data-automation-id="msla-panel-root-NodeSearch"><input />
                    <div data-automation-id="flow-op-search-result-set_teamleader_variable"></div>
                </div>`);
            document.querySelector('input')!.addEventListener('input', e => onInput((e.target as HTMLInputElement).value));
            document.querySelector('[data-automation-id="flow-op-search-result-set_teamleader_variable"]')!.addEventListener('click', onResult);
        });

        const result = await navigator().goToAction({ name: 'Set_TeamLeader_variable', parents: ['Switch', 'HR'] });

        expect(result).toEqual({ found: true, editor: 'new' });
        expect(onInput).toHaveBeenCalledWith('Set TeamLeader variable');
        expect(onResult).toHaveBeenCalled();
    });

    it('falls back to the card in view when the new designer has no search', async () => {
        document.body.innerHTML = `
            <div class="react-flow">
                <div class="react-flow__node" data-id="Call_order_API"><div data-automation-id="card-call_order_api"></div></div>
            </div>`;
        const onClick = jest.fn();
        document.querySelector('[data-automation-id="card-call_order_api"]')!.addEventListener('click', onClick);

        expect(await navigator().goToAction({ name: 'Call_order_API' })).toEqual({ found: true, editor: 'new' });
        expect(onClick).toHaveBeenCalled();
    });

    it('reports an action the new designer does not have', async () => {
        document.body.innerHTML = `<div class="react-flow"><div class="react-flow__node" data-id="Other"></div></div>`;

        expect(await navigator().goToAction({ name: 'Missing' })).toEqual({
            found: false, editor: 'new', message: 'Could not find "Missing" in the designer.'
        });
    });

    it('expands the parent cards along the path in the classic designer', async () => {
        const classicCard = (title: string) => `<div class="msla-card" data-title="${title}"><div class="msla-card-title-group"><div class="msla-card-title">${title}</div></div></div>`;
        document.body.innerHTML = classicCard('Check document type');
        const expanded: string[] = [];
        // Expanding a card renders its children; a collapsed card is short, an expanded one tall.
        const children: Record<string, string[]> = { 'Check document type': ['HR', 'Default'], 'HR': ['Apply to each manager'], 'Apply to each manager': ['Set variable managers'] };
        document.body.addEventListener('click', e => {
            const card = (e.target as HTMLElement).closest<HTMLElement>('.msla-card')!;
            const title = card.dataset.title!;
            expanded.push(title);
            (children[title] || []).forEach(child => card.insertAdjacentHTML('beforeend', classicCard(child)));
        });
        jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
            return { height: expanded.includes(this.dataset.title || '') ? 200 : 40 } as DOMRect;
        });
        HTMLElement.prototype.scrollIntoView = jest.fn();

        const result = await navigator().goToAction({ name: 'Set_variable_managers', parents: ['Check_document_type', 'HR', 'Apply_to_each_manager'] });

        expect(result).toEqual({ found: true, editor: 'classic' });
        expect(expanded).toEqual(['Check document type', 'HR', 'Apply to each manager', 'Set variable managers']);
        expect(HTMLElement.prototype.scrollIntoView).toHaveBeenCalled();
        jest.restoreAllMocks();
    });

    it('looks for each classic parent inside the one found before it', async () => {
        const card = (title: string, inner = '') => `<div class="msla-card" data-title="${title}"><div class="msla-card-title-group"><div class="msla-card-title">${title}</div></div>${inner}</div>`;
        // Two expanded Switches, each with a collapsed Default case; only the second one holds the action.
        document.body.innerHTML = card('First switch', card('Default')) + card('Second switch', card('Default'));
        const defaults = document.querySelectorAll<HTMLElement>('[data-title="Default"]');
        const clicked: HTMLElement[] = [];
        defaults.forEach(d => d.querySelector('.msla-card-title-group')!.addEventListener('click', () => {
            clicked.push(d);
            d.insertAdjacentHTML('beforeend', card('Notify owner'));
        }));
        jest.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
            return { height: this.dataset.title === 'Default' && !clicked.includes(this) ? 40 : 200 } as DOMRect;
        });
        HTMLElement.prototype.scrollIntoView = jest.fn();

        const result = await navigator().goToAction({ name: 'Notify_owner', parents: ['Second_switch', 'default'] });

        expect(result).toEqual({ found: true, editor: 'classic' });
        expect(clicked).toEqual([defaults[1]]);
        jest.restoreAllMocks();
    });

    it('reports a missing classic card', async () => {
        document.body.innerHTML = `<div class="msla-card"><div class="msla-card-title">Other</div></div>`;

        expect(await navigator().goToAction({ name: 'Missing', parents: ['Try', 'else'] })).toEqual({
            found: false, editor: 'classic', message: 'Could not find "Missing" in the designer.'
        });
    });
});
