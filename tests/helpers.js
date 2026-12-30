import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createDemoSource } from '../src/data/demoSource.js';

// Vitest runs from the repo root; jsdom rewrites import.meta.url, so paths resolve from cwd.
export const ROOT = process.cwd();
export const DEMO_DIR = resolve(ROOT, 'public/demo-data') + '/';

export const fsLoad = async (file) => JSON.parse(await readFile(DEMO_DIR + file, 'utf8'));

export const demo = () => createDemoSource({ load: fsLoad });
