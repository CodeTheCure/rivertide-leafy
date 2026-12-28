/**
 * Leafy's own icons, drawn on the same kind of pixel grid as Leafy. Twelve cells square, two tones:
 * `#` is the line and `o` is a softer fill. Best at multiples of 12px.
 */
import type { SVGProps } from 'react';

export interface IconProps extends Omit<SVGProps<SVGSVGElement>, 'ref'> {
  readonly size?: number | string;
}

/** Anything the UI kit can place in a button: one of these, or a Lucide icon. */
export type AppIcon = (props: IconProps) => React.ReactNode;

const GRID = 12;

const ART = {
  today: ['............', '.....##.....', '.....##.....', '.#........#.', '..#.####.#..', '...#oooo#...', '..#oooooo#..', '..#oooooo#..', '############', '............', '..oooooooo..', '............'],
  history: ['...######...', '..#oooooo#..', '.#ooo##ooo#.', '#oooo##oooo#', '#oooo##oooo#', '#oooo##oooo#', '#oooo#####o#', '#oooooooooo#', '#oooooooooo#', '.#oooooooo#.', '..#oooooo#..', '...######...'],
  chat: ['............', '.##########.', '#oooooooooo#', '#oooooooooo#', '#oo##oo##oo#', '#oooooooooo#', '#oooooooooo#', '.##oo######.', '..#oo#......', '..#o#.......', '..##........', '............'],
  knowledge: ['............', '#####..#####', '#oooo##oooo#', '#oooo##oooo#', '#oooo##oooo#', '#oooo##oooo#', '#oooo##oooo#', '#oooo##oooo#', '#oooo##oooo#', '#####oo#####', '....####....', '............'],
  documents: ['.#######....', '.#ooooo##...', '.#ooooo###..', '.#oooooooo#.', '.#oo####oo#.', '.#oooooooo#.', '.#oo####oo#.', '.#oooooooo#.', '.#oo##oooo#.', '.#oooooooo#.', '.##########.', '............'],
  bell: ['.....##.....', '...######...', '..#oooooo#..', '..#oooooo#..', '..#oooooo#..', '..#oooooo#..', '.#oooooooo#.', '#oooooooooo#', '############', '............', '....####....', '.....##.....'],
  insights: ['............', '.........###', '.........#o#', '.....###.#o#', '.....#o#.#o#', '.....#o#.#o#', '.###.#o#.#o#', '.#o#.#o#.#o#', '.#o#.#o#.#o#', '.###.###.###', '............', 'oooooooooooo'],
  settings: ['..##........', 'oo##oooooooo', '..##........', '............', '.......##...', 'ooooooo##ooo', '.......##...', '............', '....##......', 'oooo##oooooo', '....##......', '............'],
  mic: ['....####....', '....#oo#....', '....#oo#....', '....#oo#....', '.#..#oo#..#.', '.#..#oo#..#.', '.#..####..#.', '..#......#..', '...######...', '.....##.....', '.....##.....', '...######...'],
  search: ['...####.....', '..#oooo#....', '.#oooooo#...', '.#oooooo#...', '.#oooooo#...', '.#oooooo#...', '..#oooo#....', '...######...', '........##..', '.........##.', '..........#.', '............'],
  more: ['............', '............', '............', '............', '............', '##...##...##', '##...##...##', '............', '............', '............', '............', '............'],
  sprout: ['.###....###.', '#ooo#..#ooo#', '#oooo##oooo#', '.##oo##oo##.', '...######...', '.....##.....', '...######...', '..#oooooo#..', '.#oooooooo#.', '.#oooooooo#.', '..#oooooo#..', '...######...'],
  note: ['........##..', '.......#oo#.', '......#oo##.', '.....#oo##..', '....#oo##...', '...#oo##....', '..#oo##.....', '.#oo##......', '.#o##.......', '.###........', '............', 'oooooooooooo'],
  timer: ['.##########.', '..#......#..', '..#oooooo#..', '...#oooo#...', '....#oo#....', '.....##.....', '....#oo#....', '...#....#...', '..#..oo..#..', '..#oooooo#..', '..#oooooo#..', '.##########.'],
  arrow: ['............', '......##....', '.......##...', '........##..', '.........##.', '############', '############', '.........##.', '........##..', '.......##...', '......##....', '............'],
  back: ['............', '....##......', '...##.......', '..##........', '.##.........', '############', '############', '.##.........', '..##........', '...##.......', '....##......', '............'],
  check: ['............', '............', '..........##', '.........##.', '........##..', '##.....##...', '.##...##....', '..##.##.....', '...###......', '....#.......', '............', '............'],
  key: ['............', '############', '#oooooooooo#', '#oooooooooo#', '#oooooooooo#', '#oooooooooo#', '#oooooooooo#', '#oooooooooo#', '############', '#..........#', '############', '............'],
  play: ['..##........', '..####......', '..##o###....', '..##ooo###..', '..##oooo####', '..##oooo####', '..##ooo###..', '..##o###....', '..####......', '..##........', '............', '............'],
  pause: ['............', '..###..###..', '..#o#..#o#..', '..#o#..#o#..', '..#o#..#o#..', '..#o#..#o#..', '..#o#..#o#..', '..#o#..#o#..', '..#o#..#o#..', '..#o#..#o#..', '..###..###..', '............'],
  keyboard: ['............', '............', '############', '#oooooooooo#', '#o##o##o##o#', '#oooooooooo#', '#o##o##o##o#', '#oooooooooo#', '#oo######oo#', '############', '............', '............'],
  trash: ['....####....', '.##########.', '............', '.##########.', '.#oooooooo#.', '.#o#o##o#o#.', '.#o#o##o#o#.', '.#o#o##o#o#.', '.#o#o##o#o#.', '.#oooooooo#.', '.##########.', '............'],
  plus: ['............', '.....##.....', '.....##.....', '.....##.....', '.....##.....', '.##########.', '.##########.', '.....##.....', '.....##.....', '.....##.....', '.....##.....', '............'],
  pin: ['...######...', '...#oooo#...', '....#oo#....', '....#oo#....', '....#oo#....', '...#oooo#...', '..#oooooo#..', '..########..', '.....##.....', '.....##.....', '.....##.....', '............'],
  pencil: ['............', '........##..', '.......#oo#.', '......#ooo#.', '.....#ooo#..', '....#ooo#...', '...#ooo#....', '..#ooo#.....', '.#ooo#......', '.#oo#.......', '.###........', '............'],
  copy: ['.#######....', '.#ooooo#....', '.#o#######..', '.#o#ooooo#..', '.#o#ooooo#..', '.#o#ooooo#..', '.#o#ooooo#..', '.###ooooo#..', '...#ooooo#..', '...#ooooo#..', '...#######..', '............'],
  paste: ['...######...', '.###oooo###.', '.#o######o#.', '.#oooooooo#.', '.#o######o#.', '.#oooooooo#.', '.#o####ooo#.', '.#oooooooo#.', '.#o#####oo#.', '.#oooooooo#.', '.##########.', '............'],
  lock: ['...######...', '..#......#..', '..#......#..', '..#......#..', '.##########.', '.#oooooooo#.', '.#ooo##ooo#.', '.#ooo##ooo#.', '.#oooooooo#.', '.#oooooooo#.', '.##########.', '............'],
  upload: ['.....##.....', '....####....', '...######...', '..##.##.##..', '.....##.....', '.....##.....', '.....##.....', '.#........#.', '.#........#.', '.#oooooooo#.', '.##########.', '............'],
  graph: ['....####....', '....#oo#....', '....#oo#....', '....####....', '.....##.....', '..########..', '..#......#..', '####....####', '#oo#....#oo#', '#oo#....#oo#', '####....####', '............'],
  list: ['............', '##.#########', '##.#########', '............', '............', '##.#########', '##.#########', '............', '............', '##.#########', '##.#########', '............'],
  dictionary: ['.##########.', '.#o#oooooo#.', '.#o#oo##oo#.', '.#o#o#oo#o#.', '.#o#o####o#.', '.#o#o#oo#o#.', '.#o#o#oo#o#.', '.#o#oooooo#.', '.##########.', '.#o#oooooo#.', '.##########.', '............'],
  up: ['.....##.....', '....####....', '...######...', '..##.##.##..', '.##..##..##.', '.....##.....', '.....##.....', '.....##.....', '.....##.....', '.....##.....', '.....##.....', '............'],
  shield: ['.....##.....', '..########..', '.#oooooooo#.', '.#ooooooo##.', '.#oooooo##..', '.###ooo##o#.', '.#o##o##oo#.', '..#o###oo#..', '..#oo#ooo#..', '...#oooo#...', '....####....', '............'],
  spark: ['.....##.....', '.....##.....', '....#oo#....', '....#oo#....', '..##oooo##..', '##oooooooo##', '##oooooooo##', '..##oooo##..', '....#oo#....', '....#oo#....', '.....##.....', '.....##.....'],
} as const satisfies Record<string, readonly string[]>;

export type PixelIconName = keyof typeof ART;

/** One path per tone, with each run of cells merged so there are no seams. */
function pathFor(art: readonly string[], mark: string): string {
  let d = '';
  art.forEach((row, y) => {
    for (let x = 0; x < row.length; x += 1) {
      if (row[x] !== mark) continue;
      const start = x;
      while (row[x + 1] === mark) x += 1;
      d += `M${start} ${y}h${x - start + 1}v1h-${x - start + 1}z`;
    }
  });
  return d;
}

function pixelIcon(name: PixelIconName) {
  const line = pathFor(ART[name], '#');
  const fill = pathFor(ART[name], 'o');
  return function PixelIcon({ size = 24, strokeWidth: _strokeWidth, ...rest }: IconProps) {
    return (
      <svg width={size} height={size} viewBox={`0 0 ${GRID} ${GRID}`} shapeRendering="crispEdges" fill="currentColor" aria-hidden {...rest}>
        {fill ? <path d={fill} opacity={0.32} /> : null}
        <path d={line} />
      </svg>
    );
  };
}

export const TodayIcon = pixelIcon('today');
export const HistoryIcon = pixelIcon('history');
export const ChatIcon = pixelIcon('chat');
export const KnowledgeIcon = pixelIcon('knowledge');
export const DocumentsIcon = pixelIcon('documents');
export const BellIcon = pixelIcon('bell');
export const InsightsIcon = pixelIcon('insights');
export const SettingsIcon = pixelIcon('settings');
export const MicIcon = pixelIcon('mic');
export const SearchIcon = pixelIcon('search');
export const MoreIcon = pixelIcon('more');
export const SproutIcon = pixelIcon('sprout');
export const NoteIcon = pixelIcon('note');
export const TimerIcon = pixelIcon('timer');
export const ArrowIcon = pixelIcon('arrow');
export const BackIcon = pixelIcon('back');
export const CheckIcon = pixelIcon('check');
export const KeyIcon = pixelIcon('key');
export const PlayIcon = pixelIcon('play');
export const PauseIcon = pixelIcon('pause');
export const KeyboardIcon = pixelIcon('keyboard');
export const TrashIcon = pixelIcon('trash');
export const PlusIcon = pixelIcon('plus');
export const PinIcon = pixelIcon('pin');
export const PencilIcon = pixelIcon('pencil');
export const CopyIcon = pixelIcon('copy');
export const PasteIcon = pixelIcon('paste');
export const LockIcon = pixelIcon('lock');
export const UploadIcon = pixelIcon('upload');
export const GraphIcon = pixelIcon('graph');
export const ListIcon = pixelIcon('list');
export const DictionaryIcon = pixelIcon('dictionary');
export const UpIcon = pixelIcon('up');
export const ShieldIcon = pixelIcon('shield');
export const SparkIcon = pixelIcon('spark');
