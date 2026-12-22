import { readdirSync, readFileSync } from 'node:fs';
import { checkBoundaries } from './boundaries.mjs';

const files = new Map();
for (const file of readdirSync('src', { recursive: true })) {
  if (!/\.(tsx?|css|json)$/.test(file)) continue;
  files.set(file.replaceAll('\\', '/'), readFileSync('src/' + file, 'utf8'));
}
checkBoundaries(files);
