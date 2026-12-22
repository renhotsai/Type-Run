import { parseMap } from "../map";

// Hand-made obstacle course (40 rows). Top row is the finish line, bottom row is
// the start. See parseMap for the cell notation: "#" blocked, "Ao" trap hole,
// "A2" high barrier. Each obstacle is introduced on its own before they mix.
// The first hole is on screen from the start.
// Every row can be crossed in at least three columns, so there is always a choice of route.
export const OBSTACLE_MAP_ROWS = [
  // Mixed
  "D  L  U  J  O ",
  "V2 I  N2 #  B ",
  "Z  C  E  A  L ",
  "H  Wo K  G  Qo",
  "R  O  B  J  D ",
  "#  Q2 S  E2 # ",
  "Z  C  V  P  M ",
  "O2 F  To Y  # ",
  "A  G  X  S  Z ",
  "Uo J  N2 #  P ",
  "F  L  T  K  A ",
  "H  #  Eo C2 I ",
  "V  M  W  Q  P ",
  "Q2 L2 #  F2 R2",
  "R  Y  D  K  U ",
  "M  Io N2 T  # ",
  // High barriers
  "H  F  X  C  H ",
  "P  A2 W  #  M ",
  "B  M  Y  N  P ",
  "D2 K  #  X  C2",
  "O  W  R  V  D ",
  "C  Y  P2 N2 M ",
  "L  F  Z  T  B ",
  "D  #  X2 R  G ",
  "S  M  V  O  D ",
  "W2 #  N2 #  W2",
  // Trap holes
  "I  G  U  I  C ",
  "S  #  Xo P  K ",
  "C  M  O  V  N ",
  "Eo Z  U  Do Z ",
  "W  J  B  K  Q ",
  "G  Ho R  #  M ",
  "D  X  I  O  U ",
  "C  Z  So B  K ",
  // Blocked only
  "B  Y  G  J  Z ",
  "D  #  #  X  R ",
  "E  T  U  D  L ",
  "B  Z  #  J  C ",
  "C  V  G  P  X ",
  "K  E  O  W  B ",
];

export function createObstacleMap() {
  return parseMap(OBSTACLE_MAP_ROWS, { x: 2, y: 0 });
}
