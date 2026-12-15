import test from 'node:test';
import assert from 'node:assert/strict';
import {renderMarkdown} from '../src/format.js';
test('renders headings, lists and tables',()=>{
  const out=renderMarkdown('## Example\n\n- one\n- two\n\n| a | b |\n|---|---|\n| 1 | 2 |');
  assert.match(out,/<h2>Example/);assert.match(out,/<ul>/);assert.match(out,/<table>/);
});
test('renders accessible equations with raw TeX delimiters',()=>{
  const out=renderMarkdown(String.raw`Inline \(x^2\).

\[
\frac{a}{b}=c
\]`);
  assert.match(out,/<math/);assert.match(out,/class="equation"/);assert.match(out,/katex-display/);
});
test('does not execute model HTML, image trackers or dangerous links',()=>{
  const out=renderMarkdown('<script>alert(1)</script>\n\n![tracker](https://example.com/pixel)\n\n[bad](javascript:alert(1))');
  assert.doesNotMatch(out,/<script|<img|href="javascript:/i);
});
test('adds a copy control to fenced code',()=>{
  assert.match(renderMarkdown('\x60\x60\x60js\nconsole.log(1)\n\x60\x60\x60'),/data-copy-code/);
});
