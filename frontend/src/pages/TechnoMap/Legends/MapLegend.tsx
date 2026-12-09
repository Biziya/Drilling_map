import { memo } from 'react';
import LayerSymbol from './LayerSymbol';
import { LegendRow, LegendSection, MapLegend as LegendCard } from '../../../components/MapLegend/MapLegend';
import { FILTER_ENTRIES, SITE_FEATURE_FILTER_IDS } from '../config/technoMapConfig';
import { ALL_VISIBLE } from '../utils/mapFilters';
import type { MapFilters } from '../utils/mapFilters';
import type { FilterId } from '../config/technoMapConfig';

/**
 * What the map draws, in filter order: the nine drillhole types, the rig, the
 * deviation line, the hexagons, then the site features (Pilot Factory, Mud Pit).
 */
const isSiteFeature = (id: FilterId) => SITE_FEATURE_FILTER_IDS.includes(id);

export interface MapLegendProps {
  /** Hidden categories stay listed, faded; hidden site features (Pilot Factory, Mud Pit) are left out. */
  filters?: MapFilters;
  /** Whether an uploaded Excel file has drawn hexagons; until then the Hexagons row is left out. */
  hasHexagons?: boolean;
}

// The shared legend card (components/MapLegend): one untitled list, one
// category per row. Symbols use the same component as the Layers panel, and
// the same shapes and colours as the markers, so the legend cannot drift from
// the map.
function MapLegend({ filters = ALL_VISIBLE, hasHexagons = false }: MapLegendProps) {
  const entries = FILTER_ENTRIES.filter(({ id }) => {
    if (id === 'hexagon') return hasHexagons;
    if (isSiteFeature(id)) return filters[id];
    return true;
  });

  return (
    <LegendCard>
      <LegendSection>
        {entries.map(({ id, label }) => (
          <LegendRow key={id} hidden={!filters[id]} symbol={<LayerSymbol id={id} />} label={label} />
        ))}
      </LegendSection>
    </LegendCard>
  );
}

export default memo(MapLegend);
