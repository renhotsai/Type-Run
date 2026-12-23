import { BoxGeometry, BufferAttribute, Color, ConeGeometry, CylinderGeometry, Euler, Matrix4, Quaternion, Vector3, type BufferGeometry } from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

type Triple = readonly [number, number, number];

export interface Part {
  geometry: BufferGeometry;
  color: string;
  at: Triple;
  turn?: Triple;
}

export const box = (w: number, h: number, d: number, color: string, ...at: Triple): Part => ({
  geometry: new BoxGeometry(w, h, d),
  color,
  at,
});

export const softBox = (w: number, h: number, d: number, color: string, ...at: Triple): Part => ({
  geometry: new RoundedBoxGeometry(w, h, d, 2, Math.min(0.04, w / 3, h / 3, d / 3)),
  color,
  at,
});

export const post = (radius: number, length: number, color: string, ...at: Triple): Part => ({
  geometry: new CylinderGeometry(radius, radius, length, 14),
  color,
  at,
});

/** A post lying across the lane. */
export const bar = (radius: number, length: number, color: string, ...at: Triple): Part => ({
  ...post(radius, length, color, ...at),
  turn: [0, 0, Math.PI / 2],
});

export const cone = (radius: number, height: number, color: string, ...at: Triple): Part => ({
  geometry: new ConeGeometry(radius, height, 14),
  color,
  at,
});

/** One geometry with the colors in its corners, so a whole thing is a single draw call. */
export function build(parts: readonly Part[]): BufferGeometry {
  const pieces = parts.map(({ geometry, color, at, turn = [0, 0, 0] }) => {
    const piece = geometry.index ? geometry.toNonIndexed() : geometry;
    piece.applyMatrix4(new Matrix4().compose(new Vector3(...at), new Quaternion().setFromEuler(new Euler(...turn)), new Vector3(1, 1, 1)));
    piece.deleteAttribute("uv");
    const { r, g, b } = new Color(color);
    const count = piece.getAttribute("position").count;
    piece.setAttribute("color", new BufferAttribute(new Float32Array(Array.from({ length: count }, () => [r, g, b]).flat()), 3));
    return piece;
  });
  return mergeGeometries(pieces);
}

export const COLORS = {
  roofs: ["#8a93b8", "#a98ba6", "#7fa0b4", "#b39a8c"],
  walls: ["#c98f7a", "#8896bd", "#d9b48f", "#7e9db0", "#b58aa0", "#e0c3a5"],
  trim: "#f4efe9",
  rail: "#e8573a",
  railPost: "#c8452f",
  pipe: "#3fa88f",
  pipePost: "#2f7f6c",
  brick: "#c96f4f",
  brickCap: "#e39a78",
  metal: "#e9e4dc",
  metalDark: "#59637c",
  target: "#ffc93a",
  ink: "#2b1d00",
  armed: "#4fd1c5",
  pit: "#141a33",
} as const;
