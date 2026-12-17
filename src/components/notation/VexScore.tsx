import { useEffect, useRef, useState } from 'react';
import VexFlow, {
  Accidental,
  Annotation,
  Articulation,
  Barline,
  Beam,
  Dot,
  Formatter,
  GhostNote,
  Ornament,
  Renderer,
  Stave,
  StaveConnector,
  StaveNote,
  StaveTie,
  Tuplet,
  Voice,
  Volta,
} from 'vexflow/bravura';
import { formatChordSymbol } from '../../engine/notationFormat';
import { spelledToVexKey } from '../../engine/pitch';
import type {
  DrillPrompt,
  NoteDuration,
  NoteEvent,
  NotationSystem,
  SightReadingMeasure,
  SingleClef,
  StaffPlacement,
  StaffTheme,
} from '../../engine/types';

export type FeedbackTone = 'neutral' | 'correct' | 'wrong';

export interface MeasuredStaveGeo {
  clef: SingleClef;
  x: number;
  width: number;
  yTopLine: number;
  lineSpacing: number;
  noteStartX: number;
  noteEndX: number;
}

export interface NoteHitbox {
  index: number;
  measureIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  spelled: string;
}

export interface MeasureBox {
  measureIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface VexScoreGeometry {
  width: number;
  height: number;
  staves: MeasuredStaveGeo[];
  noteHitboxes: NoteHitbox[];
  measureBoxes: MeasureBox[];
}

export interface VexScoreProps {
  prompt: DrillPrompt;
  staffTheme: StaffTheme;
  notationSystem: NotationSystem;
  stepIndex?: number;
  feedbackTone?: FeedbackTone;
  landmarkHelper?: boolean;
  showHint?: boolean;
  /** Optional user-placed notes for StaffConstruct or Ear Dictation Staff mode */
  placedNotes?: StaffPlacement[];
  /** For ear-dictation before reveal: hide target notes until solved or in staff mode */
  hideTargetNotes?: boolean;
  /** Disappearing Bar look-ahead */
  disappearingBar?: boolean;
  blurredUpToMeasure?: number;
  /** Interactive note click (Spot the Mistake) */
  onNoteClick?: (globalNoteIndex: number) => void;
  highlightedNoteIndex?: number | null;
  revealErrorNoteIndex?: number | null;
  onGeometryReady?: (geo: VexScoreGeometry) => void;
}

let fontsReadyPromise: Promise<void> | null = null;
function ensureVexFontsReady(): Promise<void> {
  if (!fontsReadyPromise) {
    fontsReadyPromise = (async () => {
      VexFlow.setFonts('Bravura', 'Academico');
      if (typeof document !== 'undefined' && document.fonts) {
        try {
          await Promise.race([
            document.fonts.ready,
            new Promise<void>((resolve) => setTimeout(resolve, 600)),
          ]);
        } catch {
          // Ignore restricted document.fonts failures
        }
      }
    })();
  }
  return fontsReadyPromise;
}

const ARTICULATION_CODES: Record<NonNullable<NoteEvent['articulation']>, string> = {
  staccato: 'a.',
  tenuto: 'a-',
  accent: 'a>',
  marcato: 'a^',
  fermata: 'a@a',
};

const ORNAMENT_CODES: Record<NonNullable<NoteEvent['ornament']>, string> = {
  trill: 'tr',
  mordent: 'mordent',
  turn: 'turn',
};

function baseDuration(dur: NoteDuration): string {
  return dur.replace('d', '');
}

function isDotted(dur: NoteDuration): boolean {
  return dur.endsWith('d');
}

function buildVexStaveNote(
  events: NoteEvent[],
  clef: SingleClef,
  color: string,
  options?: {
    notationSystem?: NotationSystem;
    hideChordSymbols?: boolean;
  },
): StaveNote {
  const first = events[0];
  if (first?.isRest) {
    const restNote = new StaveNote({
      keys: [clef === 'treble' ? 'b/4' : 'd/3'],
      duration: `${baseDuration(first.duration)}r`,
      clef,
    });
    if (isDotted(first.duration)) {
      Dot.buildAndAttach([restNote], { all: true });
    }
    restNote.setStyle({ fillStyle: color, strokeStyle: color });
    return restNote;
  }

  const sorted = [...events].sort((a, b) => a.midi - b.midi);
  const keys = sorted.map((e) => spelledToVexKey(e.spelled));
  const dur = first?.duration ?? 'q';
  const staveNote = new StaveNote({
    keys,
    duration: baseDuration(dur),
    clef,
    autoStem: true,
  });

  if (isDotted(dur)) {
    Dot.buildAndAttach([staveNote], { all: true });
  }

  if (first?.articulation) {
    const art = new Articulation(ARTICULATION_CODES[first.articulation]);
    if (first.articulation === 'fermata') {
      art.setPosition(3); // ABOVE
    }
    staveNote.addModifier(art, 0);
  }

  if (first?.ornament) {
    staveNote.addModifier(new Ornament(ORNAMENT_CODES[first.ornament]), 0);
  }

  if (first?.dynamic) {
    const dyn = new Annotation(first.dynamic);
    dyn.setVerticalJustification(Annotation.VerticalJustify.BOTTOM);
    dyn.setFont('Times New Roman', 15, 'bold italic');
    staveNote.addModifier(dyn, 0);
  }

  if (first?.chordSymbol && !options?.hideChordSymbols) {
    const sym = options?.notationSystem
      ? formatChordSymbol(first.chordSymbol, options.notationSystem)
      : first.chordSymbol;
    const ann = new Annotation(sym);
    ann.setVerticalJustification(Annotation.VerticalJustify.TOP);
    ann.setFont('Inter', 12, '700');
    if (baseDuration(dur) === 'w') {
      ann.setYShift(-34);
    }
    staveNote.addModifier(ann, 0);
  }

  staveNote.setStyle({ fillStyle: color, strokeStyle: color });
  return staveNote;
}

function getActiveColors(staffTheme: StaffTheme) {
  return staffTheme === 'dark'
    ? {
        ink: '#F1F5F9',
        muted: '#94A3B8',
        active: '#FBBF24',
        correct: '#34D399',
        wrong: '#F87171',
        hint: '#A78BFA',
        landmark: 'rgba(56, 189, 248, 0.35)',
        landmarkText: '#38BDF8',
      }
    : {
        ink: '#18181B',
        muted: '#71717A',
        active: '#D97706',
        correct: '#059669',
        wrong: '#DC2626',
        hint: '#7C3AED',
        landmark: 'rgba(2, 132, 199, 0.25)',
        landmarkText: '#0369A1',
      };
}

function toneToColor(
  tone: FeedbackTone,
  isActive: boolean,
  colors: ReturnType<typeof getActiveColors>,
  isHint = false,
): string {
  if (isActive) {
    if (tone === 'correct') return colors.correct;
    if (tone === 'wrong') return colors.wrong;
    return colors.active;
  }
  if (isHint) return colors.hint;
  return colors.ink;
}

const EMPTY_PLACED_NOTES: StaffPlacement[] = [];

export function VexScore({
  prompt,
  staffTheme,
  notationSystem,
  stepIndex = 0,
  feedbackTone = 'neutral',
  landmarkHelper = false,
  showHint = false,
  placedNotes = EMPTY_PLACED_NOTES,
  hideTargetNotes = false,
  disappearingBar = false,
  blurredUpToMeasure = -1,
  onNoteClick,
  highlightedNoteIndex = null,
  revealErrorNoteIndex = null,
  onGeometryReady,
}: VexScoreProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number>(780);
  const [geo, setGeo] = useState<VexScoreGeometry>({
    width: 780,
    height: 220,
    staves: [],
    noteHitboxes: [],
    measureBoxes: [],
  });
  const [landmarkOverlays, setLandmarkOverlays] = useState<
    Array<{ y: number; label: string; xStart: number; xEnd: number }>
  >([]);

  const onGeometryReadyRef = useRef(onGeometryReady);
  onGeometryReadyRef.current = onGeometryReady;

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const update = () => {
      const next = Math.max(340, Math.floor(el.clientWidth));
      setWidth((prev) => (Math.abs(prev - next) >= 4 ? next : prev));
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    let cancelled = false;

    const renderScore = async () => {
      await ensureVexFontsReady();
      if (cancelled || !containerRef.current) return;

      const host = containerRef.current;
      host.innerHTML = '';

      const colors = getActiveColors(staffTheme);
      const renderer = new Renderer(host, Renderer.Backends.SVG);
      const ctx = renderer.getContext();
      ctx.setFillStyle(colors.ink);
      ctx.setStrokeStyle(colors.ink);

      const leftPad = 24;
      const rightPad = landmarkHelper && prompt.generatorKind === 'note' ? 105 : 24;
      const usableWidth = Math.max(260, width - leftPad - rightPad);

      const stavesGeo: MeasuredStaveGeo[] = [];
      const noteHitboxes: NoteHitbox[] = [];
      const measureBoxes: MeasureBox[] = [];
      const nextLandmarks: typeof landmarkOverlays = [];

      const isConstructMode = prompt.interactionMode === 'StaffConstruct';
      const isRhythmTap = prompt.generatorKind === 'rhythm' && prompt.subkind === 'tap';

      // Helper to render multi-bar sight-reading / progression / marking / mistake / dictation
      const renderMeasuresPassage = (
        measures: SightReadingMeasure[],
        clefMode: 'treble' | 'bass' | 'grand',
        timeSig: string | null,
        keySig: string,
        opts?: {
          activeStepMeasure?: number;
          activeStepIndex?: number;
          activeGlobalNoteIndex?: number;
          highlightMap?: Map<number, string>;
          hideChords?: boolean;
          roadmapLabel?: string;
          repeatType?: string;
          allowNoteClick?: boolean;
        },
      ) => {
        const isGrand = clefMode === 'grand';
        const barsCount = measures.length;
        const barsPerRow = barsCount <= 2 ? barsCount : width < 880 ? 2 : 4;
        const numRows = Math.ceil(barsCount / barsPerRow);
        const rowHeight = isGrand ? 245 : 152;
        const topMargin = 42;
        const totalHeight = topMargin + numRows * rowHeight + 24;

        renderer.resize(width, totalHeight);
        let globalNoteCounter = 0;

        for (let row = 0; row < numRows; row++) {
          const yTop = topMargin + row * rowHeight;
          const yBass = yTop + 108;
          const startBar = row * barsPerRow;
          const endBar = Math.min(barsCount, startBar + barsPerRow);
          const countInRow = endBar - startBar;
          const firstExtra = 56;
          const baseW = (usableWidth - firstExtra) / Math.max(1, countInRow);
          let curX = leftPad;

          for (let m = startBar; m < endBar; m++) {
            const isFirstInRow = m === startBar;
            const isFirstOverall = m === 0;
            const barW = Math.floor(baseW + (isFirstInRow ? firstExtra : 0));
            const measure = measures[m];

            let trebleStave: Stave | null = null;
            let bassStave: Stave | null = null;

            if (clefMode === 'treble' || isGrand) {
              trebleStave = new Stave(curX, yTop, barW);
              if (isFirstInRow) {
                trebleStave.addClef('treble');
                if (keySig && keySig !== 'C') trebleStave.addKeySignature(keySig);
              }
              if (isFirstOverall && timeSig) {
                trebleStave.addTimeSignature(timeSig);
              }
              if (opts?.repeatType === 'repeat-both') {
                if (m === 0) trebleStave.setBegBarType(Barline.type.REPEAT_BEGIN);
                if (m === barsCount - 1) trebleStave.setEndBarType(Barline.type.REPEAT_END);
              } else if (opts?.repeatType === 'volta') {
                if (m === 0) {
                  trebleStave.setVoltaType(Volta.type.BEGIN_END, '1.', -8);
                } else {
                  trebleStave.setVoltaType(Volta.type.BEGIN_END, '2.', -8);
                }
              }
              if (opts?.roadmapLabel && m === barsCount - 1) {
                trebleStave.setText(opts.roadmapLabel);
              }
              trebleStave.setContext(ctx).draw();
              stavesGeo.push({
                clef: 'treble',
                x: curX,
                width: barW,
                yTopLine: trebleStave.getYForLine(0),
                lineSpacing: trebleStave.getSpacingBetweenLines(),
                noteStartX: trebleStave.getNoteStartX(),
                noteEndX: trebleStave.getNoteEndX(),
              });
            }

            if (clefMode === 'bass' || isGrand) {
              const bassY = isGrand ? yBass : yTop;
              bassStave = new Stave(curX, bassY, barW);
              if (isFirstInRow) {
                bassStave.addClef('bass');
                if (keySig && keySig !== 'C') bassStave.addKeySignature(keySig);
              }
              if (isFirstOverall && timeSig) {
                bassStave.addTimeSignature(timeSig);
              }
              bassStave.setContext(ctx).draw();
              stavesGeo.push({
                clef: 'bass',
                x: curX,
                width: barW,
                yTopLine: bassStave.getYForLine(0),
                lineSpacing: bassStave.getSpacingBetweenLines(),
                noteStartX: bassStave.getNoteStartX(),
                noteEndX: bassStave.getNoteEndX(),
              });
            }

            if (isGrand && trebleStave && bassStave && isFirstInRow) {
              new StaveConnector(trebleStave, bassStave)
                .setType(StaveConnector.type.BRACE)
                .setContext(ctx)
                .draw();
              new StaveConnector(trebleStave, bassStave)
                .setType(StaveConnector.type.SINGLE_LEFT)
                .setContext(ctx)
                .draw();
            }
            if (isGrand && trebleStave && bassStave && m === endBar - 1) {
              new StaveConnector(trebleStave, bassStave)
                .setType(StaveConnector.type.SINGLE_RIGHT)
                .setContext(ctx)
                .draw();
            }

            const firstNoteStart = (trebleStave ?? bassStave)?.getNoteStartX() ?? curX + 40;
            measureBoxes.push({
              measureIndex: m,
              x: isFirstInRow ? Math.max(curX + 44, firstNoteStart - 8) : curX + 2,
              y: yTop - 16,
              width: isFirstInRow
                ? Math.max(60, curX + barW - Math.max(curX + 44, firstNoteStart - 8) - 2)
                : barW - 4,
              height: isGrand ? 225 : 120,
            });

            const trebleVexNotes: Array<StaveNote | GhostNote> = [];
            const bassVexNotes: Array<StaveNote | GhostNote> = [];
            const trebleGlobalIndices: number[] = [];

            if (trebleStave) {
              if (measure.trebleEvents.length > 0) {
                for (let idx = 0; idx < measure.trebleEvents.length; idx++) {
                  const ev = measure.trebleEvents[idx];
                  const gIdx = globalNoteCounter++;
                  trebleGlobalIndices.push(gIdx);
                  const noteColor =
                    opts?.highlightMap?.get(gIdx) ??
                    (revealErrorNoteIndex === gIdx
                      ? colors.wrong
                      : highlightedNoteIndex === gIdx
                        ? colors.active
                        : colors.ink);
                  trebleVexNotes.push(
                    buildVexStaveNote([ev], 'treble', noteColor, {
                      notationSystem,
                      hideChordSymbols: opts?.hideChords,
                    }),
                  );
                }
              } else {
                trebleVexNotes.push(new GhostNote({ keys: ['b/4'], duration: 'w' }));
              }
            }

            if (bassStave) {
              if (measure.bassEvents.length > 0) {
                for (let idx = 0; idx < measure.bassEvents.length; idx++) {
                  const ev = measure.bassEvents[idx];
                  const gIdx =
                    trebleStave && measure.trebleEvents.length > 0
                      ? -1
                      : globalNoteCounter++;
                  const noteColor =
                    (gIdx >= 0 && opts?.highlightMap?.get(gIdx)) ||
                    (gIdx >= 0 && revealErrorNoteIndex === gIdx
                      ? colors.wrong
                      : gIdx >= 0 && highlightedNoteIndex === gIdx
                        ? colors.active
                        : colors.ink);
                  bassVexNotes.push(
                    buildVexStaveNote([ev], 'bass', noteColor, {
                      notationSystem,
                      hideChordSymbols: true,
                    }),
                  );
                }
              } else {
                bassVexNotes.push(new GhostNote({ keys: ['d/3'], duration: 'w' }));
              }
            }

            const voices: Voice[] = [];
            const formatter = new Formatter();
            const trebleVoice =
              trebleStave && trebleVexNotes.length > 0
                ? new Voice({ numBeats: 4, beatValue: 4 }).setMode(Voice.Mode.SOFT)
                : null;
            if (trebleVoice) {
              trebleVoice.addTickables(trebleVexNotes);
              if (keySig) Accidental.applyAccidentals([trebleVoice], keySig);
              voices.push(trebleVoice);
            }

            const bassVoice =
              bassStave && bassVexNotes.length > 0
                ? new Voice({ numBeats: 4, beatValue: 4 }).setMode(Voice.Mode.SOFT)
                : null;
            if (bassVoice) {
              bassVoice.addTickables(bassVexNotes);
              if (keySig) Accidental.applyAccidentals([bassVoice], keySig);
              voices.push(bassVoice);
            }

            if (voices.length > 0) {
              voices.forEach((v) => formatter.joinVoices([v]));
              const refStave = trebleStave ?? bassStave!;
              const fmtWidth = Math.max(
                80,
                barW - (refStave.getNoteStartX() - curX) - 16,
              );
              formatter.format(voices, fmtWidth);

              if (trebleVoice && trebleStave) {
                const beamable = trebleVexNotes.filter(
                  (n): n is StaveNote => n instanceof StaveNote,
                );
                const beams = Beam.generateBeams(beamable);
                trebleVoice.draw(ctx, trebleStave);
                beams.forEach((b) => b.setContext(ctx).draw());

                if (opts?.allowNoteClick) {
                  trebleVexNotes.forEach((sn, idx) => {
                    const gIdx = trebleGlobalIndices[idx];
                    if (gIdx === undefined) return;
                    const bb = sn.getBoundingBox();
                    if (bb) {
                      noteHitboxes.push({
                        index: gIdx,
                        measureIndex: m,
                        x: bb.getX() - 6,
                        y: bb.getY() - 8,
                        width: Math.max(24, bb.getW() + 12),
                        height: Math.max(36, bb.getH() + 16),
                        spelled: measure.trebleEvents[idx]?.spelled ?? '',
                      });
                    }
                  });
                }
              }

              if (bassVoice && bassStave) {
                const beamable = bassVexNotes.filter(
                  (n): n is StaveNote => n instanceof StaveNote,
                );
                const beams = Beam.generateBeams(beamable);
                bassVoice.draw(ctx, bassStave);
                beams.forEach((b) => b.setContext(ctx).draw());

                if (opts?.allowNoteClick && (!trebleStave || measure.trebleEvents.length === 0)) {
                  bassVexNotes.forEach((sn, idx) => {
                    const bb = sn.getBoundingBox();
                    if (bb) {
                      noteHitboxes.push({
                        index: m * 4 + idx,
                        measureIndex: m,
                        x: bb.getX() - 6,
                        y: bb.getY() - 8,
                        width: Math.max(24, bb.getW() + 12),
                        height: Math.max(36, bb.getH() + 16),
                        spelled: measure.bassEvents[idx]?.spelled ?? '',
                      });
                    }
                  });
                }
              }
            }

            curX += barW;
          }
        }

        return totalHeight;
      };

      let finalHeight = 220;

      // 1. STAFF CONSTRUCTION (all 5 Category B modules + Dictation Staff mode)
      if (isConstructMode || (prompt.moduleId === 'ear-dictation' && hideTargetNotes && placedNotes.length >= 0 && onGeometryReadyRef.current)) {
        const singleClef = prompt.singleClef;
        finalHeight = 215;
        renderer.resize(width, finalHeight);

        const staveWidth = Math.min(usableWidth, 700);
        const startX = leftPad + Math.max(0, (usableWidth - staveWidth) / 2);
        const staveY = 58;

        const stave = new Stave(startX, staveY, staveWidth);
        stave.addClef(singleClef);
        if (prompt.generatorKind !== 'keySignature' && prompt.keySignature && prompt.keySignature !== 'C') {
          stave.addKeySignature(prompt.keySignature);
        }
        stave.setContext(ctx).draw();

        stavesGeo.push({
          clef: singleClef,
          x: startX,
          width: staveWidth,
          yTopLine: stave.getYForLine(0),
          lineSpacing: stave.getSpacingBetweenLines(),
          noteStartX: stave.getNoteStartX(),
          noteEndX: stave.getNoteEndX(),
        });

        // Build notes to show on stave (locked anchor + user placed notes)
        if (prompt.generatorKind === 'keySignature') {
          // Render placed key-signature accidentals sequentially right after clef
          if (placedNotes.length > 0) {
            const notesToDraw = placedNotes.map((p) => {
              const sn = new StaveNote({
                keys: [spelledToVexKey(`${p.letter}${p.octave}`)],
                duration: 'q',
                clef: singleClef,
              });
              if (p.acc) {
                sn.addModifier(new Accidental(p.acc), 0);
              }
              sn.setStyle({
                fillStyle:
                  feedbackTone === 'correct'
                    ? colors.correct
                    : feedbackTone === 'wrong'
                      ? colors.wrong
                      : colors.active,
                strokeStyle: 'transparent',
              });
              return sn;
            });
            const voice = new Voice({ numBeats: placedNotes.length, beatValue: 4 }).setMode(Voice.Mode.SOFT);
            voice.addTickables(notesToDraw);
            new Formatter().joinVoices([voice]).format([voice], Math.max(120, placedNotes.length * 28));
            voice.draw(ctx, stave);
          }
        } else {
          const drawSpecs: Array<{ spelled: string; color: string; acc?: string }> = [];

          if (prompt.generatorKind === 'interval') {
            drawSpecs.push({
              spelled: prompt.anchorNote.spelled,
              color: colors.ink,
            });
          }

          if (prompt.generatorKind === 'chord' && placedNotes.length > 0) {
            // Vertical chord stack
            const sorted = [...placedNotes].sort((a, b) => a.midi - b.midi);
            const sn = new StaveNote({
              keys: sorted.map((p) => spelledToVexKey(p.spelled)),
              duration: 'w',
              clef: singleClef,
            });
            sorted.forEach((p, idx) => {
              if (p.acc) sn.addModifier(new Accidental(p.acc), idx);
            });
            sn.setStyle({
              fillStyle: toneToColor(feedbackTone, true, colors),
              strokeStyle: toneToColor(feedbackTone, true, colors),
            });
            const voice = new Voice({ numBeats: 4, beatValue: 4 }).setMode(Voice.Mode.SOFT);
            voice.addTickables([sn]);
            new Formatter().joinVoices([voice]).format([voice], Math.min(200, staveWidth - 110));
            voice.draw(ctx, stave);
          } else {
            for (const p of placedNotes) {
              drawSpecs.push({
                spelled: p.spelled,
                acc: p.acc,
                color: toneToColor(feedbackTone, true, colors),
              });
            }

            if (drawSpecs.length > 0) {
              const vexNotes = drawSpecs.map((d) => {
                const sn = new StaveNote({
                  keys: [spelledToVexKey(d.spelled)],
                  duration: 'q',
                  clef: singleClef,
                  autoStem: true,
                });
                if (d.acc) sn.addModifier(new Accidental(d.acc), 0);
                sn.setStyle({ fillStyle: d.color, strokeStyle: d.color });
                return sn;
              });
              const voice = new Voice({ numBeats: vexNotes.length, beatValue: 4 }).setMode(Voice.Mode.SOFT);
              voice.addTickables(vexNotes);
              if (prompt.generatorKind === 'interval' && prompt.keySignature) {
                // Ensure anchor note shows its accidental if any
                const anchorParsed = drawSpecs[0].spelled;
                const matchAcc = anchorParsed.match(/^[A-Ga-g](##|bb|#|b)/);
                if (matchAcc) {
                  vexNotes[0].addModifier(new Accidental(matchAcc[1]), 0);
                }
              }
              new Formatter()
                .joinVoices([voice])
                .format([voice], Math.max(120, stave.getNoteEndX() - stave.getNoteStartX() - 24));
              voice.draw(ctx, stave);
            }
          }
        }
      } else if (isRhythmTap) {
        // 2. RHYTHM TAPPER (1-hand or 2-hand F+J percussion/rhythm staff)
        const barsCount = prompt.barsCount;
        const isTwoHand = prompt.twoHandMode;
        const rowH = isTwoHand ? 225 : 145;
        finalHeight = 36 + rowH + 18;
        renderer.resize(width, finalHeight);

        const firstExtra = 46;
        const barW = Math.floor((usableWidth - firstExtra) / barsCount);
        let curX = leftPad;

        for (let b = 0; b < barsCount; b++) {
          const w = barW + (b === 0 ? firstExtra : 0);
          const yRh = 46;
          const yLh = 148;

          const rhStave = new Stave(curX, yRh, w);
          if (b === 0) {
            rhStave.addClef('percussion').addTimeSignature(prompt.timeSignature);
          }
          rhStave.setContext(ctx).draw();

          let lhStave: Stave | null = null;
          if (isTwoHand) {
            lhStave = new Stave(curX, yLh, w);
            if (b === 0) {
              lhStave.addClef('percussion').addTimeSignature(prompt.timeSignature);
            }
            lhStave.setContext(ctx).draw();
            if (b === 0) {
              new StaveConnector(rhStave, lhStave)
                .setType(StaveConnector.type.BRACE)
                .setContext(ctx)
                .draw();
              new StaveConnector(rhStave, lhStave)
                .setType(StaveConnector.type.SINGLE_LEFT)
                .setContext(ctx)
                .draw();
            }
            if (b === barsCount - 1) {
              new StaveConnector(rhStave, lhStave)
                .setType(StaveConnector.type.SINGLE_RIGHT)
                .setContext(ctx)
                .draw();
            }
          }

          const renderHandLine = (
            stave: Stave,
            handFilter: 'any' | 'rh' | 'lh',
          ) => {
            const evs = prompt.events.filter(
              (e) => e.barIndex === b && e.hand === handFilter,
            );
            if (evs.length === 0) return;

            const vexNotes: StaveNote[] = [];
            const tupletGroups: StaveNote[][] = [];
            let curTuplet: StaveNote[] = [];
            const tiePairs: Array<[StaveNote, StaveNote]> = [];

            evs.forEach((ev, idx) => {
              const color =
                ev.index === stepIndex
                  ? colors.active
                  : ev.index < stepIndex
                    ? colors.muted
                    : colors.ink;
              const durStr = ev.isRest
                ? `${baseDuration(ev.duration)}r`
                : baseDuration(ev.duration);
              const sn = new StaveNote({
                keys: [ev.isRest ? 'b/4' : 'b/4'],
                duration: durStr,
                clef: 'treble',
                stemDirection: 1,
              });
              if (isDotted(ev.duration)) {
                Dot.buildAndAttach([sn], { all: true });
              }
              sn.setStyle({ fillStyle: color, strokeStyle: color });
              vexNotes.push(sn);

              if (ev.tuplet === 3) {
                curTuplet.push(sn);
                if (curTuplet.length === 3) {
                  tupletGroups.push(curTuplet);
                  curTuplet = [];
                }
              }

              if (ev.isTiedContinuation && idx > 0) {
                tiePairs.push([vexNotes[idx - 1], sn]);
              }
            });

            const voice = new Voice({ numBeats: 4, beatValue: 4 }).setMode(
              Voice.Mode.SOFT,
            );
            voice.addTickables(vexNotes);
            const tuplets = tupletGroups.map((grp) => new Tuplet(grp));
            const beams = Beam.generateBeams(
              vexNotes.filter((_, i) => !evs[i].isRest),
            );
            new Formatter()
              .joinVoices([voice])
              .format([voice], Math.max(90, w - (stave.getNoteStartX() - curX) - 18));
            voice.draw(ctx, stave);
            beams.forEach((bm) => bm.setContext(ctx).draw());
            tuplets.forEach((tp) => tp.setContext(ctx).draw());
            tiePairs.forEach(([firstNote, lastNote]) =>
              new StaveTie({
                firstNote,
                lastNote,
                firstIndexes: [0],
                lastIndexes: [0],
              })
                .setContext(ctx)
                .draw(),
            );
          };

          renderHandLine(rhStave, isTwoHand ? 'rh' : 'any');
          if (lhStave) {
            renderHandLine(lhStave, 'lh');
          }
          curX += w;
        }
      } else if (prompt.generatorKind === 'rhythm') {
        // 3. TIME SIGNATURE & BAR COMPLETION
        finalHeight = 190;
        renderer.resize(width, finalHeight);
        const staveW = Math.min(usableWidth, 560);
        const sx = leftPad + Math.max(0, (usableWidth - staveW) / 2);
        const stave = new Stave(sx, 50, staveW);
        stave.addClef('treble');
        if (prompt.subkind === 'bar-completion') {
          stave.addTimeSignature(prompt.timeSignature);
        }
        stave.setContext(ctx).draw();

        const vexNotes = prompt.events.map((ev) => {
          const sn = new StaveNote({
            keys: ['b/4'],
            duration: ev.isRest
              ? `${baseDuration(ev.duration)}r`
              : baseDuration(ev.duration),
            clef: 'treble',
            stemDirection: 1,
          });
          if (isDotted(ev.duration)) Dot.buildAndAttach([sn], { all: true });
          sn.setStyle({ fillStyle: colors.ink, strokeStyle: colors.ink });
          return sn;
        });

        if (prompt.subkind === 'bar-completion') {
          const ghost = new StaveNote({
            keys: ['b/4'],
            duration: 'qr',
            clef: 'treble',
          });
          ghost.setStyle({ fillStyle: colors.active, strokeStyle: colors.active });
          ghost.addModifier(
            new Annotation('?').setFont('Inter', 14, '700'),
            0,
          );
          vexNotes.push(ghost);
        }

        const voice = new Voice({
          numBeats: prompt.beatsPerBar,
          beatValue: prompt.beatValue,
        }).setMode(Voice.Mode.SOFT);
        voice.addTickables(vexNotes);
        const beams = Beam.generateBeams(vexNotes.filter((n) => !n.isRest()));
        new Formatter()
          .joinVoices([voice])
          .format([voice], Math.max(120, staveW - 110));
        voice.draw(ctx, stave);
        beams.forEach((bm) => bm.setContext(ctx).draw());
      } else if (prompt.generatorKind === 'accidentalPassage') {
        // 4. ACCIDENTAL CARRY-OVER DRILL (explicit accidentals from state machine)
        finalHeight = 195;
        renderer.resize(width, finalHeight);
        const bars = 2;
        const firstExtra = 48;
        const barW = Math.floor((usableWidth - firstExtra) / bars);
        let curX = leftPad;
        let globalIdx = 0;

        for (let b = 0; b < bars; b++) {
          const w = barW + (b === 0 ? firstExtra : 0);
          const stave = new Stave(curX, 52, w);
          if (b === 0) {
            stave.addClef(prompt.singleClef);
            if (prompt.keySignature !== 'C') {
              stave.addKeySignature(prompt.keySignature);
            }
            stave.addTimeSignature(prompt.timeSignature);
          }
          stave.setContext(ctx).draw();

          const barNotes = prompt.notes.filter((n) => n.barIndex === b);
          const vexNotes = barNotes.map((n) => {
            const isTarget = globalIdx === prompt.targetIndex;
            const color = isTarget
              ? toneToColor(feedbackTone, true, colors)
              : colors.ink;
            // Use written pitch + explicit displayedAccidental from accidentalStateMachine
            const sn = new StaveNote({
              keys: [spelledToVexKey(n.writtenSpelled)],
              duration: 'q',
              clef: prompt.singleClef,
              autoStem: true,
            });
            if (n.displayedAccidental) {
              sn.addModifier(new Accidental(n.displayedAccidental), 0);
            }
            if (isTarget) {
              sn.addModifier(
                new Annotation('▲').setVerticalJustification(
                  Annotation.VerticalJustify.BOTTOM,
                ),
                0,
              );
            }
            sn.setStyle({ fillStyle: color, strokeStyle: color });
            globalIdx++;
            return sn;
          });

          const voice = new Voice({ numBeats: 4, beatValue: 4 }).setMode(
            Voice.Mode.SOFT,
          );
          voice.addTickables(vexNotes);
          new Formatter()
            .joinVoices([voice])
            .format([voice], Math.max(100, w - (stave.getNoteStartX() - curX) - 18));
          voice.draw(ctx, stave);
          curX += w;
        }
      } else if (prompt.generatorKind === 'brokenChord') {
        // 5. BROKEN CHORDS & LH PATTERNS
        finalHeight = 195;
        renderer.resize(width, finalHeight);
        const staveW = Math.min(usableWidth, 560);
        const sx = leftPad + Math.max(0, (usableWidth - staveW) / 2);
        const stave = new Stave(sx, 50, staveW);
        stave.addClef(prompt.singleClef);
        stave.setContext(ctx).draw();

        const color = toneToColor(feedbackTone, feedbackTone !== 'neutral', colors);
        const vexNotes = prompt.figureNotes.map((ev) =>
          buildVexStaveNote([ev], prompt.singleClef, color),
        );
        const voice = new Voice({ numBeats: 4, beatValue: 4 }).setMode(
          Voice.Mode.SOFT,
        );
        voice.addTickables(vexNotes);
        Accidental.applyAccidentals([voice], 'C');
        const beams = Beam.generateBeams(vexNotes);
        new Formatter()
          .joinVoices([voice])
          .format([voice], Math.max(120, staveW - 100));
        voice.draw(ctx, stave);
        beams.forEach((bm) => bm.setContext(ctx).draw());
      } else if (prompt.generatorKind === 'progression') {
        // 6. PROGRESSIONS, CADENCES, MELODY-TO-CHORD & LEAD SHEET
        const isLeadSheet = prompt.subkind === 'lead-sheet';
        const measures: SightReadingMeasure[] = prompt.steps.map((s) => ({
          measureIndex: s.barIndex,
          trebleEvents: s.melodyNotes,
          bassEvents: isLeadSheet
            ? []
            : [
                {
                  midi: s.closestInversionMidis[0] ?? 48,
                  spelled: s.closestInversionSpelled[0] ?? 'C3',
                  clef: 'bass',
                  duration: 'w',
                },
              ],
        }));

        const highlightMap = new Map<number, string>();
        let cursor = 0;
        prompt.steps.forEach((s, idx) => {
          s.melodyNotes.forEach(() => {
            if (idx === stepIndex) {
              highlightMap.set(cursor, toneToColor(feedbackTone, true, colors));
            } else if (idx < stepIndex) {
              highlightMap.set(cursor, colors.correct);
            }
            cursor++;
          });
        });

        finalHeight = renderMeasuresPassage(
          measures,
          isLeadSheet ? 'treble' : 'grand',
          prompt.timeSignature,
          prompt.keySignature,
          {
            highlightMap,
            hideChords:
              prompt.subkind === 'cadence' && feedbackTone === 'neutral' && !showHint,
          },
        );
      } else if (prompt.generatorKind === 'sightReadingPassage') {
        // 7. SIGHT READING FLOW, SPOT THE MISTAKE, MELODY DICTATION
        if (hideTargetNotes) {
          finalHeight = 185;
          renderer.resize(width, finalHeight);
          const staveW = Math.min(usableWidth, 560);
          const sx = leftPad + Math.max(0, (usableWidth - staveW) / 2);
          const stave = new Stave(sx, 50, staveW);
          stave.addClef(prompt.singleClef);
          if (prompt.keySignature !== 'C') {
            stave.addKeySignature(prompt.keySignature);
          }
          stave.setContext(ctx).draw();
        } else {
          const highlightMap = new Map<number, string>();
          if (prompt.subkind === 'flow') {
            const activeStep = prompt.steps[stepIndex];
            prompt.steps.forEach((_, idx) => {
              if (idx < stepIndex) {
                highlightMap.set(idx, colors.correct);
              } else if (activeStep && idx === stepIndex) {
                highlightMap.set(idx, toneToColor(feedbackTone, true, colors));
              }
            });
          }
          finalHeight = renderMeasuresPassage(
            prompt.measures,
            prompt.clef === 'grand' ? 'grand' : prompt.singleClef,
            prompt.timeSignature,
            prompt.keySignature,
            {
              highlightMap,
              allowNoteClick: prompt.subkind === 'spot-mistake',
            },
          );
        }
      } else if (prompt.generatorKind === 'marking') {
        // 8. MARKINGS & SCORE ROADMAPS
        finalHeight = renderMeasuresPassage(
          prompt.measures,
          'treble',
          '4/4',
          'C',
          {
            roadmapLabel: prompt.roadmapLabel,
            repeatType: prompt.repeatType,
          },
        );
      } else {
        // 9. SINGLE-STAFF / GRAND-STAFF IDENTIFY (Note, KeySig, Scale, Interval, Chord, Diatonic)
        const isGrand =
          prompt.clef === 'grand' && prompt.generatorKind !== 'keySignature';
        finalHeight = isGrand ? 280 : 200;
        renderer.resize(width, finalHeight);

        const staveWidth = Math.min(usableWidth, 560);
        const startX = leftPad + Math.max(0, (usableWidth - staveWidth) / 2);
        const yTop = isGrand ? 40 : 48;
        const yBass = yTop + 108;

        let trebleStave: Stave | null = null;
        let bassStave: Stave | null = null;

        if (isGrand || prompt.singleClef === 'treble') {
          trebleStave = new Stave(startX, yTop, staveWidth);
          trebleStave.addClef('treble');
          if (prompt.keySignature && prompt.keySignature !== 'C') {
            trebleStave.addKeySignature(prompt.keySignature);
          }
          trebleStave.setContext(ctx).draw();
          stavesGeo.push({
            clef: 'treble',
            x: startX,
            width: staveWidth,
            yTopLine: trebleStave.getYForLine(0),
            lineSpacing: trebleStave.getSpacingBetweenLines(),
            noteStartX: trebleStave.getNoteStartX(),
            noteEndX: trebleStave.getNoteEndX(),
          });
        }

        if (isGrand || prompt.singleClef === 'bass') {
          bassStave = new Stave(startX, isGrand ? yBass : yTop, staveWidth);
          bassStave.addClef('bass');
          if (prompt.keySignature && prompt.keySignature !== 'C') {
            bassStave.addKeySignature(prompt.keySignature);
          }
          bassStave.setContext(ctx).draw();
          stavesGeo.push({
            clef: 'bass',
            x: startX,
            width: staveWidth,
            yTopLine: bassStave.getYForLine(0),
            lineSpacing: bassStave.getSpacingBetweenLines(),
            noteStartX: bassStave.getNoteStartX(),
            noteEndX: bassStave.getNoteEndX(),
          });
        }

        if (isGrand && trebleStave && bassStave) {
          new StaveConnector(trebleStave, bassStave)
            .setType(StaveConnector.type.BRACE)
            .setContext(ctx)
            .draw();
          new StaveConnector(trebleStave, bassStave)
            .setType(StaveConnector.type.SINGLE_LEFT)
            .setContext(ctx)
            .draw();
          new StaveConnector(trebleStave, bassStave)
            .setType(StaveConnector.type.SINGLE_RIGHT)
            .setContext(ctx)
            .draw();
        }

        if (landmarkHelper && prompt.generatorKind === 'note') {
          const xEnd = startX + staveWidth;
          if (trebleStave) {
            nextLandmarks.push(
              { y: trebleStave.getYForLine(3), label: 'G4 (Treble G)', xStart: startX, xEnd },
              { y: trebleStave.getYForLine(5), label: 'C4 (Middle C)', xStart: startX, xEnd },
            );
          }
          if (bassStave) {
            nextLandmarks.push(
              { y: bassStave.getYForLine(1), label: 'F3 (Bass F)', xStart: startX, xEnd },
              { y: bassStave.getYForLine(-1), label: 'C4 (Middle C)', xStart: startX, xEnd },
            );
          }
        }

        if (!hideTargetNotes && prompt.generatorKind !== 'keySignature') {
          const noteColor = toneToColor(feedbackTone, feedbackTone !== 'neutral', colors);

          let eventsToDraw: NoteEvent[] = [];
          let sequential = false;

          if (prompt.generatorKind === 'note') {
            eventsToDraw = [
              {
                midi: prompt.targetMidi,
                spelled: prompt.targetSpelled,
                clef: prompt.singleClef,
                duration: 'w',
              },
            ];
          } else if (prompt.generatorKind === 'interval') {
            eventsToDraw = prompt.notes;
            sequential = prompt.mode === 'melodic';
          } else if (prompt.generatorKind === 'scale') {
            eventsToDraw = prompt.notes;
            sequential = true;
          } else if (prompt.generatorKind === 'chord' || prompt.generatorKind === 'diatonicHarmony') {
            eventsToDraw = prompt.notes;
            sequential = false;
          }

          const targetStave =
            prompt.singleClef === 'treble'
              ? trebleStave ?? bassStave!
              : bassStave ?? trebleStave!;
          const otherStave =
            targetStave === trebleStave ? bassStave : trebleStave;

          if (eventsToDraw.length > 0) {
            const vexNotes = sequential
              ? eventsToDraw.map((ev) =>
                  buildVexStaveNote([ev], prompt.singleClef, noteColor),
                )
              : [buildVexStaveNote(eventsToDraw, prompt.singleClef, noteColor)];

            const voice = new Voice({
              numBeats: vexNotes.length,
              beatValue: sequential ? 4 : 1,
            }).setMode(Voice.Mode.SOFT);
            voice.addTickables(vexNotes);
            Accidental.applyAccidentals([voice], prompt.keySignature || 'C');

            const voices: Voice[] = [voice];
            if (otherStave) {
              const ghostVoice = new Voice({
                numBeats: vexNotes.length,
                beatValue: sequential ? 4 : 1,
              }).setMode(Voice.Mode.SOFT);
              ghostVoice.addTickables([
                new GhostNote({
                  keys: [otherStave === trebleStave ? 'b/4' : 'd/3'],
                  duration: 'w',
                }),
              ]);
              voices.push(ghostVoice);
            }

            const fmt = new Formatter();
            voices.forEach((v) => fmt.joinVoices([v]));
            const fmtW = Math.max(
              100,
              staveWidth - (targetStave.getNoteStartX() - startX) - 24,
            );
            fmt.format(voices, fmtW);
            voice.draw(ctx, targetStave);
          }
        }
      }

      const nextGeo: VexScoreGeometry = {
        width,
        height: finalHeight,
        staves: stavesGeo,
        noteHitboxes,
        measureBoxes,
      };
      setGeo(nextGeo);
      setLandmarkOverlays(nextLandmarks);
      onGeometryReadyRef.current?.(nextGeo);
    };

    void renderScore();

    return () => {
      cancelled = true;
    };
  }, [
    prompt,
    width,
    staffTheme,
    notationSystem,
    stepIndex,
    feedbackTone,
    landmarkHelper,
    showHint,
    placedNotes,
    hideTargetNotes,
    highlightedNoteIndex,
    revealErrorNoteIndex,
  ]);

  const colors = getActiveColors(staffTheme);

  return (
    <div
      ref={wrapperRef}
      data-testid="vex-score-wrapper"
      data-staff-theme={staffTheme}
      className={`relative w-full overflow-hidden rounded-2xl border transition-colors ${
        staffTheme === 'dark'
          ? 'border-[#232933] bg-[#12161E]'
          : 'border-[#E5DEC9] bg-[#FAF7F0] shadow-inner'
      }`}
    >
      <div
        ref={containerRef}
        className="w-full"
        style={{ minHeight: geo.height }}
      />

      {/* Landmark Helper lines */}
      {landmarkOverlays.length > 0 && (
        <svg
          className="pointer-events-none absolute inset-0"
          width={geo.width}
          height={geo.height}
          viewBox={`0 0 ${geo.width} ${geo.height}`}
        >
          {landmarkOverlays.map((lm, i) => (
            <g key={`${lm.label}-${i}`}>
              <line
                x1={lm.xStart + 36}
                x2={lm.xEnd}
                y1={lm.y}
                y2={lm.y}
                stroke={colors.landmark}
                strokeWidth={1.5}
                strokeDasharray="4 4"
              />
              <text
                x={lm.xEnd + 6}
                y={lm.y + 3}
                fontSize={10}
                fontWeight={600}
                fill={colors.landmarkText}
              >
                {lm.label}
              </text>
            </g>
          ))}
        </svg>
      )}

      {/* Disappearing Bar Look-Ahead Blur Overlays */}
      {disappearingBar && blurredUpToMeasure >= 0 && (
        <div className="pointer-events-none absolute inset-0">
          {geo.measureBoxes
            .filter((mb) => mb.measureIndex <= blurredUpToMeasure)
            .map((mb) => (
              <div
                key={`blur-bar-${mb.measureIndex}`}
                data-testid={`disappearing-bar-${mb.measureIndex}`}
                className="bar-disappear-blur absolute rounded-lg backdrop-blur-[5px]"
                style={{
                  left: mb.x,
                  top: Math.max(0, mb.y),
                  width: mb.width,
                  height: mb.height,
                  backgroundColor:
                    staffTheme === 'dark'
                      ? 'rgba(18, 22, 30, 0.84)'
                      : 'rgba(250, 247, 240, 0.86)',
                }}
              />
            ))}
        </div>
      )}

      {/* Interactive Note Hitboxes (Spot the Mistake) */}
      {onNoteClick && geo.noteHitboxes.length > 0 && (
        <div className="absolute inset-0">
          {geo.noteHitboxes.map((hb) => (
            <button
              key={`note-hit-${hb.index}`}
              type="button"
              data-testid={`note-hitbox-${hb.index}`}
              aria-label={`Select note ${hb.index + 1} (${hb.spelled})`}
              onClick={() => onNoteClick(hb.index)}
              style={{
                left: hb.x,
                top: hb.y,
                width: hb.width,
                height: hb.height,
              }}
              className={`absolute rounded-lg border-2 transition ${
                revealErrorNoteIndex === hb.index
                  ? 'border-rose-500 bg-rose-500/20'
                  : highlightedNoteIndex === hb.index
                    ? 'border-amber-500 bg-amber-500/15'
                    : 'border-transparent hover:border-cyan-500/70 hover:bg-cyan-500/10'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
