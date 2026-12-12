import { memo, useState } from 'react';
import type { ReactNode } from 'react';
import '../../../components/MapLegend/mapLegend.css';

/** One titled group of checkboxes in the panel. */
export interface LayerGroup<Id extends string> {
  title: string;
  entries: readonly { id: Id; label: string }[];
}

export interface LayerPanelProps<Id extends string> {
  /** The groups and rows to show, in order. Rows left out are not counted. */
  groups: readonly LayerGroup<Id>[];
  filters: Readonly<Record<Id, boolean>>;
  onChange: (id: Id, visible: boolean) => void;
  onSetAll: (visible: boolean) => void;
  /** The swatch drawn beside a row. */
  renderSymbol: (id: Id) => ReactNode;
  /** A row's label colour, or undefined for the panel's own text colour. */
  labelColor?: (id: Id) => string | undefined;
}

/**
 * Floating "Layers" panel in the map's top-right corner: a checkbox per
 * layer in titled groups, a shown/total count, Show All / Hide All, and a
 * collapse toggle. Opens expanded on every visit; only the choices themselves
 * are remembered (by the page's filters hook).
 */
function LayerPanel<Id extends string>({ groups, filters, onChange, onSetAll, renderSymbol, labelColor }: LayerPanelProps<Id>) {
  const [isExpanded, setIsExpanded] = useState(true);
  const ids = groups.flatMap(({ entries }) => entries.map(({ id }) => id));
  const enabled = ids.filter((id) => filters[id]).length;

  return (
    <aside className={`map-layers${isExpanded ? '' : ' is-collapsed'}`} aria-label="Layers">
      <button
        className="map-layers__header"
        type="button"
        onClick={() => setIsExpanded((current) => !current)}
        aria-expanded={isExpanded}
        title={isExpanded ? 'Collapse Layers' : 'Expand Layers'}
      >
        <span className="map-layers__title">Layers</span>
        <span className="map-layers__count" aria-label={`${enabled} of ${ids.length} layers shown`}>
          {enabled}/{ids.length}
        </span>
        <svg className="map-layers__chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="m6 9 6 6 6-6" />
        </svg>
      </button>

      {isExpanded && (
        <div className="map-layers__body">
          {groups.map(({ title, entries }) => (
            <fieldset key={title} className="map-layers__group">
              <legend>{title}</legend>
              {entries.map(({ id, label }) => (
                <div key={id}>
                  <label className="map-layers__item">
                    <input type="checkbox" checked={filters[id]} onChange={(event) => onChange(id, event.target.checked)} />
                    <span className="legend-symbol" aria-hidden="true">{renderSymbol(id)}</span>
                    <span className="map-layers__label" style={labelColor ? { color: labelColor(id) } : undefined}>{label}</span>
                  </label>
                </div>
              ))}
            </fieldset>
          ))}
          <div className="map-layers__footer">
            <button type="button" onClick={() => onSetAll(true)}>Show All</button>
            <button type="button" onClick={() => onSetAll(false)}>Hide All</button>
          </div>
        </div>
      )}
    </aside>
  );
}

// memo drops the generic; callers pass stable props so the panel skips pan frames.
export default memo(LayerPanel) as typeof LayerPanel;
