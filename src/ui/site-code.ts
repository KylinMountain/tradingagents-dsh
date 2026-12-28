/**
 * The QR code of https://ta.xiruistar.cn, a dark module a #: version 2, error
 * correction M, mask 1, without its quiet zone. The address does not change, so
 * the code was made once, with segno 1.6.6 for Python:
 * segno.make('https://ta.xiruistar.cn', error='m', micro=False, boost_error=False).
 * A test pins it; a changed module may still scan, and lead elsewhere.
 */
export const siteCode=[
  '#######.###.##....#######',
  '#.....#..##...#.#.#.....#',
  '#.###.#.##.####.#.#.###.#',
  '#.###.#...#.###.#.#.###.#',
  '#.###.#....####...#.###.#',
  '#.....#.#.###...#.#.....#',
  '#######.#.#.#.#.#.#######',
  '..........#.#.#..........',
  '#.#...##........#..#..#.#',
  '##..##.###..#.###.##.#.##',
  '..#.#.#...###.##.######.#',
  '###....####.#...##.#.#...',
  '##.#..#..##...##.##.....#',
  '.##.#..#.#...#.##.##...##',
  '##.#..#..###...##....##.#',
  '..##.#..#......#..####...',
  '###...####.##..######..#.',
  '........##..#..##...#...#',
  '#######.###.#.#.#.#.#...#',
  '#.....#....##.###...#..##',
  '#.###.#...#.#..######...#',
  '#.###.#......#.#.#..#.##.',
  '#.###.#.##.##..#...###.##',
  '#.....#..##.....#.###....',
  '#######.#.#####.###..#..#',
] as const
/** The light border a reader needs around the code, in modules. */
export const quietZone=4
