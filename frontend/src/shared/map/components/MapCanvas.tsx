import type { CSSProperties, ReactEventHandler, ReactNode } from 'react';

export interface MapCanvasProps {
  /** Transform and size, from buildCanvasTransformStyle. */
  style: CSSProperties;
  /** The image the map is laid out on (see the page's baseMapLayout imageSrc). */
  src: string;
  /** The image's accessible name. */
  alt: string;
  onImageLoad: ReactEventHandler<HTMLImageElement>;
  onImageError: ReactEventHandler<HTMLImageElement>;
  /**
   * False while another base map is shown. The image stays loaded and laid
   * out, only invisible: its size is what every feature is placed against,
   * so switching back is instant and nothing moves.
   */
  showImage?: boolean;
  /** Anything drawn in map space, so it pans and zooms with the image. */
  children?: ReactNode;
}

/** The pannable, zoomable layer: the base map image, with any map-space features on top. */
function MapCanvas({ style, src, alt, onImageLoad, onImageError, showImage = true, children }: MapCanvasProps) {
  return (
    <div className="map-canvas" style={style}>
      <img
        className={`base-map${showImage ? '' : ' is-hidden'}`}
        src={src}
        alt={alt}
        decoding="async"
        draggable="false"
        onLoad={onImageLoad}
        onError={onImageError}
      />
      {children}
    </div>
  );
}

export default MapCanvas;
