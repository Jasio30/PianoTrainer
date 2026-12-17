import type { ModuleIconKind } from '../../engine/types';

interface ModuleMiniSvgProps {
  kind: ModuleIconKind;
  accentHex: string;
}

export function ModuleMiniSvg({ kind, accentHex }: ModuleMiniSvgProps) {
  const isKeyboard =
    kind.startsWith('kb-') ||
    kind === 'harmony-diatonic' ||
    kind === 'harmony-melody';

  if (isKeyboard) {
    const litIndices =
      kind === 'kb-note' || kind === 'kb-reverse'
        ? [2]
        : kind === 'kb-interval'
          ? [1, 4]
          : kind === 'kb-scale'
            ? [0, 1, 2, 3, 4]
            : [0, 2, 4];

    return (
      <svg
        viewBox="0 0 64 36"
        className="h-9 w-16 shrink-0"
        aria-hidden="true"
      >
        <rect
          x="1"
          y="2"
          width="62"
          height="32"
          rx="4"
          fill="#0B0D10"
          stroke="#2A313D"
          strokeWidth="1.2"
        />
        {[0, 1, 2, 3, 4, 5, 6].map((i) => {
          const lit = litIndices.includes(i);
          return (
            <rect
              key={i}
              x={4 + i * 8}
              y={5}
              width="7"
              height="26"
              rx="1.5"
              fill={lit ? accentHex : '#E2E8F0'}
            />
          );
        })}
        {[0, 1, 3, 4, 5].map((i) => (
          <rect
            key={`b-${i}`}
            x={9 + i * 8}
            y={5}
            width="4.5"
            height="15"
            rx="1"
            fill="#14181F"
          />
        ))}
      </svg>
    );
  }

  // Mini 5-line Staff SVG tailored by icon kind
  return (
    <svg viewBox="0 0 64 36" className="h-9 w-16 shrink-0" aria-hidden="true">
      <rect
        x="1"
        y="2"
        width="62"
        height="32"
        rx="4"
        fill="#0B0D10"
        stroke="#2A313D"
        strokeWidth="1.2"
      />
      {[9, 13.5, 18, 22.5, 27].map((y) => (
        <line
          key={y}
          x1="6"
          x2="58"
          y1={y}
          y2={y}
          stroke="#475569"
          strokeWidth="1"
        />
      ))}

      {(kind === 'staff-note' || kind === 'construct-note') && (
        <g>
          <ellipse
            cx="32"
            cy="18"
            rx="4.2"
            ry="3"
            transform="rotate(-18 32 18)"
            fill={accentHex}
          />
          <line x1="35.8" x2="35.8" y1="8" y2="18" stroke={accentHex} strokeWidth="1.6" />
          {kind === 'construct-note' && (
            <circle cx="32" cy="18" r="7" fill="none" stroke={accentHex} strokeDasharray="2 2" strokeWidth="1" />
          )}
        </g>
      )}

      {(kind === 'staff-keysig' || kind === 'construct-keysig') && (
        <g fill={accentHex} fontSize="12" fontWeight="700">
          <text x="16" y="16">♯</text>
          <text x="24" y="21">♯</text>
          <text x="32" y="14">♯</text>
        </g>
      )}

      {(kind === 'staff-interval' || kind === 'construct-interval') && (
        <g>
          <ellipse cx="26" cy="22.5" rx="3.8" ry="2.7" fill={accentHex} />
          <ellipse cx="38" cy="13.5" rx="3.8" ry="2.7" fill={accentHex} />
          <line x1="29" x2="35" y1="20" y2="15" stroke={accentHex} strokeWidth="1.2" strokeDasharray="2 1" />
        </g>
      )}

      {(kind === 'staff-chord' || kind === 'construct-chord' || kind === 'broken-chord') && (
        <g>
          <ellipse cx={kind === 'broken-chord' ? 20 : 32} cy="22.5" rx="3.5" ry="2.5" fill={accentHex} />
          <ellipse cx={kind === 'broken-chord' ? 32 : 32} cy="18" rx="3.5" ry="2.5" fill={accentHex} />
          <ellipse cx={kind === 'broken-chord' ? 44 : 32} cy="13.5" rx="3.5" ry="2.5" fill={accentHex} />
        </g>
      )}

      {(kind === 'staff-scale' || kind === 'construct-scale' || kind === 'sight-reading' || kind === 'ear-mistake' || kind === 'ear-dictation') && (
        <g>
          <ellipse cx="16" cy="24" rx="3.2" ry="2.2" fill={accentHex} />
          <ellipse cx="26" cy="20" rx="3.2" ry="2.2" fill={accentHex} />
          <ellipse cx="36" cy="16" rx="3.2" ry="2.2" fill={kind === 'ear-mistake' ? '#F43F5E' : accentHex} />
          <ellipse cx="46" cy="12" rx="3.2" ry="2.2" fill={accentHex} />
        </g>
      )}

      {(kind === 'rhythm-tap' || kind === 'time-sig' || kind === 'markings' || kind === 'accidental-trap' || kind === 'harmony-progression' || kind === 'harmony-leadsheet') && (
        <g>
          <ellipse cx="20" cy="20" rx="3.5" ry="2.5" fill={accentHex} />
          <ellipse cx="30" cy="20" rx="3.5" ry="2.5" fill={accentHex} />
          <ellipse cx="42" cy="16" rx="3.5" ry="2.5" fill={accentHex} />
          <line x1="23" x2="23" y1="9" y2="20" stroke={accentHex} strokeWidth="1.4" />
          <line x1="33" x2="33" y1="9" y2="20" stroke={accentHex} strokeWidth="1.4" />
          <line x1="23" x2="33" y1="9" y2="9" stroke={accentHex} strokeWidth="2.5" />
        </g>
      )}
    </svg>
  );
}
