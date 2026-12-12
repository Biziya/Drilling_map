import { useCallback } from 'react';
import { useStoredState } from './useStoredState';

/** Which of a page's layers or filters are on. */
export type MapFilters<Id extends string> = Readonly<Record<Id, boolean>>;

export interface MapFilterRules<Id extends string> {
  /** Where the choices are remembered; each page has its own key. */
  storageKey: string;
  /** Stored choices -> a complete, valid set. */
  parse: (stored: unknown) => MapFilters<Id>;
  /** Every layer on or off. */
  setAll: (visible: boolean) => MapFilters<Id>;
}

/** The Layers panel choices, remembered across refreshes. */
export function useMapFilters<Id extends string>({ storageKey, parse, setAll: allTo }: MapFilterRules<Id>) {
  const [filters, setFilters] = useStoredState(storageKey, parse);

  // Stable, so the memoised Layers panel skips the re-render on every pan frame.
  const setFilter = useCallback(
    (id: Id, visible: boolean) => setFilters((current) => ({ ...current, [id]: visible })),
    [setFilters],
  );
  const setAll = useCallback((visible: boolean) => setFilters(allTo(visible)), [setFilters, allTo]);

  return { filters, setFilter, setAll };
}
