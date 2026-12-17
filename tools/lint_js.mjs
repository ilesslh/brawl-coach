// Lint the front-end the way the browser runs it: the classic <script> files of
// index.html share one global scope, so they are checked as one concatenated
// script. Catches undefined names, duplicate declarations and typos that would
// only show up as a blank screen on the phone.
//   node tools/lint_js.mjs      (needs: npm install --no-save eslint globals)
import { readFileSync, writeFileSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(join(process.cwd(), 'package.json'));
const { ESLint } = require('eslint');
const globals = require('globals');

const site = join(dirname(fileURLToPath(import.meta.url)), '..', 'site');
const html = readFileSync(join(site, 'index.html'), 'utf8');
const files = [...html.matchAll(/<script src="([^"]+)"/g)].map(m => m[1].split('?')[0]);

// Concatenate, remembering where each file starts to map errors back.
let code = '', starts = [];
for (const f of files) {
  starts.push([code.split('\n').length, f]);
  code += readFileSync(join(site, f), 'utf8') + '\n';
}
const dir = mkdtempSync(join(tmpdir(), 'lint-'));
const bundle = join(dir, 'bundle.js');
writeFileSync(bundle, code);

const eslint = new ESLint({
  cwd: dir,
  overrideConfigFile: true,
  overrideConfig: [{
    files: ['**/*.js'],
    languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: { ...globals.browser } },
    rules: {
      'no-undef': 'error',
      'no-redeclare': 'error',
      'no-dupe-keys': 'error',
      'no-unreachable': 'error',
      'no-self-assign': 'error',
      'no-unused-vars': ['warn', { args: 'none', caughtErrors: 'none', varsIgnorePattern: '^_' }],
      'use-isnan': 'error',
      'valid-typeof': 'error',
      'no-const-assign': 'error',
    },
  }],
});
const [res] = await eslint.lintFiles([bundle]);
const where = line => {
  let cur = starts[0];
  for (const s of starts) if (s[0] <= line) cur = s;
  return `${cur[1]}:${line - cur[0] + 1}`;
};
let errors = 0;
for (const m of res.messages) {
  const bad = m.severity === 2;
  errors += bad;
  console.log(`${bad ? '✗' : '·'} ${where(m.line)}  ${m.message}`);
}
// Service worker is its own scope.
const [sw] = await new ESLint({
  cwd: site, overrideConfigFile: true,
  overrideConfig: [{ files: ['sw.js'], languageOptions: { ecmaVersion: 2022, sourceType: 'script', globals: { ...globals.serviceworker } }, rules: { 'no-undef': 'error' } }],
}).lintFiles([join(site, 'sw.js')]);
for (const m of sw.messages) { errors++; console.log(`✗ sw.js:${m.line}  ${m.message}`); }

console.log(errors ? `${errors} erreur(s)` : `✓ ${files.length} scripts sans erreur`);
process.exit(errors ? 1 : 0);
