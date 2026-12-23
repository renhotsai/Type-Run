import { BoxGeometry, MeshStandardMaterial, type BufferGeometry } from "three";
import { holedRoof, shaft } from "./hole";
import { COLORS, bar, box, build, post, softBox } from "./shapes";
import type { ObstacleType } from "./types";

/** Depth of a tile, a bit more than its width so the runner never covers the letter ahead. */
export const ROW = 1.32;

const ROOF_DEPTH = 7;
export const roofGeometry = new BoxGeometry(1, ROOF_DEPTH, ROW).translate(0, -ROOF_DEPTH / 2, 0);
export const roofMaterials = COLORS.roofs.map((color) => new MeshStandardMaterial({ color, roughness: 0.9 }));
export const holedRoofGeometry = holedRoof(1.01, ROOF_DEPTH, ROW);
export const shaftGeometry = shaft();

export const PLATFORM_HEIGHT = 0.55;
export const edges = build([-1, 1].map((side) => softBox(0.14, 0.24, ROW, COLORS.trim, side * 2.57, 0.08, 0)));

export const PROPS: Partial<Record<ObstacleType, BufferGeometry>> = {
  // At the far side of its tile, so the letter in front stays free.
  high_barrier: build([
    ...[-0.38, 0.38].map((x) => post(0.035, 0.44, COLORS.railPost, x, 0.22, -0.52)),
    ...[0.24, 0.44].map((y) => bar(0.04, 0.88, COLORS.rail, 0, y, -0.52)),
  ]),
  low_barrier: build([
    ...[-0.44, 0.44].map((x) => post(0.05, 0.82, COLORS.pipePost, x, 0.41, 0)),
    bar(0.13, 1, COLORS.pipe, 0, 0.86, 0),
  ]),
  // A platform as deep as its row, to run across.
  wall: build([
    box(1, PLATFORM_HEIGHT - 0.09, 0.92, COLORS.brick, 0, (PLATFORM_HEIGHT - 0.09) / 2, 0),
    box(1, 0.09, 1, COLORS.brickCap, 0, PLATFORM_HEIGHT - 0.045, 0),
  ]),
};
export const coolerGeometry = build([
  softBox(0.86, 0.6, 0.84, COLORS.metal, 0, 0.3, 0),
  post(0.3, 0.05, COLORS.metalDark, 0, 0.62, 0),
  ...[0.16, 0.29, 0.42].map((y) => box(0.6, 0.045, 0.02, "#8d95a8", 0, y, 0.43)),
]);

