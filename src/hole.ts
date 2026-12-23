import { BufferAttribute, BufferGeometry, Color, DoubleSide, ExtrudeGeometry, MeshBasicMaterial, Path, Shape, ShapeGeometry, Vector2 } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { COLORS } from "./shapes";

/** Where the roof broke through, seen from above on a tile of 1 by 1.32. */
const EDGE: ReadonlyArray<readonly [x: number, z: number]> = [
  [-0.41, -0.36], [-0.28, -0.53], [-0.1, -0.47], [0.09, -0.55], [0.3, -0.49], [0.42, -0.31], [0.37, -0.08],
  [0.43, 0.17], [0.36, 0.42], [0.17, 0.48], [0.02, 0.55], [-0.2, 0.49], [-0.38, 0.44], [-0.43, 0.2], [-0.36, -0.02],
];
const DEPTH = 2.6;
/** The broken slab first, then the dark room below. */
const SHAFT: ReadonlyArray<readonly [top: number, bottom: number, topColor: string, bottomColor: string]> = [
  [0, 0.13, "#efe3d2", "#cdbca8"],
  [0.13, 1.1, "#5a4a5c", COLORS.pit],
  [1.1, DEPTH, COLORS.pit, COLORS.pit],
];

/** A piece of roof with a real opening in it. */
export function holedRoof(width: number, height: number, depth: number): BufferGeometry {
  const roof = new Shape([
    [-width / 2, -depth / 2], [width / 2, -depth / 2], [width / 2, depth / 2], [-width / 2, depth / 2],
  ].map(([x, y]) => new Vector2(x, y)));
  roof.holes.push(new Path(outline()));
  return new ExtrudeGeometry(roof, { depth: height, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -height, 0);
}

/** What shows inside the opening: the edge of the slab and walls that get lost in the dark. */
export function shaft(): BufferGeometry {
  const at: number[] = [];
  const colors: number[] = [];
  EDGE.forEach(([x0, z0], i) => {
    const [x1, z1] = EDGE[(i + 1) % EDGE.length];
    for (const [top, bottom, topColor, bottomColor] of SHAFT) {
      // Just inside the roof's own cut, which it covers.
      const inset = 0.985;
      const corner = (x: number, z: number, down: number) => [x * inset, -down, z * inset];
      const [a, b, c, d] = [corner(x0, z0, top), corner(x1, z1, top), corner(x1, z1, bottom), corner(x0, z0, bottom)];
      at.push(...a, ...b, ...c, ...a, ...c, ...d);
      // The wall facing the camera catches the most light.
      const light = 0.72 + 0.28 * Math.max(0, -(z0 + z1));
      const [t, u] = [topColor, bottomColor].map((color) => new Color(color).multiplyScalar(light).toArray());
      colors.push(...t, ...t, ...u, ...t, ...u, ...u);
    }
  });
  const walls = new BufferGeometry();
  walls.setAttribute("position", new BufferAttribute(new Float32Array(at), 3));
  walls.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));

  const bottom = new ShapeGeometry(new Shape(outline())).rotateX(-Math.PI / 2).translate(0, -DEPTH, 0).toNonIndexed();
  bottom.deleteAttribute("uv");
  bottom.deleteAttribute("normal");
  const dark = new Color(COLORS.pit).toArray();
  const count = bottom.getAttribute("position").count;
  bottom.setAttribute("color", new BufferAttribute(new Float32Array(Array.from({ length: count }, () => dark).flat()), 3));
  return mergeGeometries([walls, bottom]);
}

export const shaftMaterial = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });

const outline = () => EDGE.map(([x, z]) => new Vector2(x, -z));
