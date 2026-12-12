import SharedLayerPanel from '../../../shared/map/components/LayerPanel';
import type { LayerGroup } from '../../../shared/map/components/LayerPanel';
import LayerSymbol from '../Legends/LayerSymbol';
import { DRILLHOLE_TYPE_CONFIG, MAP_CONFIG, SITE_FEATURE_FILTER_IDS } from '../config/technoMapConfig';
import type { FilterId } from '../config/technoMapConfig';
import type { MapFilters } from '../utils/mapFilters';

const TYPES: LayerGroup<FilterId> = { title: 'Drillhole Types', entries: MAP_CONFIG.drillholeTypes };
// The Hexagons row only shows once an uploaded Excel file has drawn hexagons;
// the file itself is managed from the toolbar Upload window, not here.
const WITH_HEXAGONS: readonly LayerGroup<FilterId>[] = [TYPES, { title: 'Overlays', entries: MAP_CONFIG.mapFeatures }];
const WITHOUT_HEXAGONS: readonly LayerGroup<FilterId>[] = [
  TYPES,
  { title: 'Overlays', entries: MAP_CONFIG.mapFeatures.filter(({ id }) => id !== 'hexagon') },
];

const renderSymbol = (id: FilterId) => <LayerSymbol id={id} />;

/**
 * A filter's label colour: a drillhole type's marker colour, the deviation
 * line or hexagon colour for those layers (all from technoMap.yaml), and
 * the panel's own text colour for Drilling in progress, whose symbol is the rig.
 */
function labelColor(id: FilterId): string | undefined {
  if (id === 'deviation-line') return MAP_CONFIG.deviationLine.color;
  if (id === 'hexagon') return MAP_CONFIG.hexagon.color;
  if (id === 'drilling-in-progress' || SITE_FEATURE_FILTER_IDS.includes(id)) return undefined;

  return DRILLHOLE_TYPE_CONFIG[id as keyof typeof DRILLHOLE_TYPE_CONFIG].color;
}

export interface LayerPanelProps {
  filters: MapFilters;
  onChange: (id: FilterId, visible: boolean) => void;
  onSetAll: (visible: boolean) => void;
  /** Whether an uploaded Excel file has drawn hexagons; until then the Hexagons row is left out. */
  hasHexagons?: boolean;
}

/** The Techno Map's Layers panel: every filter, with type-coloured labels. */
function LayerPanel({ hasHexagons = false, ...props }: LayerPanelProps) {
  return (
    <SharedLayerPanel
      groups={hasHexagons ? WITH_HEXAGONS : WITHOUT_HEXAGONS}
      renderSymbol={renderSymbol}
      labelColor={labelColor}
      {...props}
    />
  );
}

export default LayerPanel;
