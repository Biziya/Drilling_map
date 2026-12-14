import { useAuth } from '../../../auth/access';
import { useEffect } from 'react';
import SharedMapControls from '../../../shared/map/components/MapControls';
import type { MapControlsProps as SharedProps } from '../../../shared/map/components/MapControls';
import HexagonUploadPanel from './HexagonUploadPanel';
import { usePopover } from '../../../components/SelectionTable/usePopover';
import type { HexagonSource } from '../utils/hexagons';
import { MAP_SETTINGS } from '../config/technoMapConfig';
import { UploadIcon } from './icons';

export interface MapControlsProps extends Omit<SharedProps, 'minZoom' | 'resetTitle' | 'extraControl' | 'extraPanel'> {
  /** A wellfield Excel file picked or dropped in the Upload window. */
  onUpload: (file: File) => void;
  isUploading: boolean;
  /** The uploaded hexagon file, shown in the Upload window, or null. */
  hexagons: HexagonSource | null;
  onClearHexagons: () => void;
}

/** The shared map toolbar, with the Techno Map's hexagon Upload button and window. */
function MapControls({ onUpload, isUploading, hexagons, onClearHexagons, ...toolbar }: MapControlsProps) {
  const allowed = useAuth().hasPermission('data.upload');
  const upload = usePopover<HTMLButtonElement>();
  const { setIsOpen: setUploadOpen } = upload;
  useEffect(() => {
    if (toolbar.isSelecting) setUploadOpen(false);
  }, [toolbar.isSelecting, setUploadOpen]);

  return (
    <SharedMapControls
      {...toolbar}
      minZoom={MAP_SETTINGS.minZoom}
      resetTitle="Fit all drillholes"
      extraPanel={allowed && upload.isOpen && (
        <HexagonUploadPanel hexagons={hexagons} isUploading={isUploading} onUpload={onUpload} onClear={onClearHexagons} panelRef={upload.panelRef} />
      )}
      extraControl={allowed && (
        <button
          ref={(element) => {
            upload.wrapperRef.current = element;
            upload.buttonRef.current = element;
          }}
          className={`map-controls__icon${upload.isOpen ? ' is-active' : ''}`}
          type="button"
          disabled={toolbar.isSelecting}
          onClick={() => upload.setIsOpen((open) => !open)}
          aria-haspopup="dialog"
          aria-expanded={upload.isOpen}
          aria-busy={isUploading}
          aria-label="Upload hexagons from Excel"
          title="Upload hexagons from Excel (.xlsx)"
        >
          <UploadIcon />
        </button>
      )}
    />
  );
}

export default MapControls;
