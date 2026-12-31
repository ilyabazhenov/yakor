import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Все временные папки прогона лежат в одной общей, и после тестов её не остаётся. */
export default function tidy(): () => void {
  const was = process.env.TMPDIR;
  const dir = mkdtempSync(join(tmpdir(), 'yakor-run-'));
  process.env.TMPDIR = dir;
  return () => {
    if (was === undefined) delete process.env.TMPDIR;
    else process.env.TMPDIR = was;
    rmSync(dir, { recursive: true, force: true });
  };
}
