import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sourceDir = path.join(rootDir, 'skills');
const targets = [
  path.join(rootDir, '.agents', 'skills'),
  path.join(rootDir, '.claude', 'skills'),
];

const skillFolders = fs
  .readdirSync(sourceDir, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

for (const targetRoot of targets) {
  fs.mkdirSync(targetRoot, { recursive: true });
  for (const skillName of skillFolders) {
    const src = path.join(sourceDir, skillName);
    const dest = path.join(targetRoot, skillName);
    fs.rmSync(dest, { recursive: true, force: true });
    fs.cpSync(src, dest, { recursive: true });
  }
}

console.log(`Sincronizadas ${skillFolders.join(', ')} en:\n- ${targets.join('\n- ')}`);
