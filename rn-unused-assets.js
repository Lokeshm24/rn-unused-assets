#!/usr/bin/env node
'use strict';
// rn-unused-assets: read-only scan for images, fonts and sounds that no
// React Native / Expo code or app.json refers to. It never writes or deletes.

const fs = require('fs');
const path = require('path');

const KINDS = {
  image: ['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.bmp'],
  font: ['.ttf', '.otf', '.woff', '.woff2'],
  sound: ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.caf'],
};
const KIND_OF = {};
for (const k of Object.keys(KINDS)) for (const e of KINDS[k]) KIND_OF[e] = k;

const CODE_EXT = new Set(['.js', '.jsx', '.ts', '.tsx', '.mjs', '.cjs', '.json']);
const SKIP_DIRS = new Set([
  'node_modules', 'ios', 'android', 'Pods', 'build', 'dist', 'coverage', 'web-build', 'vendor',
]);
const SKIP_FILES = new Set(['package-lock.json']);
const MAX_CODE_BYTES = 2 * 1024 * 1024;

const HELP = `rn-unused-assets: list images, fonts and sounds nothing in your code uses

Usage: node rn-unused-assets.js [dir ...] [--fail]

  dir      project folder(s) to scan (default: current folder)
  --fail   exit with code 1 when unused assets are found (for CI)
  --help   show this text

Read-only. It never deletes or changes a file.
Skipped folders: node_modules, ios, android, Pods, build, dist, coverage,
web-build, vendor, and anything starting with a dot.`;

function toPosix(p) {
  return p.split(path.sep).join('/');
}

// icon@2x.ios.png -> icon.png  (so @2x/@3x and platform files form one group)
function normKey(p) {
  return p.replace(/(@\dx)?(\.(?:ios|android|native|web))?(\.[^./]+)$/, '$3');
}

function variantTag(file) {
  const m = path.basename(file).match(/(@\dx)?(\.(?:ios|android|native|web))?(\.[^./]+)$/);
  const tag = ((m && m[1]) || '') + ((m && m[2]) || '');
  return tag || 'base';
}

function fmtSize(bytes) {
  if (bytes < 1024) return bytes + ' B';
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
}

function walk(dir, onFile, ctx) {
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch (e) {
    ctx.skipped++;
    return;
  }
  entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const ent of entries) {
    if (ent.isSymbolicLink()) continue;
    if (ent.name.startsWith('.')) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      if (SKIP_DIRS.has(ent.name)) continue;
      walk(full, onFile, ctx);
    } else if (ent.isFile()) {
      onFile(full);
    }
  }
}

function lineAt(text, index) {
  let n = 1;
  for (let i = 0; i < index; i++) if (Object.is(text.charCodeAt(i), 10)) n++;
  return n;
}

function main(argv) {
  const roots = [];
  let fail = false;
  for (const a of argv) {
    if (Object.is(a, '--help') || Object.is(a, '-h')) {
      console.log(HELP);
      return 0;
    } else if (Object.is(a, '--fail')) {
      fail = true;
    } else if (a.startsWith('-')) {
      console.error('Unknown option: ' + a + '\n\n' + HELP);
      return 2;
    } else {
      roots.push(a);
    }
  }
  if (!roots.length) roots.push('.');

  const absRoots = [];
  for (const r of roots) {
    const abs = path.resolve(r);
    let st;
    try {
      st = fs.statSync(abs);
    } catch (e) {
      console.error('Not found: ' + r);
      return 2;
    }
    if (!st.isDirectory()) {
      console.error('Not a folder: ' + r);
      return 2;
    }
    absRoots.push(abs);
  }

  const ctx = { skipped: 0 };
  const groups = new Map(); // key (abs, variants stripped) -> group
  const codeFiles = [];
  let assetFiles = 0;

  for (const root of absRoots) {
    walk(root, (full) => {
      const ext = path.extname(full).toLowerCase();
      const kind = KIND_OF[ext];
      if (kind) {
        let size = 0;
        try {
          size = fs.statSync(full).size;
        } catch (e) {
          ctx.skipped++;
          return;
        }
        assetFiles++;
        const key = toPosix(normKey(full));
        let g = groups.get(key);
        if (!g) {
          g = { key, rel: toPosix(path.relative(root, key)), kind, files: [], size: 0, used: false, maybe: null };
          groups.set(key, g);
        }
        g.files.push({ tag: variantTag(full), size });
        g.size += size;
      } else if (CODE_EXT.has(ext) && !SKIP_FILES.has(path.basename(full))) {
        codeFiles.push({ full, root });
      }
    }, ctx);
  }

  // lookup tables
  const byBase = new Map(); // "icon.png" -> [group]
  const byStem = new Map(); // "icon" -> [group]
  for (const g of groups.values()) {
    const base = path.posix.basename(g.key);
    const stem = base.slice(0, base.length - path.posix.extname(base).length);
    if (!byBase.has(base)) byBase.set(base, []);
    byBase.get(base).push(g);
    if (!byStem.has(stem)) byStem.set(stem, []);
    byStem.get(stem).push(g);
  }

  const setMaybe = (g, why) => {
    if (!g.maybe) g.maybe = why;
  };

  const STR = /'((?:\\.|[^'\\\n])*)'|"((?:\\.|[^"\\\n])*)"|`((?:\\.|[^`\\])*)`/g;
  const DYN_TPL = /(?:require|import)\(\s*`([^`]*\$\{[^`]*)`\s*\)/g;
  const DYN_CAT = /(?:require|import)\(\s*(['"])([^'"\n]*)\1\s*\+([^)\n]*)\)/g;

  function dynamic(prefix, suffixExt, file, root, where) {
    if (!prefix) return;
    const slash = prefix.lastIndexOf('/');
    const dirPart = prefix.slice(0, slash + 1);
    const stem = prefix.slice(slash + 1);
    let dirAbs;
    if (prefix.startsWith('.')) dirAbs = path.resolve(path.dirname(file), dirPart || '.');
    else if (slash >= 0) dirAbs = path.resolve(root, dirPart);
    else return;
    dirAbs = toPosix(dirAbs).replace(/\/$/, '');
    for (const g of groups.values()) {
      if (!g.key.startsWith(dirAbs + '/')) continue;
      const rest = g.key.slice(dirAbs.length + 1);
      if (stem && !rest.startsWith(stem)) continue;
      if (suffixExt && !Object.is(path.posix.extname(g.key).toLowerCase(), suffixExt.toLowerCase())) continue;
      setMaybe(g, 'dynamic require in ' + where);
    }
  }

  let scanned = 0;
  for (const { full, root } of codeFiles) {
    let text;
    try {
      if (fs.statSync(full).size > MAX_CODE_BYTES) {
        ctx.skipped++;
        continue;
      }
      text = fs.readFileSync(full, 'utf8');
    } catch (e) {
      ctx.skipped++;
      continue;
    }
    scanned++;
    const fileRel = toPosix(path.relative(root, full));
    const dir = path.dirname(full);

    for (const m of text.matchAll(STR)) {
      const s = m[1] ?? m[2] ?? m[3];
      if (s == null || s.length < 2 || s.length > 300 || s.includes('${')) continue;
      const ext = path.extname(s).toLowerCase();
      if (KIND_OF[ext]) {
        const norm = toPosix(normKey(s));
        if (s.startsWith('.')) {
          // Metro needs an exact relative path
          const g = groups.get(toPosix(path.resolve(dir, norm)));
          if (g) g.used = true;
        } else {
          const clean = norm.replace(/^(\.\/)+/, '').replace(/^[@~]\//, '');
          const cands = byBase.get(path.posix.basename(clean)) || [];
          for (const g of cands) {
            if (Object.is(clean, path.posix.basename(clean)) || g.key.endsWith('/' + clean)) g.used = true;
          }
        }
      } else if (!ext && /^[\w.\-]{3,}$/.test(s)) {
        const cands = byStem.get(s) || [];
        for (const g of cands) setMaybe(g, 'name "' + s + '" in ' + fileRel + ':' + lineAt(text, m.index));
      }
    }

    for (const m of text.matchAll(DYN_TPL)) {
      const body = m[1];
      const prefix = body.slice(0, body.indexOf('${'));
      const tail = body.slice(body.lastIndexOf('}') + 1);
      dynamic(prefix, path.extname(tail), full, root, fileRel + ':' + lineAt(text, m.index));
    }
    for (const m of text.matchAll(DYN_CAT)) {
      const lits = [...m[3].matchAll(/'([^']*)'|"([^"]*)"/g)].map((x) => (x[1] ?? x[2]));
      const last = lits.length ? lits[lits.length - 1] : '';
      const suffixExt = /^\.[A-Za-z0-9]+$/.test(last) ? last : '';
      dynamic(m[2], suffixExt, full, root, fileRel + ':' + lineAt(text, m.index));
    }
  }

  const all = [...groups.values()].sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
  const unused = all.filter((g) => !g.used && !g.maybe);
  const maybe = all.filter((g) => !g.used && g.maybe);
  const used = all.filter((g) => g.used);

  const describe = (g) => g.rel + (g.files.length > 1 ? ' (' + g.files.map((f) => f.tag).sort().join(', ') + ')' : '');
  const width = Math.max(0, ...unused.concat(maybe).map((g) => describe(g).length));
  const line = (g, extra) => '  ' + describe(g).padEnd(width) + '  ' + fmtSize(g.size).padStart(9) + (extra ? '  ' + extra : '');

  const out = [];
  out.push('Scanned ' + assetFiles + ' asset files in ' + all.length + ' groups, and ' + scanned + ' code and json files.');
  if (ctx.skipped) out.push('Skipped ' + ctx.skipped + ' unreadable or very large entries.');
  out.push('');
  const unusedBytes = unused.reduce((n, g) => n + g.size, 0);
  const unusedFiles = unused.reduce((n, g) => n + g.files.length, 0);
  if (unused.length) {
    out.push('UNUSED (' + unused.length + ' groups, ' + unusedFiles + ' files)');
    for (const g of unused) out.push(line(g));
  } else {
    out.push('UNUSED: none');
  }
  out.push('');
  if (maybe.length) {
    out.push('MAYBE (' + maybe.length + ', not counted in the total)');
    for (const g of maybe) out.push(line(g, g.maybe));
    out.push('');
  }
  out.push('USED: ' + used.length + ' groups');
  out.push('Total unused: ' + (unusedBytes / (1024 * 1024)).toFixed(2) + ' MB in ' + unusedFiles + ' files (nothing was deleted)');
  console.log(out.join('\n'));

  return fail && unused.length > 0 ? 1 : 0;
}

process.exitCode = main(process.argv.slice(2));
