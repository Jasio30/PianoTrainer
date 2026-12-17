import { useCallback, useMemo, useState } from 'react';
import {
  buildSpelledFromLine,
  diatonicToStaffLine,
} from '../../engine/pitch';
import type {
  AccidentalGlyph,
  SingleClef,
  StaffPlacement,
  StaffTheme,
} from '../../engine/types';
import type { VexScoreGeometry } from './VexScore';

export type ConstructLayoutMode = 'single' | 'keySig' | 'interval' | 'scale' | 'chord';

export interface StaffConstructOverlayProps {
  geometry: VexScoreGeometry;
  clef: SingleClef;
  layoutMode: ConstructLayoutMode;
  expectedCount: number;
  selectedAccidental: AccidentalGlyph;
  placedNotes: StaffPlacement[];
  staffTheme: StaffTheme;
  lockedFirstNoteSpelled?: string;
  onAddOrToggleNote: (placement: StaffPlacement) => void;
  onRemoveAtIndex: (index: number) => void;
}

const ACCIDENTAL_GLYPH_DISPLAY: Record<AccidentalGlyph, string> = {
  '': '',
  '#': '♯',
  b: '♭',
  n: '♮',
  '##': '𝄪',
  bb: '𝄫',
};

export function StaffConstructOverlay({
  geometry,
  clef,
  layoutMode,
  expectedCount,
  selectedAccidental,
  placedNotes,
  staffTheme,
  lockedFirstNoteSpelled,
  onAddOrToggleNote,
  onRemoveAtIndex,
}: StaffConstructOverlayProps) {
  const [hoverLine, setHoverLine] = useState<number | null>(null);
  const [hoverSlot, setHoverSlot] = useState<number>(0);

  const stave = useMemo(
    () =>
      geometry.staves.find((s) => s.clef === clef) ?? geometry.staves[0] ?? null,
    [geometry.staves, clef],
  );

  const slotXs = useMemo(() => {
    if (!stave) return [];
    const usableStart = stave.noteStartX + 18;
    const usableEnd = Math.max(usableStart + 120, stave.noteEndX - 24);
    const totalSpan = usableEnd - usableStart;

    if (layoutMode === 'single' || layoutMode === 'chord') {
      return [usableStart + Math.min(80, totalSpan * 0.25)];
    }
    if (layoutMode === 'interval') {
      return [usableStart + 70];
    }
    if (layoutMode === 'keySig') {
      return Array.from({ length: Math.max(1, expectedCount) }, (_, i) =>
        usableStart + i * 24,
      );
    }
    // Scale or melody: distribute evenly after anchor if needed
    const count = Math.max(1, expectedCount);
    const step = count > 1 ? totalSpan / count : 40;
    return Array.from({ length: count }, (_, i) => usableStart + i * step);
  }, [stave, layoutMode, expectedCount]);

  const computeFromPointer = useCallback(
    (clientX: number, clientY: number, svgEl: SVGSVGElement) => {
      if (!stave) return null;
      const rect = svgEl.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;
      const x = ((clientX - rect.left) / rect.width) * geometry.width;
      const y = ((clientY - rect.top) / rect.height) * geometry.height;

      const rawLine = (y - stave.yTopLine) / (stave.lineSpacing / 2);
      const snappedLine = Math.max(-3, Math.min(7, Math.round(rawLine) / 2));

      let slotIndex = 0;
      if (layoutMode === 'scale' || layoutMode === 'keySig') {
        slotIndex = Math.min(placedNotes.length, Math.max(0, expectedCount - 1));
        if (slotXs.length > 0 && x >= stave.noteStartX) {
          let bestIdx = slotIndex;
          let bestDist = Infinity;
          slotXs.forEach((sx, idx) => {
            const d = Math.abs(sx - x);
            if (d < bestDist && idx <= placedNotes.length) {
              bestDist = d;
              bestIdx = idx;
            }
          });
          slotIndex = bestIdx;
        }
      }

      return { line: snappedLine, slotIndex, x, y };
    },
    [stave, geometry.width, geometry.height, layoutMode, placedNotes.length, expectedCount, slotXs],
  );

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const info = computeFromPointer(e.clientX, e.clientY, e.currentTarget);
    if (!info) return;
    setHoverLine(info.line);
    setHoverSlot(info.slotIndex);
  };

  const handleClick = (e: React.MouseEvent<SVGSVGElement>) => {
    const info = computeFromPointer(e.clientX, e.clientY, e.currentTarget);
    if (!info || !stave) return;

    const effectiveAcc: AccidentalGlyph =
      layoutMode === 'keySig'
        ? selectedAccidental === 'b'
          ? 'b'
          : '#'
        : selectedAccidental;

    const built = buildSpelledFromLine(clef, info.line, effectiveAcc);

    // Click existing note on same line/slot to remove it
    if (layoutMode === 'chord') {
      const existingIdx = placedNotes.findIndex((p) => p.line === built.line);
      if (existingIdx !== -1) {
        onRemoveAtIndex(existingIdx);
        return;
      }
    } else if (layoutMode === 'single' || layoutMode === 'interval') {
      const existingIdx = placedNotes.findIndex((p) => p.line === built.line && p.acc === built.acc);
      if (existingIdx !== -1) {
        onRemoveAtIndex(existingIdx);
        return;
      }
    }

    onAddOrToggleNote({
      id: `${built.spelled}_${info.slotIndex}_${Date.now()}`,
      letter: built.letter,
      acc: built.acc,
      octave: built.octave,
      spelled: built.spelled,
      midi: built.midi,
      slotIndex: info.slotIndex,
      line: built.line,
    });
  };

  if (!stave) return null;

  const hoverY =
    hoverLine !== null ? stave.yTopLine + hoverLine * stave.lineSpacing : null;
  const hoverX = slotXs[hoverSlot] ?? stave.noteStartX + 44;

  // Compute extra ledger lines needed for hover ghost note
  const hoverLedgers: number[] = [];
  if (hoverLine !== null && layoutMode !== 'keySig') {
    if (hoverLine < 0) {
      for (let l = -1; l >= Math.ceil(hoverLine); l--) hoverLedgers.push(l);
    } else if (hoverLine > 4) {
      for (let l = 5; l <= Math.floor(hoverLine); l++) hoverLedgers.push(l);
    }
  }

  const previewInfo =
    hoverLine !== null ? buildSpelledFromLine(clef, hoverLine, selectedAccidental) : null;

  const guideColor =
    staffTheme === 'dark' ? 'rgba(52, 211, 153, 0.25)' : 'rgba(5, 150, 105, 0.25)';

  return (
    <svg
      data-testid="staff-construct-overlay"
      className="absolute inset-0 h-full w-full cursor-crosshair select-none"
      viewBox={`0 0 ${geometry.width} ${geometry.height}`}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setHoverLine(null)}
      onClick={handleClick}
    >
      {/* Subtle interactive zone highlight */}
      <rect
        x={stave.noteStartX}
        y={Math.max(4, stave.yTopLine - 3.5 * stave.lineSpacing)}
        width={Math.max(80, stave.noteEndX - stave.noteStartX)}
        height={stave.lineSpacing * 11}
        fill="transparent"
        stroke={guideColor}
        strokeDasharray="4 4"
        rx={8}
      />

      {/* Locked anchor badge for interval construction */}
      {lockedFirstNoteSpelled && (
        <text
          x={stave.noteStartX + 12}
          y={stave.yTopLine + stave.lineSpacing * 6.2}
          fontSize={10}
          fontWeight={600}
          fill={staffTheme === 'dark' ? '#94A3B8' : '#52525B'}
        >
          Anchor: {lockedFirstNoteSpelled}
        </text>
      )}

      {/* Hover ghost notehead + ledger lines */}
      {hoverY !== null && hoverLine !== null && (
        <g opacity={0.75}>
          {hoverLedgers.map((l) => (
            <line
              key={`ghost-ledger-${l}`}
              x1={hoverX - 13}
              x2={hoverX + 13}
              y1={stave.yTopLine + l * stave.lineSpacing}
              y2={stave.yTopLine + l * stave.lineSpacing}
              stroke="#10B981"
              strokeWidth={1.6}
            />
          ))}
          {selectedAccidental ? (
            <text
              x={hoverX - 18}
              y={hoverY + 5}
              fontSize={17}
              fontWeight={700}
              fill="#10B981"
            >
              {ACCIDENTAL_GLYPH_DISPLAY[selectedAccidental]}
            </text>
          ) : null}
          {layoutMode === 'keySig' ? (
            <text
              x={hoverX - 6}
              y={hoverY + 6}
              fontSize={19}
              fontWeight={800}
              fill="#10B981"
            >
              {selectedAccidental === 'b' ? '♭' : '♯'}
            </text>
          ) : (
            <ellipse
              cx={hoverX}
              cy={hoverY}
              rx={7}
              ry={5}
              transform={`rotate(-18 ${hoverX} ${hoverY})`}
              fill="rgba(16, 185, 129, 0.35)"
              stroke="#10B981"
              strokeWidth={1.8}
            />
          )}
          {previewInfo && (
            <g>
              <rect
                x={hoverX + 14}
                y={hoverY - 11}
                width={38}
                height={18}
                rx={4}
                fill="#0B0D10"
                fillOpacity={0.85}
              />
              <text
                x={hoverX + 33}
                y={hoverY + 2}
                textAnchor="middle"
                fontSize={10}
                fontWeight={700}
                fill="#34D399"
              >
                {previewInfo.spelled}
              </text>
            </g>
          )}
        </g>
      )}

      {/* Quick remove indicators on placed chord/scale/single notes */}
      {placedNotes.map((p, idx) => {
        const py = stave.yTopLine + diatonicToStaffLine(clef, p.letter, p.octave) * stave.lineSpacing;
        const px =
          layoutMode === 'chord'
            ? slotXs[0] ?? stave.noteStartX + 44
            : slotXs[idx] ?? stave.noteStartX + 44 + idx * 24;
        return (
          <circle
            key={p.id}
            cx={px}
            cy={py}
            r={9}
            fill="transparent"
            className="cursor-pointer"
          />
        );
      })}
    </svg>
  );
}
