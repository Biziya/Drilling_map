// The shared canvas layer reads nothing from either page: sizes, sprites and
// colours all come from the MarkerStyle it is given.
import { describe, expect, it } from "vitest";
import { createHitIndex, createSpriteSet, drawMarkerLayer, findMarkerAt } from "../../src/shared/map/markerLayer.js";

const FIT = { x: 0, y: 0, width: 1000, height: 1000 };
const VIEWPORT = { width: 1000, height: 1000 };

const style = {
  halfSize: (sprite) => (sprite === "big" ? 20 : 4),
  maxHalfSize: 20,
  createSprite: (sprite) => {
    const image = document.createElement("canvas");
    image.dataset.sprite = sprite;

    return { image, size: 10 };
  },
  rigIconSrc: "rig.svg",
  deviationColor: "#123456",
  ringColor: "#654321",
};

const feature = (key, sprite, x, y, extra = {}) => ({ key, sprite, isInProgress: false, x, y, end: null, ...extra });

describe("shared marker layer", () => {
  it("hit-tests with the style's half sizes", () => {
    const small = feature("s", "small", 0.2, 0.2);
    const big = feature("b", "big", 0.6, 0.6);
    const index = createHitIndex([small, big], style);

    expect(findMarkerAt(index, { x: 200 + 5, y: 200 }, FIT)).toBe(small);
    expect(findMarkerAt(index, { x: 200 + 7, y: 200 }, FIT)).toBeNull();
    expect(findMarkerAt(index, { x: 600 + 21, y: 600 }, FIT)).toBe(big);
  });

  it("stamps the style's sprites and strokes lines in its deviation colour", () => {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    const features = [
      feature("a", "small", 0.1, 0.1, { end: { x: 0.2, y: 0.2 } }),
      feature("r", "big", 0.5, 0.5, { isInProgress: true }),
    ];
    const drawn = drawMarkerLayer(context, {
      features, transform: FIT, viewport: VIEWPORT, deviationVisible: true, sprites: createSpriteSet(1, null, style),
    });

    expect(drawn).toEqual({ markers: 2, lines: 1, rings: 0 });
    expect(context.strokeStyle).toBe("#123456");
    const stamped = canvas.__calls.filter(([name]) => name === "drawImage").map(([, image]) => image.dataset.sprite);
    expect(stamped).toEqual(["small", "big"]);
  });
});
