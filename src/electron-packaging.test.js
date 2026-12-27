/**
 * build.files in package.json: renderer-only packages stay out of the installer (Vite has
 * already bundled them), and nothing the main process needs at runtime is left out.
 */
import { describe, expect, it } from 'vitest';
import fs from 'fs';
import path from 'path';
import { builtinModules } from 'module';

const ROOT = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const EXCLUDE = /^!node_modules\/((?:@[^/]+\/)?[^/{]+)\{,\/\*\*\/\*\}$/;
const nodeModulePatterns = pkg.build.files.filter((pattern) => pattern.includes('node_modules'));
const excluded = new Set(nodeModulePatterns.map((pattern) => (pattern.match(EXCLUDE) || [])[1]));

const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => (
    entry.isDirectory() ? walk(path.join(dir, entry.name)) : [path.join(dir, entry.name)]
));
const packageOf = (id) => id.split('/').slice(0, id.startsWith('@') ? 2 : 1).join('/');

/** Package names that electron/** loads, apart from Node's own modules and Electron. */
function requiredByMain() {
    const names = new Set();
    for (const file of walk(path.join(ROOT, 'electron')).filter((f) => /\.(c|m)?js$/.test(f))) {
        const source = fs.readFileSync(file, 'utf8');
        for (const match of source.matchAll(/(?:\brequire|\bimport)\(\s*['"]([^'"]+)['"]\s*\)|^\s*import\s[^'"]*['"]([^'"]+)['"]/gm)) {
            const id = match[1] || match[2];
            if (id.startsWith('.') || id.startsWith('node:') || builtinModules.includes(id) || id === 'electron') continue;
            names.add(packageOf(id));
        }
    }
    return names;
}

/** `name` and everything it depends on, resolved on disk the way Node does. */
function closure(names, from = ROOT, seen = new Map()) {
    for (const name of names) {
        let dir = from;
        while (!fs.existsSync(path.join(dir, 'node_modules', name, 'package.json'))) {
            const parent = path.dirname(dir);
            if (parent === dir) throw new Error(`${name} is not installed (needed from ${from})`);
            dir = parent;
        }
        const home = path.join(dir, 'node_modules', name);
        if (seen.has(home)) continue;
        seen.set(home, name);
        closure(Object.keys(JSON.parse(fs.readFileSync(path.join(home, 'package.json'), 'utf8')).dependencies || {}), home, seen);
    }
    return new Set(seen.values());
}

describe('packaged files', () => {
    it('uses only whole-package exclusions this test can read', () => {
        expect(nodeModulePatterns.filter((pattern) => !EXCLUDE.test(pattern))).toEqual([]);
        expect(excluded.size).toBeGreaterThan(0);
    });

    it('keeps every package the main process loads, with their dependencies', () => {
        const direct = requiredByMain();
        expect([...direct]).toContain('electron-updater');
        for (const name of direct) expect(pkg.dependencies, `${name} must be a production dependency`).toHaveProperty([name]);
        const needed = closure(direct);
        expect(needed.size).toBeGreaterThan(5); // electron-updater brings its own
        expect([...needed].filter((name) => excluded.has(name))).toEqual([]);
    });

    it('leaves out every production dependency the main process does not load', () => {
        const needed = closure(requiredByMain());
        const all = closure(Object.keys(pkg.dependencies));
        expect([...all].filter((name) => !needed.has(name) && !excluded.has(name))).toEqual([]);
    });

    it('packs the files from public/ that the main process opens', () => {
        for (const file of walk(path.join(ROOT, 'electron')).filter((f) => f.endsWith('.js'))) {
            for (const [, name] of fs.readFileSync(file, 'utf8').matchAll(/['"]\.\.\/(public\/[^'"]+)['"]/g)) {
                expect(pkg.build.files, path.basename(file)).toContain(name);
                expect(fs.existsSync(path.join(ROOT, name))).toBe(true);
            }
        }
    });
});
