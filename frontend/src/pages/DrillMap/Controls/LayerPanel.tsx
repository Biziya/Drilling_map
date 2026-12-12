import SharedLayerPanel from '../../../shared/map/components/LayerPanel';
import type { LayerGroup } from '../../../shared/map/components/LayerPanel';
import MarkerSymbol from '../Legends/MarkerSymbol';
import { MAP_CONFIG, OVERLAY_LAYER_IDS, SITE_FEATURE_LAYERS } from '../config/drillMapConfig';
import { siteFeatureIconSrc } from '../../../services/siteFeatures/siteFeatures';
import type { LayerId } from '../config/drillMapConfig';
import type { MapFilters } from '../hooks/useMapFilters';
import { markerShapeFor } from '../utils/markerKind';

// GT and Redox are a key only (the legend card), never hidden, so not here.
const GROUPS: readonly LayerGroup<LayerId>[] = [
  { title: 'Drillhole Types', entries: MAP_CONFIG.layers.filter(({ id }) => !OVERLAY_LAYER_IDS.includes(id)) },
  { title: 'Overlays', entries: MAP_CONFIG.layers.filter(({ id }) => OVERLAY_LAYER_IDS.includes(id)) },
];

/** The symbol drawn beside a layer: its marker, the rig or site icon, or a red line. */
function renderSymbol(id: LayerId) {
  const site = SITE_FEATURE_LAYERS.find((layer) => layer.id === id);
  if (id === 'rig') return <img className="legend-rig-icon legend-image" src={MAP_CONFIG.rigIconSrc} alt="" draggable="false" />;
  if (id === 'deviation-line') return <i className="layer-swatch-line" />;
  if (site) return <img className="legend-image" src={siteFeatureIconSrc(site.siteFeatureType)} alt="" draggable="false" />;

  return <MarkerSymbol shape={markerShapeFor(id as 'producer' | 'drillhole')} color={MAP_CONFIG.legendSymbolColor} small />;
}

export interface LayerPanelProps {
  filters: MapFilters;
  onChange: (id: LayerId, visible: boolean) => void;
  onSetAll: (visible: boolean) => void;
}

/** The Exploration Map's Layers panel: drillhole types and overlays. */
function LayerPanel(props: LayerPanelProps) {
  return <SharedLayerPanel groups={GROUPS} renderSymbol={renderSymbol} {...props} />;
}

export default LayerPanel;
