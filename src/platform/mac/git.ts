import { existsSync } from 'node:fs';
import type { Run } from '../types.ts';

/** Git этого Mac или `null`. Без Command Line Tools `/usr/bin/git` открывает окно установки, поэтому сначала спрашиваем. */
export async function findGit(run: Run): Promise<string | null> {
  for (const p of ['/opt/homebrew/bin/git', '/usr/local/bin/git']) if (existsSync(p)) return p;
  return (await run('/usr/bin/xcode-select', ['-p'])).code === 0 ? '/usr/bin/git' : null;
}
