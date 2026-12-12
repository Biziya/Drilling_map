import { MAP_ID } from '../config/technoMapConfig';
import { parseFilters, setAllFilters } from '../utils/mapFilters';
import { useMapFilters as useSharedMapFilters } from '../../../shared/map/hooks/useMapFilters';

/** Own key, so the Exploration Map's settings can never mix in. */
export const FILTERS_STORAGE_KEY = `${MAP_ID}:filters`;

const RULES = { storageKey: FILTERS_STORAGE_KEY, parse: parseFilters, setAll: setAllFilters };

/** The 12 visibility filters, all on at first and remembered across refreshes. */
export function useMapFilters() {
  return useSharedMapFilters(RULES);
}
