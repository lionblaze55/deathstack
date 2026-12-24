#!/usr/bin/env node
/**
 * Proves two versions of the game's script are the same program, apart from comments, formatting and
 * reordering that cannot change the result. Exits with status 1 and a list of differences otherwise.
 *
 * Usage: node tools/same_program.js BEFORE.js AFTER.js    (needs `npm install` for acorn)
 *
 * What counts as safe to reorder, see commutes():
 *   - function declarations, which are hoisted;
 *   - const/let whose initializer cannot run code or read another variable, see pure();
 *   - `ACT.x = <function>` and `Hook.x = <function>`, unless the same target is assigned twice.
 * Every other top-level statement must keep its exact relative order.
 *
 * Limit: this reasons about one statement at a time. A top-level call that assigns ACT or Hook from
 * inside a function is invisible to it, so also run the fingerprint tests. See docs/Building-and-testing.md.
 */
const acorn = require('acorn');
const fs = require('fs');

/** Removes positions and raw source text, leaving only what affects behavior. */
function normalize(node) {
  if (Array.isArray(node)) return node.map(normalize);
  if (node instanceof RegExp) return String(node);
  if (typeof node === 'bigint') return String(node);
  if (!node || typeof node !== 'object') return node;
  const out = {};
  for (const key of Object.keys(node)) {
    if (key === 'start' || key === 'end' || key === 'loc' || key === 'raw' || key === 'range')
      continue;
    // A template element's value holds { raw, cooked }, and both matter.
    out[key] =
      key === 'value' && node.type === 'TemplateElement' ? node[key] : normalize(node[key]);
  }
  return out;
}

const keyOf = node => JSON.stringify(normalize(node));

/** True if evaluating this expression at load time cannot run code or read another variable. */
function pure(node) {
  if (!node) return true;
  if (Array.isArray(node)) return node.every(pure);
  if (typeof node !== 'object') return true;
  switch (node.type) {
    case 'FunctionExpression':
    case 'ArrowFunctionExpression':
      return true;
    case 'CallExpression':
    case 'NewExpression':
    case 'TaggedTemplateExpression':
    case 'AwaitExpression':
    case 'YieldExpression':
    case 'MemberExpression':
    case 'AssignmentExpression':
    case 'UpdateExpression':
      return false;
    case 'Identifier':
      return node.name === 'undefined';
    case 'Property':
      return (!node.computed || pure(node.key)) && pure(node.value);
  }
  return Object.keys(node).every(
    k => k === 'type' || k === 'start' || k === 'end' || pure(node[k])
  );
}

/** True if this top-level statement can move without changing what the program does. */
function commutes(node) {
  if (node.type === 'FunctionDeclaration') return true;
  if (node.type === 'VariableDeclaration') return node.declarations.every(d => pure(d.init));
  const e = node.type === 'ExpressionStatement' && node.expression;
  if (e && e.type === 'AssignmentExpression' && e.operator === '=') {
    const { left, right } = e;
    const isHandler =
      left.type === 'MemberExpression' &&
      !left.computed &&
      left.object.type === 'Identifier' &&
      (left.object.name === 'ACT' || left.object.name === 'Hook');
    return (
      isHandler &&
      (right.type === 'ArrowFunctionExpression' ||
        right.type === 'FunctionExpression' ||
        right.type === 'Identifier')
    );
  }
  return false;
}

/** A short readable name for a statement, for the difference report. */
function label(node) {
  if (node.type === 'FunctionDeclaration') return 'function ' + node.id.name;
  if (node.type === 'VariableDeclaration') {
    return node.kind + ' ' + node.declarations.map(d => d.id.name).join(', ');
  }
  const e = node.expression;
  if (e && e.type === 'AssignmentExpression' && e.left.property) {
    return e.left.object.name + '.' + e.left.property.name;
  }
  return keyOf(node).slice(0, 90);
}

const parse = file => acorn.parse(fs.readFileSync(file, 'utf8'), { ecmaVersion: 'latest' }).body;

function countByKey(statements) {
  const map = new Map();
  for (const s of statements) {
    const k = keyOf(s);
    map.set(k, (map.get(k) || []).concat([s]));
  }
  return map;
}

function main() {
  const [beforeFile, afterFile] = process.argv.slice(2);
  const before = parse(beforeFile);
  const after = parse(afterFile);
  const report = [];

  // 1. The same statements must exist, the same number of times.
  const a = countByKey(before);
  const b = countByKey(after);
  for (const [k, list] of a) {
    if ((b.get(k) || []).length !== list.length)
      report.push('changed or removed: ' + label(list[0]));
  }
  for (const [k, list] of b) {
    if ((a.get(k) || []).length < list.length) report.push('new: ' + label(list[0]));
  }

  // 2. A handler assigned twice: the last one wins, so their order must hold.
  const assigns = list =>
    list.filter(
      n => n.type === 'ExpressionStatement' && n.expression.type === 'AssignmentExpression'
    );
  const targets = assigns(before).map(label);
  for (const target of new Set(targets.filter((t, i) => targets.indexOf(t) !== i))) {
    const order = list =>
      list
        .filter(n => label(n) === target)
        .map(keyOf)
        .join('|');
    if (order(before) !== order(after))
      report.push('order of duplicate assignment changed: ' + target);
  }

  // 3. Everything else that runs at load must keep its order.
  const seqA = before.filter(n => !commutes(n));
  const seqB = after.filter(n => !commutes(n));
  for (let i = 0; i < Math.max(seqA.length, seqB.length); i++) {
    if (!seqA[i] || !seqB[i] || keyOf(seqA[i]) !== keyOf(seqB[i])) {
      report.push(
        `load order differs at statement ${i}: ` +
          `${seqA[i] ? label(seqA[i]) : '(none)'} vs ${seqB[i] ? label(seqB[i]) : '(none)'}`
      );
      break;
    }
  }

  report.forEach(line => console.log(line));
  console.log(report.length ? `NOT THE SAME (${report.length})` : 'SAME PROGRAM');
  process.exit(report.length ? 1 : 0);
}

main();
