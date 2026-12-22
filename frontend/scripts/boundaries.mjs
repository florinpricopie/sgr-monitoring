import { posix as path } from 'node:path';
import { parseSync } from 'vite';

function imports(file, source) {
  const { program, errors } = parseSync(file, source);
  if (errors.length) throw new Error(`Cannot parse ${file}: ${errors[0].message}`);
  const result = new Set();
  function visit(node) {
    if (!node || typeof node !== 'object') return;
    if (['ImportDeclaration', 'ExportNamedDeclaration', 'ExportAllDeclaration', 'ImportExpression'].includes(node.type)
        && node.source) {
      const specifier = node.source.value;
      if (typeof specifier !== 'string') throw new Error(`Use a literal import in ${file}`);
      if (specifier.startsWith('.')) result.add(specifier);
    }
    for (const child of Object.values(node)) visit(child);
  }
  visit(program);
  return result;
}

// Same-directory imports are allowed. A feature's index is for external callers.
const allowed = new Map([
  ['model', []],
  ['api', ['model']],
  ['state', ['api', 'model']],
  ['components', ['model', 'styles']],
  ['pages', ['components', 'state', 'model', 'styles']],
  ['styles', []],
]);

function internalLayer(file) {
  const [, , part] = file.split('/');
  if (part === 'types.ts' || part === 'paths.ts') return 'model';
  if (part === 'index.ts') return 'index';
  if (!allowed.has(part) || (part === 'styles' && !file.endsWith('.css'))) {
    throw new Error(`Unknown feature layout: ${file}`);
  }
  return part;
}

function checkInternal(file, target) {
  const from = internalLayer(file);
  const to = internalLayer(target);
  if (from === 'index' || from === to || allowed.get(from).includes(to)) return;
  throw new Error(`Invalid internal dependency (${from} -> ${to}): ${file} -> ${target}`);
}

function checkDirection(file, target) {
  const [layer, feature] = file.split('/');
  const [to, name] = target.split('/');
  const edge = `${file} -> ${target}`;
  if (layer === 'shared' && to !== 'shared') throw new Error(`shared must be independent: ${edge}`);
  if (layer === 'features') {
    if (to === 'shared') return;
    if (to === 'features' && feature === name) return checkInternal(file, target);
    if (to !== 'features' || name !== 'devices') throw new Error(`Invalid feature dependency: ${edge}`);
  }
  if (to === 'features' && target !== `features/${name}/index.ts`) {
    throw new Error(`Use the public feature entry point: ${edge}`);
  }
}

export function checkBoundaries(files) {
  const done = new Set();
  const active = new Set();
  function visit(file) {
    if (done.has(file) || file.endsWith('.css') || file.endsWith('.json')) return;
    if (active.has(file)) throw new Error(`Cycle: ${[...active, file].join(' -> ')}`);
    if (file.startsWith('features/')) internalLayer(file);
    active.add(file);
    for (const specifier of imports(file, files.get(file))) {
      const base = path.join(path.dirname(file), specifier);
      const target = [base, base + '.ts', base + '.tsx', base + '/index.ts', base + '/index.tsx']
        .find(candidate => files.has(candidate));
      if (!target) throw new Error(`Unresolved local import in ${file}: ${specifier}`);
      checkDirection(file, target);
      visit(target);
    }
    active.delete(file);
    done.add(file);
  }
  for (const file of files.keys()) visit(file);
}
