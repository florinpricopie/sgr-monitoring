import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path/posix';
import GithubSlugger from 'github-slugger';
import { JSDOM } from 'jsdom';
import MarkdownIt from 'markdown-it';

// Mermaid's sanitizer needs a DOM even in parse-only mode.
globalThis.window = new JSDOM('').window;
globalThis.document = window.document;
const { default: mermaid } = await import('mermaid');
mermaid.initialize({ startOnLoad: false, securityLevel: 'strict' });

const markdown = new MarkdownIt();
const files = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0').filter(file => file && !file.startsWith('internal/'));
const targets = new Set(files);
for (const file of files) {
  for (let dir = dirname(file); dir !== '.'; dir = dirname(dir)) targets.add(dir);
}
const headings = new Map();
const links = [];
let examples = 0;
let diagrams = 0;
let errors = 0;
function report(file, line, message) {
  console.error(`${file}:${line} ${message}`);
  errors++;
}

for (const file of files.filter(path => path.endsWith('.md'))) {
  const source = readFileSync(file, 'utf8');
  const slugger = new GithubSlugger();
  const anchors = new Set();
  headings.set(file, anchors);
  source.split('\n').forEach((line, index) => {
    if (/\binternal\/|\bspikes\/floci\b|\bsgr-monitoring-(?:dev|poc)\b|\/(?:Users|home)\/[^/\s]+\//i.test(line)) {
      report(file, index + 1, 'Private or obsolete path');
    }
  });

  const tokens = markdown.parse(source, {});
  for (const [index, token] of tokens.entries()) {
    const line = (token.map?.[0] ?? 0) + 1;
    try {
      if (token.type === 'fence' && token.info.trim() === 'mermaid') {
        await mermaid.parse(token.content);
        diagrams++;
      }
      if (token.type === 'fence' && token.info.trim() === 'json') {
        JSON.parse(token.content);
        examples++;
      }
      if (token.type !== 'inline') continue;
      if (tokens[index - 1]?.type === 'heading_open') {
        const title = token.children.map(child => child.content).join('');
        anchors.add(slugger.slug(title));
      }
      for (const child of token.children) {
        if (child.type === 'code_inline' && /^\{"/.test(child.content)) {
          JSON.parse(child.content);
          examples++;
        }
        const url = child.attrGet('href') ?? child.attrGet('src');
        if (url == null || /^(?:[a-z]+:|\/\/)/i.test(url)) continue;
        const [raw, anchor] = decodeURIComponent(url).split('#');
        const path = raw.split('?')[0];
        const target = path ? normalize(join(dirname(file), path)).replace(/\/$/, '') : file;
        links.push({ file, line, target, anchor, url });
      }
    } catch (error) {
      report(file, line, error.message);
    }
  }
}

for (const { file, line, target, anchor, url } of links) {
  if (!targets.has(target) || (anchor && !headings.get(target)?.has(anchor))) {
    report(file, line, `Missing local target ${url}`);
  }
}
console.log(`Checked ${headings.size} documents, ${links.length} links, ${examples} JSON examples and ${diagrams} diagrams.`);
if (errors) process.exitCode = 1;
