import { useEffect } from 'react';
import type { Preferences } from '../../shared/preferences';

// Mid tones that keep their contrast on light and dark themes.
export const accentColors = {
  blue: '#3b82f6',
  violet: '#8b5cf6',
  pink: '#db2777',
  red: '#dc2626',
  orange: '#ea580c',
  green: '#16a34a',
  teal: '#0d9488',
} as const satisfies Record<
  Exclude<Preferences['accentColor'], 'theme'>,
  string
>;

// Set on the root element so dialogs and plugin windows follow them too.
export function useInterfacePreferences({
  accentColor,
  noteListDensity,
  reduceMotion,
  findBarPlacement,
  blurDialogBackdrop,
}: Preferences) {
  useEffect(() => {
    const { dataset, style } = document.documentElement;
    dataset.density = noteListDensity;
    dataset.reduceMotion = String(reduceMotion);
    dataset.findBar = findBarPlacement;
    dataset.dialogBlur = String(blurDialogBackdrop);
    if (accentColor === 'theme') style.removeProperty('--primary-color');
    else style.setProperty('--primary-color', accentColors[accentColor]);
  }, [
    accentColor,
    noteListDensity,
    reduceMotion,
    findBarPlacement,
    blurDialogBackdrop,
  ]);
}
