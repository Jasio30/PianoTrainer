import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const ENGINE_DIR = path.resolve(__dirname, '..');

function collectTsFiles(dir: string): string[] {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === '__tests__') continue;
      files.push(...collectTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      files.push(full);
    }
  }
  return files;
}

describe('Engine architectural purity guard', () => {
  it('contains zero React, VexFlow, Tone, Pitchy, Zustand, or browser DOM imports/globals', () => {
    const files = collectTsFiles(ENGINE_DIR);
    expect(files.length).toBeGreaterThan(10);

    const forbiddenImports = [
      /from\s+['"]react['"]/,
      /from\s+['"]react-dom['"]/,
      /from\s+['"]vexflow/,
      /from\s+['"]tone['"]/,
      /from\s+['"]pitchy['"]/,
      /from\s+['"]zustand/,
    ];

    const forbiddenDomTokens = [
      /\bwindow\./,
      /\bdocument\./,
      /\bnavigator\./,
      /\blocalStorage\b/,
      /\bAudioContext\b/,
      /\bHTMLElement\b/,
    ];

    for (const file of files) {
      const content = fs.readFileSync(file, 'utf8');
      for (const rx of forbiddenImports) {
        expect(content, `${path.basename(file)} matched ${rx}`).not.toMatch(rx);
      }
      for (const rx of forbiddenDomTokens) {
        expect(content, `${path.basename(file)} matched ${rx}`).not.toMatch(rx);
      }
    }
  });
});
