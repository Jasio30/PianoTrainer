# PianoTrainer

A local-first, zero-backend web application for learning piano sight-reading, music theory, harmony, rhythm, and ear training—built for desktop and tablet practice with zero login, zero cloud audio dependencies, and full support for playing without a physical MIDI controller.

---

## Key Highlights

- **27 Composable Practice Modules** organized into 6 color-coded categories on a distraction-free Dark Studio Hub (`#0B0D10` / `#14181F` / `#232933`).
- **Mix & Match Custom Session Builder:** Combine any subset of the 27 modules into a custom playlist and tune clef, key signature (`0–7` sharps/flats), octave range, ledger-line depth, accidentals, chord inversions, hand separation, pacing (`Wait` vs. `Tempo`), BPM, and input source.
- **High-Contrast VexFlow v5 Engraving:** Crisp SVG notation with a live **Paper (`#FAF7F0`) ↔ Inverted Dark (`#12161E`)** toggle, Treble/Bass/Grand Staff, beamed rhythms, ties, triplets, chord symbols, dynamics/articulations/ornaments/repeats, optional Landmark Helper (`F3`, `C4`, `G4`), and **Disappearing Bar Look-Ahead**.
- **Interactive Click-to-Write Staff Construction:** Pixel-aligned SVG overlay over VexFlow staves with hover ghost-notes, ledger lines, and an accidental toolbar (`♯`, `♭`, `♮`, `𝄪`, `𝄫`) enforcing strict enharmonic spelling (`A4` vs. `d5`) and ordered key-signature positions.
- **Zero-Cloud Local Audio:** `Tone.PolySynth` voices (`Studio Piano` & `Electric Piano`) routed through `Tone.Filter` and `Tone.Limiter` plus a sample-accurate `Tone.getTransport()` metronome—100% local, zero remote audio CDN fetches.
- **Global Notation & Adaptive Weak-Spot Analytics:** Switch note naming live between **English (`C D E F G A B`)**, **German / Polish (`C D E F G A H`)**, and **Solfège (`Do Re Mi Fa Sol La Si`)**, inspect a `C2–C6` staff pitch-range accuracy heatmap stored in `localStorage`, and launch a one-click **"Practice My Weak Spots"** session.

---

## Module Catalog (27 Modules / 6 Categories)

### 1. Staff Identification
1. **Note Identification** — Treble, bass, or grand staff with configurable octave span, ledger-line depth (`0–4`), key signature, accidentals, and Landmark Helper (`Bass F3`, `Middle C4`, `Treble G4`).
2. **Key Signature ID** — Identify Major and Relative Minor key signatures (`0–7` sharps/flats) with an optional interactive Circle of Fifths hint.
3. **Scale Identification** — Major, Natural/Harmonic/Melodic Minor, Major/Minor Pentatonic, and all 7 Church Modes.
4. **Interval Identification** — Melodic and harmonic intervals (`m2–P8` + compound intervals).
5. **Chord Identification** — 6 triads (`Maj`, `Min`, `Dim`, `Aug`, `Sus2`, `Sus4`) and 5 sevenths (`Maj7`, `Dom7`, `Min7`, `m7♭5`, `Dim7`) across Root, 1st, 2nd, and 3rd inversions.

### 2. Staff Construction
6. **Note Construction** — Place exact requested pitches onto staff lines, spaces, and ledger lines.
7. **Key Signature Construction** — Place sharps (`F-C-G-D-A-E-B`) or flats (`B-E-A-D-G-C-F`) in exact standard order and clef octaves.
8. **Interval Construction** — Place target intervals above or below a locked anchor note with strict enharmonic spelling (`F♯4` ≠ `G♭4`).
9. **Scale Construction** — Build an ascending 1-octave scale note-by-note on the staff.
10. **Chord Construction** — Stack triads and 7th chords vertically in specified inversions.

### 3. Keyboard & Topography
11. **Keyboard Note ID** — Identify highlighted white or black keys across octaves.
12. **Keyboard Reverse ID** — Read a staff note or pitch name and play the exact key on the piano.
13. **Keyboard Interval ID** — Identify interval quality and number from two lit keys.
14. **Keyboard Scale ID** — Recognize scale and church mode patterns illuminated on the keyboard.
15. **Keyboard Chord ID** — Identify chord root, quality, and inversion from highlighted keys.

### 4. Harmony & Chord Matching
16. **Diatonic Key Builder** — Identify or play `I–vii°` chords in major and natural/harmonic minor with Tonic / Subdominant / Dominant function tags.
17. **Progressions & Cadences** — Common progressions (`I–V–vi–IV`, `ii–V–I`, `I–vi–IV–V`, `I–IV–V–I`) and Authentic, Plagal, Half, and Deceptive cadences.
18. **Melody-to-Chord Matcher** — Harmonize treble melodies with left-hand chords guided by a **Voice-Leading Hint** engine showing the minimal-movement inversion and semitone delta.
19. **Lead Sheet ("Fake Book") Mode** — 4-bar treble melody with engraved chord symbols (`Cmaj7`, `Am7`, `Dm7`, `G7`) playable in RH, LH, or Both Hands.

### 5. Rhythm & Fluency
20. **Rhythm Tapper** — Tap `Space` (1-hand) or `F` + `J` (left/right hand independence) to a count-in metronome across whole, half, quarter, eighth, dotted notes, ties, rests, triplets, and syncopation with millisecond timing feedback.
21. **Accidental Carry-Over Drill** — 2-bar passages testing measure-long accidental persistence, courtesy naturals, octave independence, and barline resets.
22. **Time Sig & Bar Completion** — Identify simple vs. compound meters (`2/4`, `3/4`, `4/4`, `6/8`, `9/8`, `12/8`) from beaming or complete an incomplete measure.
23. **Broken Chords & LH Patterns** — Identify or play the underlying harmony from Alberti bass, waltz bass, and rolled arpeggio figures.
24. **Markings & Score Roadmaps** — Dynamics (`pp–ff`, `sfz`), articulations (staccato, tenuto, accent, fermata), ornaments (trill, mordent, turn), repeat endings (`1./2.`), `D.C. al Fine`, and `D.S. al Coda`.
25. **Sight-Reading Flow + Look-Ahead** — Procedural 4-to-8 bar musical phrases (`RH`, `LH`, `Both`) with Wait Mode, Tempo Flow Mode, and a toggleable **Disappearing Bar** overlay that fades bar `N` right after Beat 1 is played.

### 6. Ear Training & Audiation
26. **Spot the Mistake** — Hear a 2-bar phrase containing one intentional pitch or rhythm deviation (with normal and 75% slow playback) and click the errant notehead directly on the VexFlow staff.
27. **Melodic & Harmonic Dictation** — Listen to intervals, chord qualities, or 3–5 note melodies and respond via Multiple Choice, Play Back (Piano/QWERTY/MIDI/Mic), or Staff Construction.

---

## Input Modes (Works 100% Without MIDI)

All playable drills accept events through a single normalized `InputBus` (`src/engine/inputBus.ts`):

1. **Mouse & Automatic Chord-Toggle Mode:** Single-note prompts submit on click. During chord or harmonic-interval prompts in Mouse mode, **Chord-Toggle Mode** activates automatically so you can click keys to assemble a 3- or 4-note voicing and auto-submit on target count (or press `Space`/`Enter`).
2. **QWERTY Virtual Piano:**
   - **Lower octave:** `Z S X D C V G B H N J M`
   - **Upper octave:** `Q 2 W 3 E R 5 T 6 Y 7 U I`
   - **Octave shift:** `-` / `=` or `ArrowLeft` / `ArrowRight`
   - **Rhythm Tapper:** `Space` (1-hand) or `F` (LH) + `J` (RH)
3. **Silent Opt-In Web MIDI:** Feature-detected (`'requestMIDIAccess' in navigator`) and gated behind a manual **Connect MIDI** button inside the Settings Drawer—never auto-prompts or throws console errors in unsupported browsers. Includes device selector, ~80ms simultaneous chord-press tolerance (`ChordWindowAccumulator`), and **Octave-Exact vs. Pitch-Class** matching.
4. **Acoustic Piano Microphone Mode:** Requests raw audio (`echoCancellation: false`, `noiseSuppression: false`, `autoGainControl: false`), automatically mutes Tone.js synth playback to avoid feedback, uses a 4096-sample `AnalyserNode` with `pitchy` (McLeod Pitch Method) + onset debouncing for monophonic notes, and folds FFT bins into a 12-bin Chroma matcher for pitch-class chord verification with live HUD tuner/level meter telemetry.

---

## Tech Stack & Architecture

- **Frontend:** React 19, TypeScript (`strict: true`), Vite 8, Tailwind CSS v4, Zustand (`persist` to `localStorage`), Lucide React
- **Notation:** `vexflow` (`vexflow/bravura` SVG renderer)
- **Theory:** `tonal`
- **Audio & DSP:** `tone`, `pitchy`
- **Testing:** `vitest`

The codebase follows a composable **2-axis architecture** (`12 theory generators × 6 interaction views → 1 SessionRunner`):

```text
src/
├── engine/                     # 100% pure TypeScript (zero React, DOM, VexFlow, Tone, or Web APIs)
│   ├── generators/             # 12 tonal-backed generators + session playlist scheduler
│   ├── __tests__/              # Vitest unit suites + static zero-DOM architecture guard
│   ├── types.ts                # Discriminated DrillPrompt union & app domain types
│   ├── moduleCatalog.ts        # Declarative 6-category / 27-module registry
│   ├── inputBus.ts             # Normalized InputEvent pub/sub stream
│   ├── pitch.ts                # 15 key signatures (0–7 ♯/♭), landmarks & staff-line geometry
│   ├── notationFormat.ts       # English / German-Polish / Solfège formatters
│   ├── accidentalStateMachine.ts
│   ├── voiceLeading.ts         # Chord inversion builder & minimal-semitone solver
│   ├── chordWindow.ts          # ~80ms simultaneous chord-press accumulator
│   ├── evaluator.ts            # Enharmonic vs. strict spelling & rhythm evaluators
│   ├── chromaMatcher.ts        # 12-bin Chroma chord matcher & OnsetDebouncer
│   └── analytics.ts            # Multi-dimensional stats & Weak-Spot scheduler
├── audio/                      # Tone.js PolySynth + Limiter, Metronome, opt-in MIDI, Mic & QWERTY
├── store/                      # Zustand store persisted to localStorage
└── components/
    ├── hub/                    # Home Hub & miniature inline SVG module icons
    ├── builder/                # Mix & Match Custom Session Builder
    ├── notation/               # VexScore (VexFlow v5), StaffConstructOverlay & CircleOfFifths
    ├── piano/                  # Responsive 2–4 octave PianoKeyboard w/ Mouse Chord-Toggle
    ├── modes/                  # 6 reusable interaction views (StaffIdentify, StaffConstruct, ...)
    ├── session/                # Unified SessionRunner, PracticeDrawer, ChoicePad, RomanNumeralPad
    └── analytics/              # AnalyticsDashboard & C2–C6 Staff Pitch Heatmap
```

---

## Quick Start

```bash
npm install
npm run dev
```

### Available Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite development server |
| `npm test` | Run pure engine & architecture guard unit tests (`vitest run`) |
| `npm run typecheck` | Run TypeScript type checking (`tsc --noEmit`) |
| `npm run build` | Typecheck and build production bundle (`tsc -b && vite build`) |
| `npm run preview` | Preview the production build locally |

### Practice Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `1` – `4` | Select multiple-choice option |
| `Tab` | Toggle hint in practice view |
| `R` | Replay prompt audio |
| `Space` / `Enter` | Submit assembled chord in Mouse Chord-Toggle Mode |
| `Space` / `F` / `J` | Tap beat in Rhythm Tapper (1-hand / 2-hand) |
| `-` / `=` or `←` / `→` | Shift QWERTY piano base octave |
| `Esc` | Close active drawer or modal |
