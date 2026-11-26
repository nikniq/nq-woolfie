<?php

namespace Database\Seeders;

use App\Models\Level;
use App\Services\LevelValidator;
use Illuminate\Database\Seeder;
use RuntimeException;

class LevelSeeder extends Seeder
{
    /**
     * Map legend:  # wall   . floor   D locked door   K key   E exit
     *              $ treasure   H hiding spot   P player start
     *              a-z portal: a doorway into another map. The same letter in
     *              two different levels links them in both directions.
     *              S spike plate (timed)   T tripwire (sprinting triggers alarm)
     *              X trapdoor (drops you to the room below)   G gas vent (reverses controls)
     *              C crumbling floor (becomes a pit once you step off)
     *              W war plans (required to win)   U pistol   A ammo box
     *              R prisoner cell (free them for a bonus)
     *              B supply chest (slow to open)   Z cracked wall (grenades open it)
     *
     * Objectives are derived from the tiles: every room has "find all gold"
     * and "no alarm"; W adds a required "steal the war plans", R adds
     * "free the prisoner".
     *
     * Guards take an optional 'type': guard (default), officer (faster, sees
     * further, shoots sooner) or dog (fast, hears sprinting from afar, bites
     * on contact, cannot shoot).
     *
     * 'traps' lists moving hazards: ['type' => 'blade', 'from' => [x,y], 'to' => [x,y], 'spd' => px/frame]
     * and searchlights: ['type' => 'light', 'at' => [x,y], 'from' => degrees, 'to' => degrees, 'spd' => degrees/second]
     * (0 degrees points right, 90 down). A light sweeps between its two angles.
     *
     * 'castle' => [column, row] places the map on the castle overview; the
     * maps together form one castle, exits lead to the next room in order.
     *
     * Every map is checked at seed time by App\Services\LevelValidator (the
     * same rules the in-browser editor applies). Rooms edited in the editor
     * are flagged custom and left untouched here.
     */
    private const CHARS = [
        '#' => Level::TILE_WALL,
        '.' => Level::TILE_FLOOR,
        'D' => Level::TILE_DOOR,
        'K' => Level::TILE_KEY,
        'E' => Level::TILE_EXIT,
        '$' => Level::TILE_TREASURE,
        'H' => Level::TILE_HIDE,
        'P' => Level::TILE_FLOOR,
        'S' => Level::TILE_SPIKES,
        'T' => Level::TILE_TRIPWIRE,
        'X' => Level::TILE_TRAPDOOR,
        'G' => Level::TILE_GAS,
        'C' => Level::TILE_CRUMBLE,
        'W' => Level::TILE_PLANS,
        'U' => Level::TILE_GUN,
        'A' => Level::TILE_AMMO,
        'R' => Level::TILE_PRISONER,
        'B' => Level::TILE_CHEST,
        'Z' => Level::TILE_CRACKED,
        'F' => Level::TILE_FUSE,
    ];

    public function run(): void
    {
        $levels = [
            [
                'number' => 1,
                'name' => 'The Cellar',
                'castle' => [0, 2],
                'ascii' => [
                    '####################',
                    '#P.......#.....$...#',
                    '#.######.#.###.###.#',
                    '#.#....#...#...#..K#',
                    '#.#.##.###.#.#.#.###',
                    '#...H#...#...#...#.#',
                    '####.###.###.###.#.#',
                    '#$.#...#...#.H.#.D.#',
                    '#....#...#...#..#.E#',
                    '####################',
                ],
                'guards' => [
                    ['patrol' => [[14, 5], [16, 5]], 'spd' => 1.0],
                ],
            ],
            [
                'number' => 2,
                'name' => 'The Barracks',
                'castle' => [1, 2],
                'ascii' => [
                    '####################',
                    '#P...H.......#.$...#',
                    '#.##.##.####.#.###.#',
                    '#.#..$#.#..#U..#...#',
                    '#.#.###.#.##.###.#.#',
                    '#.#.....#....H....$#',
                    '#.#####.#######.##D#',
                    '#.....$.......#.#..#',
                    '#.###########.#K#.E#',
                    '####################',
                ],
                'guards' => [
                    ['patrol' => [[7, 1], [12, 1]], 'spd' => 1.2],
                    ['patrol' => [[15, 5], [15, 7]], 'spd' => 1.0],
                ],
            ],
            [
                'number' => 3,
                'name' => 'The Armoury',
                'castle' => [0, 1],
                'traps' => [
                    ['type' => 'light', 'at' => [5, 1], 'from' => 0, 'to' => 90, 'spd' => 35],
                ],
                'ascii' => [
                    '####################',
                    '#P..#....$...#....K#',
                    '#.#.#.######.#.#.#.#',
                    '#.#...#H...#.#R#$#.#',
                    '#.###.#.##.#...#.#.#',
                    '#...#.#..#.#####.#.#',
                    '###.#.##C#.#...#A#.#',
                    '#$.B#....#.#.###Z###',
                    '#b#######H...DE$...#',
                    '####################',
                ],
                'guards' => [
                    ['patrol' => [[5, 1], [12, 1]], 'spd' => 1.4],
                    ['patrol' => [[10, 3], [10, 8]], 'spd' => 1.2],
                    ['patrol' => [[18, 1], [18, 6]], 'spd' => 1.2],
                ],
            ],
            [
                'number' => 4,
                'name' => 'The Chapel',
                'castle' => [1, 1],
                'ascii' => [
                    '####################',
                    '#d..$#......H#...DE#',
                    '#.#..#.####.#..##.##',
                    '#.#.##.#$.#.##.#.###',
                    '#P#....#..#......$.#',
                    '#.##.###.##.#.######',
                    '#..#.......#.S.H...#',
                    '##A#.#####.###.###.#',
                    '#$.B.#..K$.X.#...#R#',
                    '####################',
                ],
                'guards' => [
                    ['patrol' => [[6, 1], [12, 1]], 'spd' => 1.5],
                    ['patrol' => [[4, 6], [10, 6]], 'spd' => 1.8, 'type' => 'dog'],
                    ['patrol' => [[13, 4], [16, 4], [14, 4], [14, 1], [14, 4]], 'spd' => 1.2],
                    ['patrol' => [[14, 8], [16, 8]], 'spd' => 1.0],
                ],
            ],
            [
                'number' => 5,
                'name' => 'The Keep',
                'castle' => [1, 0],
                'traps' => [
                    ['type' => 'light', 'at' => [11, 5], 'from' => 180, 'to' => 270, 'spd' => 35],
                    ['type' => 'blade', 'from' => [7, 5], 'to' => [11, 5], 'spd' => 2.6],
                    ['type' => 'blade', 'from' => [1, 8], 'to' => [7, 8], 'spd' => 1.8],
                ],
                'ascii' => [
                    '####################',
                    '#P.H.....#$....#..K#',
                    '#.###T##.#.###.#.#.#',
                    '#.#...#FB#...#...#$#',
                    '#..b#.#.###.#####.S#',
                    '#.###.#..G..#..$...#',
                    '#.$.H...#...#.#Z####',
                    '#.#####.#.###.#..$E#',
                    '#.......#.....D..H.#',
                    '####################',
                ],
                'guards' => [
                    ['patrol' => [[5, 1], [8, 1], [8, 3], [8, 1]], 'spd' => 1.6, 'type' => 'officer'],
                    ['patrol' => [[11, 3], [11, 5]], 'spd' => 1.4],
                    ['patrol' => [[16, 5], [18, 5], [18, 2], [18, 5]], 'spd' => 1.5],
                    ['patrol' => [[1, 8], [7, 8]], 'spd' => 1.2, 'type' => 'dog'],
                    ['patrol' => [[9, 8], [13, 8]], 'spd' => 1.3],
                ],
            ],
            [
                'number' => 6,
                'name' => 'The Dungeon',
                'castle' => [2, 2],
                'traps' => [
                    ['type' => 'blade', 'from' => [13, 5], 'to' => [15, 5], 'spd' => 2.4],
                ],
                'ascii' => [
                    '####################',
                    '#P..#..R#...#$....K#',
                    '#.#.#.###.#.#.####.#',
                    '#.#...S...#...#..#.#',
                    '#.#######.###.#.H#.#',
                    '#...c...#...T...##.#',
                    '#.#####.#.#####....#',
                    '#.#$..#...#B..####Z#',
                    '#...#...#...#.D...E#',
                    '####################',
                ],
                'guards' => [
                    ['patrol' => [[9, 1], [11, 1]], 'spd' => 1.3],
                    ['patrol' => [[5, 3], [9, 3]], 'spd' => 1.4],
                    ['patrol' => [[1, 5], [3, 5]], 'spd' => 1.2, 'type' => 'dog'],
                    ['patrol' => [[15, 6], [18, 6]], 'spd' => 1.4, 'type' => 'officer'],
                    ['patrol' => [[9, 8], [11, 8]], 'spd' => 1.2, 'type' => 'dog'],
                ],
            ],
            [
                'number' => 7,
                'name' => 'The Library',
                'castle' => [2, 1],
                'traps' => [
                    ['type' => 'light', 'at' => [6, 1], 'from' => 90, 'to' => 180, 'spd' => 40],
                ],
                'ascii' => [
                    '####################',
                    '#P.....#$..H..#...K#',
                    '#.####.#.####.#.##.#',
                    '#.#B.#...#..#...#..#',
                    '#.#.##.#.#.G#.###.##',
                    '#.#.F..#...##...C..#',
                    '#.####.####.#.#.##.#',
                    '#......#d...#.#..#Z#',
                    '#.####...##...##.DE#',
                    '####################',
                ],
                'guards' => [
                    ['patrol' => [[2, 1], [6, 1]], 'spd' => 1.5, 'type' => 'officer'],
                    ['patrol' => [[6, 3], [8, 3]], 'spd' => 1.3],
                    ['patrol' => [[1, 7], [6, 7]], 'spd' => 1.3, 'type' => 'dog'],
                    ['patrol' => [[13, 5], [15, 5]], 'spd' => 1.4],
                    ['patrol' => [[15, 1], [17, 1]], 'spd' => 1.2],
                ],
            ],
            [
                'number' => 8,
                'name' => 'The Crypt',
                'castle' => [3, 2],
                'traps' => [
                    ['type' => 'light', 'at' => [12, 1], 'from' => 0, 'to' => 90, 'spd' => 40],
                ],
                'ascii' => [
                    '####################',
                    '#P..#...$..#.....K.#',
                    '#.#.#.###.##.###.#.#',
                    '#.#...#.S....#F..#.#',
                    '#.#####.####.#.###.#',
                    '#...H...#c.#...#...#',
                    '#.#####.#.##.#.#.###',
                    '#.#$..B.#....#.T.###',
                    '#...###...##.#$#.DE#',
                    '####################',
                ],
                'guards' => [
                    ['patrol' => [[5, 1], [10, 1]], 'spd' => 1.4],
                    ['patrol' => [[1, 5], [7, 5]], 'spd' => 1.5, 'type' => 'dog'],
                    ['patrol' => [[9, 7], [12, 7]], 'spd' => 1.2],
                    ['patrol' => [[16, 5], [18, 5]], 'spd' => 1.3, 'type' => 'officer'],
                ],
            ],
            [
                'number' => 9,
                'name' => 'The Kitchens',
                'castle' => [3, 1],
                'traps' => [
                    ['type' => 'blade', 'from' => [9, 7], 'to' => [11, 7], 'spd' => 2.4],
                ],
                'ascii' => [
                    '####################',
                    '#P....#..$..#..H..K#',
                    '#.###.#.###.#.###.##',
                    '#...#...#G..T...#..#',
                    '###.#####.#####.#.##',
                    '#$..#..B..#.....S..#',
                    '#.###.###.#.###.####',
                    '#...H...#...#$#..D.#',
                    '#.#####...###...##E#',
                    '####################',
                ],
                'guards' => [
                    ['patrol' => [[7, 1], [11, 1]], 'spd' => 1.4],
                    ['patrol' => [[11, 5], [15, 5]], 'spd' => 1.4, 'type' => 'officer'],
                    ['patrol' => [[1, 7], [7, 7]], 'spd' => 1.5, 'type' => 'dog'],
                    ['patrol' => [[17, 3], [17, 5]], 'spd' => 1.2],
                ],
            ],
            [
                'number' => 10,
                'name' => 'The Gallery',
                'castle' => [3, 0],
                'traps' => [
                    ['type' => 'light', 'at' => [13, 8], 'from' => 180, 'to' => 270, 'spd' => 45],
                ],
                'ascii' => [
                    '####################',
                    '#P.#...$...#.R#...K#',
                    '#..#.#####.#..#.#.##',
                    '#.##.#...#.##...#..#',
                    '#....#.H.#....###.##',
                    '#.####.#.####.#...$#',
                    '#.#$...#......#.##Z#',
                    '#.####.######.#.#..#',
                    '#......C...B..#..DE#',
                    '####################',
                ],
                'guards' => [
                    ['patrol' => [[4, 1], [10, 1]], 'spd' => 1.5, 'type' => 'officer'],
                    ['patrol' => [[8, 6], [13, 6]], 'spd' => 1.3],
                    ['patrol' => [[1, 8], [6, 8]], 'spd' => 1.5, 'type' => 'dog'],
                    ['patrol' => [[15, 5], [15, 8]], 'spd' => 1.3],
                    ['patrol' => [[10, 2], [10, 4]], 'spd' => 1.2],
                ],
            ],
            [
                'number' => 11,
                'name' => 'The Guard Tower',
                'castle' => [0, 0],
                'traps' => [
                    ['type' => 'light', 'at' => [12, 1], 'from' => 90, 'to' => 180, 'spd' => 45],
                    ['type' => 'blade', 'from' => [16, 5], 'to' => [18, 5], 'spd' => 2.4],
                ],
                'ascii' => [
                    '####################',
                    '#P..#.....H..#$...K#',
                    '#.#.#.#####.##.###.#',
                    '#.#...#.F.#....#.A.#',
                    '#.#####.#.####.#.###',
                    '#..T....#....G.#...#',
                    '#.####.####.##.#####',
                    '#.#$.#..B.#..X...#.#',
                    '#....#.##...###.$DE#',
                    '####################',
                ],
                'guards' => [
                    ['patrol' => [[5, 1], [9, 1]], 'spd' => 1.5, 'type' => 'officer'],
                    ['patrol' => [[11, 3], [14, 3]], 'spd' => 1.3],
                    ['patrol' => [[1, 5], [7, 5]], 'spd' => 1.4, 'type' => 'dog'],
                    ['patrol' => [[9, 5], [12, 5]], 'spd' => 1.3],
                    ['patrol' => [[14, 7], [16, 7]], 'spd' => 1.4, 'type' => 'officer'],
                ],
            ],
            [
                'number' => 12,
                'name' => 'The Stables',
                'castle' => [4, 2],
                'ascii' => [
                    '####################',
                    '#P..H#.....$#.....K#',
                    '#.##.#.###.##.###.##',
                    '#.#....#H#.....#...#',
                    '#.#.####.#####.#.#.#',
                    '#...#$.....T...#.#.#',
                    '###.#.######.###.#.#',
                    '#$..#....B.#...C.###',
                    '#.H...##.....#...DE#',
                    '####################',
                ],
                'guards' => [
                    ['patrol' => [[6, 5], [14, 5]], 'spd' => 1.5, 'type' => 'dog'],
                    ['patrol' => [[13, 1], [13, 3]], 'spd' => 1.4, 'type' => 'dog'],
                    ['patrol' => [[5, 7], [10, 7]], 'spd' => 1.3],
                    ['patrol' => [[16, 3], [16, 7]], 'spd' => 1.3],
                    ['patrol' => [[8, 8], [12, 8]], 'spd' => 1.6, 'type' => 'dog'],
                ],
            ],
            [
                'number' => 13,
                'name' => 'The Cistern',
                'castle' => [4, 1],
                'traps' => [
                    ['type' => 'blade', 'from' => [10, 8], 'to' => [14, 8], 'spd' => 2.4],
                ],
                'ascii' => [
                    '####################',
                    '#P.S...#$..G...#..K#',
                    '#.####.#.####..#.#.#',
                    '#..G.#...#..S..#.#.#',
                    '##.#.#####.###.#.#.#',
                    '#..#...C...........#',
                    '#.####.#####.#######',
                    '#.#$..S...H#.....D.#',
                    '#...##.B.#.....#Z#E#',
                    '####################',
                ],
                'guards' => [
                    ['patrol' => [[8, 5], [14, 5]], 'spd' => 1.4],
                    ['patrol' => [[12, 7], [16, 7]], 'spd' => 1.5, 'type' => 'officer'],
                    ['patrol' => [[1, 5], [1, 8]], 'spd' => 1.2],
                    ['patrol' => [[16, 1], [16, 5]], 'spd' => 1.3],
                ],
            ],
            [
                'number' => 14,
                'name' => 'The Treasury',
                'castle' => [4, 0],
                'traps' => [
                    ['type' => 'light', 'at' => [12, 1], 'from' => 90, 'to' => 180, 'spd' => 40],
                    ['type' => 'light', 'at' => [3, 5], 'from' => 0, 'to' => 90, 'spd' => 35],
                ],
                'ascii' => [
                    '####################',
                    '#P..#$.....$.#$..$K#',
                    '#.#.#.#####.#..##.##',
                    '#.#...#.$.#...#...$#',
                    '#.###.#Z#.#.#.#.####',
                    '#...#...F.....#....#',
                    '###.#####.#####.##.#',
                    '#$..#.....H.......D#',
                    '#.H...##.B.##$#.##E#',
                    '####################',
                ],
                'guards' => [
                    ['patrol' => [[6, 1], [10, 1]], 'spd' => 1.5, 'type' => 'officer'],
                    ['patrol' => [[5, 5], [13, 5]], 'spd' => 1.3],
                    ['patrol' => [[11, 7], [17, 7]], 'spd' => 1.5, 'type' => 'officer'],
                    ['patrol' => [[15, 3], [17, 3]], 'spd' => 1.2],
                    ['patrol' => [[5, 7], [9, 7]], 'spd' => 1.5, 'type' => 'dog'],
                ],
            ],
            [
                'number' => 15,
                'name' => 'The War Room',
                'castle' => [2, 0],
                'traps' => [
                    ['type' => 'light', 'at' => [12, 3], 'from' => 180, 'to' => 270, 'spd' => 40],
                    ['type' => 'blade', 'from' => [9, 8], 'to' => [11, 8], 'spd' => 2.6],
                ],
                'ascii' => [
                    '####################',
                    '#P...#.....#......W#',
                    '#.##.#.###.#.####S##',
                    '#..#...#B#...#....K#',
                    '##.#####.#####.###.#',
                    '#..T....G.......#H.#',
                    '#.####.####.###.#.##',
                    '#.#$F#....#.#$..#.##',
                    '#...H#.##...#.#.#DE#',
                    '####################',
                ],
                'guards' => [
                    ['patrol' => [[12, 1], [17, 1]], 'spd' => 1.6, 'type' => 'officer'],
                    ['patrol' => [[4, 5], [7, 5]], 'spd' => 1.4],
                    ['patrol' => [[9, 5], [15, 5]], 'spd' => 1.3, 'type' => 'dog'],
                    ['patrol' => [[6, 7], [9, 7]], 'spd' => 1.3],
                    ['patrol' => [[14, 3], [17, 3]], 'spd' => 1.5, 'type' => 'officer'],
                ],
            ],
        ];

        $validator = new LevelValidator;
        $errors = [];
        $parsedLevels = [];
        $portalsByLevel = [];
        foreach ($levels as $level) {
            try {
                $parsed = $this->parse($level['ascii'], $level['number']);
            } catch (RuntimeException $e) {
                $errors[] = $e->getMessage();

                continue;
            }
            $errors = array_merge($errors, $validator->validate($parsed['map'], $parsed['start'], $level['guards'], $level['traps'] ?? [], "Level {$level['number']}"));
            $portalsByLevel[$level['number']] = array_column($parsed['portals'], 'id');
            $parsedLevels[$level['number']] = $parsed + ['level' => $level];
        }
        $errors = array_merge($errors, $validator->validatePortals($portalsByLevel));

        if ($errors) {
            throw new RuntimeException(implode("\n", $errors));
        }

        // Seeded rooms that moved to a new number keep their row, so past runs stay with the right room.
        foreach (array_reverse($parsedLevels, true) as $number => $parsed) {
            Level::where('name', $parsed['level']['name'])->where('custom', false)->where('number', '!=', $number)
                ->whereNotIn('number', Level::where('number', $number)->pluck('number'))
                ->update(['number' => $number]);
        }

        foreach ($parsedLevels as $number => $parsed) {
            $existing = Level::where('number', $number)->first();
            if ($existing?->custom) {
                continue; // edited in the editor; keep the author's version
            }

            Level::updateOrCreate(['number' => $number], [
                'objectives' => LevelValidator::objectivesFor($parsed['map']),
                'name' => $parsed['level']['name'],
                'map' => $parsed['map'],
                'player_start' => $parsed['start'],
                'guards' => $parsed['level']['guards'],
                'portals' => $parsed['portals'],
                'traps' => $parsed['level']['traps'] ?? [],
                'castle_x' => $parsed['level']['castle'][0],
                'castle_y' => $parsed['level']['castle'][1],
            ]);
        }

        Level::whereNotIn('number', array_column($levels, 'number'))->where('custom', false)->delete();
        LevelValidator::relinkPortals();
    }

    /** @return array{map: int[][], start: int[], portals: array<int, array{id: string, x: int, y: int}>} */
    private function parse(array $rows, int $n): array
    {
        $map = [];
        $portals = [];
        $start = null;
        $width = strlen($rows[0]);
        foreach ($rows as $y => $row) {
            if (strlen($row) !== $width) {
                throw new RuntimeException("Level $n: row $y is not $width wide");
            }
            foreach (str_split($row) as $x => $ch) {
                if (ctype_lower($ch)) {
                    $map[$y][$x] = Level::TILE_PORTAL;
                    $portals[] = ['id' => $ch, 'x' => $x, 'y' => $y];

                    continue;
                }
                if (! array_key_exists($ch, self::CHARS)) {
                    throw new RuntimeException("Level $n: unknown tile '$ch' at ($x,$y)");
                }
                $map[$y][$x] = self::CHARS[$ch];
                if ($ch === 'P') {
                    $start = [$x, $y];
                }
            }
        }
        if ($start === null) {
            throw new RuntimeException("Level $n: no player start");
        }

        return ['map' => $map, 'start' => $start, 'portals' => $portals];
    }
}
