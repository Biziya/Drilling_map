import { useEffect, useMemo } from 'react';
import { hasUtmPosition } from '../projection';
import type { FetchDrillholeRecords } from '../../../services/api/mapData';
import { loadMapData, useMapDataEntry } from '../../../state/mapDataStore';
import type { MapDataFailure } from '../../../state/mapDataStore';
import type { DrillholeApiRecord } from '../../../types/drillhole';
import type { MapDataStatus, MapId } from '../../../types/map';

/**
 * What a map can show:
 *   loading     - nothing yet, a request is running
 *   ready       - drillholes on screen
 *   empty       - the backend returned no drillholes
 *   unplaceable - drillholes arrived, but none with usable UTM coordinates
 *   unavailable - no cache and the backend request failed
 */
export interface MapData {
  status: MapDataStatus;
  /**
   * Drillholes with usable UTM coordinates, not yet placed: where they land
   * depends on the selected base map's corners (see the page's projectRecords).
   */
  records: DrillholeApiRecord[];
  isFetching: boolean;
  /** Why the last request failed, or null. */
  failure: MapDataFailure | null;
  /** Asks the backend for fresh data, bypassing its cache. */
  refresh: () => void;
}

/**
 * One map's drillholes: the IndexedDB cache first, then the backend,
 * automatically. Each map passes its own id and endpoint, so the two maps'
 * data never mix.
 */
export function useMapData(mapId: MapId, fetchRecords: FetchDrillholeRecords): MapData {
  const { records, isFetching, failure } = useMapDataEntry(mapId);

  useEffect(() => {
    void loadMapData(mapId, fetchRecords);
  }, [mapId, fetchRecords]);

  const placeable = useMemo(() => (records ?? []).filter(hasUtmPosition), [records]);

  let status: MapDataStatus = 'ready';
  if (!records) status = failure && !isFetching ? 'unavailable' : 'loading';
  else if (records.length === 0) status = 'empty';
  else if (placeable.length === 0) status = 'unplaceable';

  return {
    status,
    records: placeable,
    isFetching,
    failure,
    refresh: () => void loadMapData(mapId, fetchRecords, { manual: true }),
  };
}
