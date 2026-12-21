import { parseMap } from "../map";

// Hand-made obstacle course (40 rows). Top row is the finish line, bottom row is
// the start. See parseMap for the cell notation: "#" blocked, "Ao" trap hole,
// "A2" high barrier. Difficulty ramps up from the bottom, ten rows at a time.
export const OBSTACLE_MAP_ROWS = [
  // Mixed
  "G  W  C  T  W ",
  "#  Q2 #  N  # ",
  "N  B  Fo V  Y ",
  "Ao W2 #  J2 Oo",
  "C  G  H  L  K ",
  "Z  Po I  #  E ",
  "L2 #  #  Qo M ",
  "T  K  F  S  Y ",
  "#  Go V2 Ro # ",
  "J  U  W  X  C ",
  // High barriers
  "C2 K2 #  N2 H2",
  "R  P  G  E  U ",
  "#  O2 A  #  # ",
  "M  Y  W  N  Q ",
  "E2 #  #  #  B2",
  "P  C  D  K  V ",
  "X  #  T2 #  X ",
  "U  W  O  N  P ",
  "#  #  D2 #  # ",
  "K  F  Z  U  B ",
  // Trap holes
  "V  Ro #  H  # ",
  "M  T  N  C  Eo",
  "C  Z  Po X  U ",
  "#  F  #  Jo # ",
  "Q  T  H  N  K ",
  "Z  #  X  Po Mo",
  "D  Y  B  I  U ",
  "Go #  #  #  W ",
  "W  J  C  K  R ",
  "F  X  Eo Z  N ",
  // Blocked only
  "B  V  G  M  S ",
  "#  #  J  #  # ",
  "C  X  Z  P  B ",
  "Y  #  #  #  # ",
  "Q  B  G  M  # ",
  "P  E  K  F  X ",
  "#  #  #  #  S ",
  "X  B  L  C  E ",
  "C  V  #  F  N ",
  "K  E  O  W  B ",
];

export function createObstacleMap() {
  return parseMap(OBSTACLE_MAP_ROWS, { x: 2, y: 0 });
}
