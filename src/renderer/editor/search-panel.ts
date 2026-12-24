import {
  SearchQuery,
  closeSearchPanel,
  findNext,
  findPrevious,
  getSearchQuery,
  replaceAll,
  replaceNext,
  search,
  selectMatches,
  setSearchQuery,
} from '@codemirror/search';
import type { EditorState } from '@codemirror/state';
import {
  EditorView,
  type Command,
  type Panel,
  type ViewUpdate,
} from '@codemirror/view';
import { domIcon } from './dom-icon';

const maximumMatches = 2000;

/** The position of the selected match and how many there are. */
export function countMatches(state: EditorState, query: SearchQuery) {
  const result = { current: 0, total: 0, more: false };
  if (!query.valid) return result;
  const { from, to } = state.selection.main;
  const cursor = query.getCursor(state);
  for (let next = cursor.next(); !next.done; next = cursor.next()) {
    if (result.total === maximumMatches) {
      result.more = true;
      break;
    }
    result.total++;
    if (next.value.from === from && next.value.to === to)
      result.current = result.total;
  }
  return result;
}

const options = [
  ['caseSensitive', 'Aa', 'Distinguir mayúsculas'],
  ['wholeWord', 'ab', 'Palabra completa'],
  ['regexp', '.*', 'Expresión regular'],
] as const;

// CodeMirror's search keeps working as before (query, matches, commands); this
// only replaces its default form with a card that floats over the text, so
// opening it does not push the note down.
function createSearchPanel(view: EditorView): Panel {
  let query = getSearchQuery(view.state);
  const button = (label: string, content: Node | string, run: () => void) => {
    const element = document.createElement('button');
    element.type = 'button';
    element.setAttribute('aria-label', label);
    element.title = label;
    element.append(content);
    element.addEventListener('click', run);
    return element;
  };
  const input = (name: 'search' | 'replace', label: string) => {
    const element = document.createElement('input');
    element.name = name;
    element.type = 'text';
    element.placeholder = label;
    element.setAttribute('aria-label', label);
    element.autocomplete = 'off';
    element.spellcheck = false;
    element.value = query[name];
    element.addEventListener('input', () => {
      commit({ [name]: element.value });
      if (name === 'search') revealFrom(view.state.selection.main.from);
    });
    return element;
  };
  const row = (...children: Node[]) => {
    const element = document.createElement('div');
    element.className = 'cm-search-row';
    element.append(...children);
    return element;
  };
  const commit = (change: Partial<SearchQuery>) => {
    const { search, replace, caseSensitive, regexp, wholeWord } = query;
    const next = new SearchQuery({
      search,
      replace,
      caseSensitive,
      regexp,
      wholeWord,
      ...change,
    });
    if (!next.eq(query)) view.dispatch({ effects: setSearchQuery.of(next) });
  };
  // While typing, go to the first match at or after the cursor.
  const revealFrom = (position: number) => {
    if (!query.valid) return;
    const after = query.getCursor(view.state, position).next();
    const match = after.done ? query.getCursor(view.state).next() : after;
    if (match.done) return;
    const { from, to } = match.value;
    view.dispatch({
      selection: { anchor: from, head: to },
      effects: EditorView.scrollIntoView(from, { y: 'center' }),
      userEvent: 'select.search',
    });
  };
  const run = (command: Command) => () => void command(view);

  const searchField = input('search', 'Buscar en la nota');
  searchField.setAttribute('main-field', 'true');
  const replaceField = input('replace', 'Reemplazar por');
  const status = document.createElement('span');
  status.setAttribute('role', 'status');
  const toggles = options.map(([name, text, label]) => {
    const element = button(label, text, () => {
      commit({ [name]: !query[name] });
      searchField.focus();
    });
    element.className = 'cm-search-option';
    return element;
  });
  const field = document.createElement('div');
  field.className = 'cm-search-field';
  field.append(domIcon('search', 14), searchField, ...toggles);
  const previous = button(
    'Coincidencia anterior',
    domIcon('up'),
    run(findPrevious),
  );
  const following = button(
    'Coincidencia siguiente',
    domIcon('down'),
    run(findNext),
  );
  const selectAll = button('Seleccionar todas', 'Todas', () => {
    selectMatches(view);
    view.focus();
  });
  selectAll.className = 'cm-search-text';
  const close = button('Cerrar búsqueda', domIcon('close'), () => {
    closeSearchPanel(view);
    view.focus();
  });
  const replaceButton = button('Reemplazar', 'Reemplazar', run(replaceNext));
  const replaceAllButton = button('Reemplazar todas', 'Todas', run(replaceAll));
  replaceButton.className = replaceAllButton.className = 'cm-search-text';
  const replaceWrapper = document.createElement('div');
  replaceWrapper.className = 'cm-search-field';
  replaceWrapper.append(replaceField);
  const replaceRow = row(replaceWrapper, replaceButton, replaceAllButton);
  const expand = button('Mostrar reemplazar', domIcon('right'), () => {
    setExpanded(!!replaceRow.hidden);
    (replaceRow.hidden ? searchField : replaceField).focus();
  });
  expand.className = 'cm-search-expand';
  const setExpanded = (expanded: boolean) => {
    replaceRow.hidden = !expanded;
    expand.setAttribute('aria-expanded', String(expanded));
  };
  setExpanded(!!query.replace);
  // The «Reemplazar» command focuses this field, hidden or not.
  replaceField.addEventListener('focus', () => setExpanded(true));

  // The count and its buttons move to the next line together in a narrow pane.
  const actions = document.createElement('div');
  actions.className = 'cm-search-actions';
  actions.append(status, previous, following, selectAll, close);

  const dom = document.createElement('div');
  dom.className = 'cm-search';
  dom.setAttribute('role', 'search');
  const rows = document.createElement('div');
  rows.className = 'cm-search-rows';
  rows.append(row(field, actions), replaceRow);
  dom.append(expand, rows);
  dom.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter' || event.isComposing) return;
    if (event.target === searchField) {
      event.preventDefault();
      (event.shiftKey ? findPrevious : findNext)(view);
    } else if (event.target === replaceField) {
      event.preventDefault();
      replaceNext(view);
    }
  });

  const refresh = () => {
    const { current, total, more } = countMatches(view.state, query);
    const invalid = !!query.search && !query.valid;
    status.textContent = !query.search
      ? ''
      : invalid
        ? 'Expresión no válida'
        : !total
          ? 'Sin resultados'
          : `${current || '–'} de ${total}${more ? '+' : ''}`;
    field.toggleAttribute('data-empty', !!query.search && !total);
    for (const element of [previous, following, selectAll])
      element.disabled = !total;
    replaceButton.disabled = replaceAllButton.disabled =
      !total || view.state.readOnly;
    for (const [index, [name]] of options.entries())
      toggles[index].setAttribute('aria-pressed', String(query[name]));
  };
  refresh();
  return {
    dom,
    top: true,
    mount() {
      searchField.focus();
      searchField.select();
    },
    update(update: ViewUpdate) {
      const next = getSearchQuery(update.state);
      const changed = !next.eq(query);
      query = next;
      if (changed) {
        if (searchField.value !== next.search) searchField.value = next.search;
        if (replaceField.value !== next.replace)
          replaceField.value = next.replace;
      }
      if (changed || update.docChanged || update.selectionSet) refresh();
    },
  };
}

export const searchPanel = search({
  top: true,
  createPanel: createSearchPanel,
  // The card covers the first lines, so matches land in the middle.
  scrollToMatch: (range) => EditorView.scrollIntoView(range, { y: 'center' }),
});
