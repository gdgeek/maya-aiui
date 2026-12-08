import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const eyeRoot = fileURLToPath(new URL('../', import.meta.url));
const workspaceRoot = path.dirname(eyeRoot);
const lock = JSON.parse(await readFile(path.join(eyeRoot, 'handoff-lock.json'), 'utf8'));
const problems = [];
let checked = 0;
for (const repo of lock.repositories) {
  const repoRoot = repo.name === 'glasses' ? eyeRoot : path.join(workspaceRoot, repo.directory);
  for (const file of repo.files) {
    try {
      const actual = createHash('sha256').update(await readFile(path.join(repoRoot, file.path))).digest('hex');
      if (actual !== file.sha256) problems.push(`${repo.directory}/${file.path}: changed`);
      checked++;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
      problems.push(`${repo.directory}/${file.path}: missing`);
    }
  }
}
if (problems.length) {
  console.error(problems.join('\n'));
  console.error('Snapshot differs. Local development after handoff can legitimately change these files.');
  process.exitCode = 1;
} else {
  console.log(`Handoff snapshot verified: ${checked} public files. Private configuration is excluded.`);
}
