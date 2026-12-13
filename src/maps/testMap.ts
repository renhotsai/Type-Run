import { parseMap } from "../map";

// Hand-made test map for the Phase 1 prototype (38 rows).
// Top row is the finish line; bottom row is the start row.
// "." = gap, "#" = blocked. The seeded generator replaces this in Phase 2.
export const TEST_MAP_ROWS = [
  "VMJPW",
  "DKYNS",
  "IGRIO",
  "MCLQ#",
  "FRN##",
  "QZTH#",
  "JKCPU",
  "ZUYRA",
  "F.N.V",
  "XLDZL",
  "#QJR#",
  "ZYSPA",
  "NB.YE",
  "XR.PU",
  "UZFOB",
  "T#H#I",
  "K#W#K",
  "UGLUF",
  ".ASO.",
  "..N..",
  ".XZE.",
  "KOYBC",
  "Q#TSF",
  "EL##C",
  "RKP#X",
  "PNQWT",
  "K.KSE",
  "T.VH#",
  "#EDG.",
  "HQWI.",
  "ILJBP",
  "QR#RF",
  "HD#OM",
  ".NKT.",
  "XQCRD",
  "JEDWV",
  "HPUTA",
  "JKXIN",
];

export function createTestMap() {
  return parseMap(TEST_MAP_ROWS, { x: 2, y: 0 });
}
