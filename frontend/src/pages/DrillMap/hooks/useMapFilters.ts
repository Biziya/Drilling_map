import { LAYER_IDS, MAP_ID } from '../config/drillMapConfig';
import type { LayerId } from '../config/drillMapConfig';
import { useMapFilters as useSharedMapFilters } from '../../../shared/map/hooks/useMapFilters';
import type { MapFilters as SharedMapFilters } from '../../../shared/map/hooks/useMapFilters';

/** Which Layers panel layers are shown. */
export type MapFilters = SharedMapFilters<LayerId>;

/** Own key, so the Techno Map's settings can never mix in. */
export const FILTERS_STORAGE_KEY = `${MAP_ID}:filters`;

/** Every layer on or off. */
export function setAllFilters(visible: boolean): MapFilters {
  return Object.fromEntries(LAYER_IDS.map((id) => [id, visible])) as Record<LayerId, boolean>;
}

/** Stored choices, every layer on unless stored as exactly false. */
export function parseFilters(value: unknown): MapFilters {
  const stored = value && typeof value === 'object' ? (value as Record<string, unknown>) : {};

  return Object.fromEntries(LAYER_IDS.map((id) => [id, stored[id] !== false])) as Record<LayerId, boolean>;
}

const RULES = { storageKey: FILTERS_STORAGE_KEY, parse: parseFilters, setAll: setAllFilters };

/** The Layers panel choices, all on at first and remembered across refreshes. */
export function useMapFilters() {
  return useSharedMapFilters(RULES);
}
