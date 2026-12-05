import { describe, expect, it } from 'vitest';
import { fuzzyScore } from '../../src/renderer/fuzzy';
import { matchesNotebook } from '../../src/renderer/notebooks/notebook-hierarchy';
import { tagSuggestions } from '../../src/renderer/components/tag-input';

describe('fuzzy matching in notebook and tag menus, like Telescope', () => {
  it('scores exact text first and letters in order after', () => {
    expect(fuzzyScore('Proyectos', 'proy')).toBeLessThan(
      fuzzyScore('Proyectos', 'prycts'),
    );
    expect(Number.isFinite(fuzzyScore('Proyectos', 'prycts'))).toBe(true);
    expect(fuzzyScore('Proyectos', 'xyz')).toBe(Infinity);
    expect(Number.isFinite(fuzzyScore('Diseño', 'diseno'))).toBe(true);
  });

  it('finds notebooks with letters in order', () => {
    expect(matchesNotebook('Trabajo / Proyectos', 'prycts')).toBe(true);
    expect(matchesNotebook('Trabajo / Proyectos', 'trab pry')).toBe(true);
    expect(matchesNotebook('Trabajo / Proyectos', 'zz')).toBe(false);
  });

  it('suggests tags with letters in order, best matches first', () => {
    expect(
      tagSuggestions(['Daily', 'Desarrollo', 'Trabajo', 'diy'], [], 'dly'),
    ).toEqual(['Daily']);
    expect(tagSuggestions(['Desarrollo', 'Daily'], [], 'da')).toEqual([
      'Daily',
      'Desarrollo',
    ]);
  });
});
