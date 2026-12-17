import { formatPitchClass } from '../../engine/notationFormat';
import { KEY_SIGNATURES } from '../../engine/pitch';
import type { NotationSystem } from '../../engine/types';

export interface CircleOfFifthsProps {
  selectedKey?: string;
  includeMinor?: boolean;
  maxAccidentals?: number;
  notationSystem?: NotationSystem;
  onSelectKey: (keySig: string) => void;
  highlightedKey?: string | null;
}

const CLOCKWISE_CIRCLE = [
  { major: 'C', minor: 'Am', acc: '0' },
  { major: 'G', minor: 'Em', acc: '1♯' },
  { major: 'D', minor: 'Bm', acc: '2♯' },
  { major: 'A', minor: 'F#m', acc: '3♯' },
  { major: 'E', minor: 'C#m', acc: '4♯' },
  { major: 'B', minor: 'G#m', acc: '5♯' },
  { major: 'F#', minor: 'D#m', acc: '6♯/6♭' },
  { major: 'Db', minor: 'Bbm', acc: '5♭' },
  { major: 'Ab', minor: 'Fm', acc: '4♭' },
  { major: 'Eb', minor: 'Cm', acc: '3♭' },
  { major: 'Bb', minor: 'Gm', acc: '2♭' },
  { major: 'F', minor: 'Dm', acc: '1♭' },
];

export function CircleOfFifths({
  selectedKey,
  includeMinor = true,
  maxAccidentals = 7,
  notationSystem = 'english',
  onSelectKey,
  highlightedKey,
}: CircleOfFifthsProps) {
  const cx = 140;
  const cy = 140;
  const outerR = 114;
  const innerR = 72;

  return (
    <div className="flex flex-col items-center">
      <svg
        viewBox="0 0 280 280"
        className="h-60 w-60 select-none sm:h-64 sm:w-64"
        aria-label="Circle of Fifths"
      >
        <circle
          cx={cx}
          cy={cy}
          r={128}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.14}
          strokeWidth={1.5}
        />
        <circle
          cx={cx}
          cy={cy}
          r={92}
          fill="none"
          stroke="currentColor"
          strokeOpacity={0.1}
          strokeWidth={1}
        />
        <text
          x={cx}
          y={cy - 4}
          textAnchor="middle"
          fontSize={10}
          fontWeight={700}
          fill="currentColor"
          opacity={0.55}
        >
          CIRCLE OF
        </text>
        <text
          x={cx}
          y={cy + 10}
          textAnchor="middle"
          fontSize={10}
          fontWeight={700}
          fill="currentColor"
          opacity={0.55}
        >
          FIFTHS
        </text>

        {CLOCKWISE_CIRCLE.map((item, idx) => {
          const angleRad = ((idx * 30 - 90) * Math.PI) / 180;
          const mx = cx + Math.cos(angleRad) * outerR;
          const my = cy + Math.sin(angleRad) * outerR;
          const ix = cx + Math.cos(angleRad) * innerR;
          const iy = cy + Math.sin(angleRad) * innerR;

          const meta = KEY_SIGNATURES.find((k) => k.majorKey === item.major);
          const disabled = meta ? meta.accidentalsCount > maxAccidentals : false;

          const majorSelected = selectedKey === item.major;
          const majorHighlight = highlightedKey === item.major;
          const minorSelected = selectedKey === item.minor;
          const minorHighlight = highlightedKey === item.minor;

          const majLabel = formatPitchClass(item.major, notationSystem);
          const minRoot = item.minor.slice(0, -1);
          const minLabel =
            notationSystem === 'german-polish'
              ? formatPitchClass(minRoot, notationSystem).toLowerCase()
              : `${formatPitchClass(minRoot, notationSystem)}m`;

          return (
            <g key={item.major} opacity={disabled ? 0.28 : 1}>
              <g
                className={disabled ? 'cursor-not-allowed' : 'cursor-pointer'}
                onClick={() => !disabled && onSelectKey(item.major)}
              >
                <circle
                  cx={mx}
                  cy={my}
                  r={17}
                  fill={
                    majorHighlight
                      ? '#10B981'
                      : majorSelected
                        ? '#F59E0B'
                        : 'rgba(255,255,255,0.06)'
                  }
                  stroke={
                    majorHighlight
                      ? '#34D399'
                      : majorSelected
                        ? '#FBBF24'
                        : 'rgba(148,163,184,0.35)'
                  }
                  strokeWidth={1.5}
                />
                <text
                  x={mx}
                  y={my + 3.5}
                  textAnchor="middle"
                  fontSize={10}
                  fontWeight={700}
                  fill={
                    majorHighlight || majorSelected ? '#0B0D10' : 'currentColor'
                  }
                >
                  {majLabel}
                </text>
              </g>

              {includeMinor && (
                <g
                  className={disabled ? 'cursor-not-allowed' : 'cursor-pointer'}
                  onClick={() => !disabled && onSelectKey(item.minor)}
                >
                  <circle
                    cx={ix}
                    cy={iy}
                    r={13}
                    fill={
                      minorHighlight
                        ? '#10B981'
                        : minorSelected
                          ? '#38BDF8'
                          : 'rgba(255,255,255,0.04)'
                    }
                    stroke={
                      minorHighlight
                        ? '#34D399'
                        : minorSelected
                          ? '#7DD3FC'
                          : 'rgba(148,163,184,0.25)'
                    }
                    strokeWidth={1.2}
                  />
                  <text
                    x={ix}
                    y={iy + 3}
                    textAnchor="middle"
                    fontSize={8.5}
                    fontWeight={600}
                    fill={
                      minorHighlight || minorSelected
                        ? '#0B0D10'
                        : 'currentColor'
                    }
                  >
                    {minLabel}
                  </text>
                </g>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
