import { useId, useState } from 'react';
import { TagBadge } from './tag-badge';

// Suggestions for the typed text: names starting with it first, then names
// containing it, alphabetically within each group. Case is ignored.
export function tagSuggestions(
  known: readonly string[],
  applied: readonly string[],
  query: string,
) {
  const needle = query.trim().toLocaleLowerCase();
  const order = (name: string) =>
    name.toLocaleLowerCase().startsWith(needle) ? 0 : 1;
  return known
    .filter(
      (name) =>
        !applied.includes(name) && name.toLocaleLowerCase().includes(needle),
    )
    .sort(
      (a, b) =>
        order(a) - order(b) ||
        a.localeCompare(b, undefined, { sensitivity: 'base' }),
    );
}

/**
 * Tag field with suggestions, like Inkdrop: focusing it lists the existing
 * tags, typing filters them, and a name that does not exist can be created.
 * https://www.w3.org/WAI/ARIA/apg/patterns/combobox/
 */
export function TagInput({
  known,
  applied,
  disabled,
  maxLength,
  onAdd,
}: {
  known: readonly string[];
  applied: readonly string[];
  disabled: boolean;
  maxLength: number;
  onAdd: (name: string) => void;
}) {
  const id = useId();
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const typed = query.trim();
  const matches = tagSuggestions(known, applied, typed);
  // An exact match, ignoring case, reuses the existing spelling.
  const existing = known.find(
    (name) => name.toLocaleLowerCase() === typed.toLocaleLowerCase(),
  );
  const create = typed && !existing && !applied.includes(typed) ? typed : null;
  const choices = [...matches, ...(create ? [create] : [])];
  const current = Math.min(active, choices.length - 1);
  const close = () => {
    setOpen(false);
    setActive(0);
  };
  const add = (name: string) => {
    if (name && !applied.includes(name)) onAdd(name);
    setQuery('');
    setActive(0);
  };
  // Typed text keeps the previous behaviour: Enter, comma or leaving adds it.
  const commitTyped = () => add(existing ?? typed);
  const expanded = open && !disabled && choices.length > 0;
  return (
    <div className="tag-input">
      <input
        role="combobox"
        aria-label="Añadir etiqueta"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={`${id}-list`}
        aria-activedescendant={
          expanded && current >= 0 ? `${id}-${current}` : undefined
        }
        placeholder="Añadir etiquetas"
        disabled={disabled}
        maxLength={maxLength}
        value={query}
        onFocus={() => setOpen(true)}
        // A click on the focused field reopens the list after Escape.
        onClick={() => setOpen(true)}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onBlur={() => {
          commitTyped();
          close();
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
            event.preventDefault();
            setOpen(true);
            if (choices.length)
              setActive(
                (current +
                  (event.key === 'ArrowDown' ? 1 : -1) +
                  choices.length) %
                  choices.length,
              );
          } else if (event.key === 'Enter') {
            event.preventDefault();
            if (expanded && choices[current]) add(choices[current]);
            else commitTyped();
          } else if (event.key === ',') {
            event.preventDefault();
            commitTyped();
          } else if (event.key === 'Escape' && (expanded || query)) {
            // Escape cancels: close the list and drop the typed text.
            event.preventDefault();
            event.stopPropagation();
            setQuery('');
            close();
          }
        }}
      />
      {expanded && (
        <ul id={`${id}-list`} role="listbox" className="tag-input-options">
          {choices.map((name, index) => (
            <li
              key={`${index}-${name}`}
              id={`${id}-${index}`}
              role="option"
              aria-selected={index === current}
              className="tag-input-option"
              // Keep focus in the field so blur does not add the typed text.
              onMouseDown={(event) => {
                event.preventDefault();
                add(name);
              }}
              onMouseEnter={() => setActive(index)}
            >
              {name === create ? (
                <span>Crear etiqueta «{name}»</span>
              ) : (
                <TagBadge name={name} />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
