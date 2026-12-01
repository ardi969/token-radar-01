// Token Radar — entrypoint.
//
// Reads the sealed snapshot, scores every protocol with the radar-2 model
// in ./lib/model.ts, and writes the ranked board, the dashboard's data and
// the dossier into the output directory. Node standard library only.

import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildBoard, buildRadar, boardIssue, dataScript, parseSnapshot } from './lib/model.ts';
import { buildDossier } from './vendor/makefun-board.ts';

const REPO_ROOT = dirname(fileURLToPath(import.meta.url));
const SHOT_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function fail(message: string): never {
  console.error(`token-radar: ${message}`);
  process.exit(1);
}

// --input <path> (a snapshot file, or a directory holding snapshot.json)
// and --output <dir>; the output also honours MAKEFUN_OUTPUT_DIR.
function parseArgs(argv: string[]): { input: string; output: string } {
  let input = '/input';
  let output = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i] as string;
    if (arg === '--input' && i + 1 < argv.length) input = argv[++i] as string;
    else if (arg === '--output' && i + 1 < argv.length) output = argv[++i] as string;
    else if (arg === '--help' || arg === '-h') {
      console.log('usage: node main.ts [--input <snapshot.json|dir>] [--output <dir>]');
      process.exit(0);
    } else {
      fail(`unknown argument: ${arg}`);
    }
  }
  return { input, output };
}

// Copy a directory's regular files, skipping dotfiles, into a target
// directory. Returns the names copied.
function copyPlainFiles(fromDir: string, toDir: string): string[] {
  mkdirSync(toDir, { recursive: true });
  const copied: string[] = [];
  for (const entry of readdirSync(fromDir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    if (!entry.isFile()) continue;
    if (!SHOT_NAME.test(entry.name)) fail(`${fromDir}/${entry.name}: name is not a plain dossier name`);
    copyFileSync(join(fromDir, entry.name), join(toDir, entry.name));
    copied.push(entry.name);
  }
  return copied.sort();
}

function run(): void {
  const { input, output } = parseArgs(process.argv.slice(2));

  let inputPath = resolve(input);
  if (existsSync(inputPath) && statSync(inputPath).isDirectory()) {
    inputPath = join(inputPath, 'snapshot.json');
  }
  if (!existsSync(inputPath)) fail(`no snapshot at ${inputPath}`);
  const snapshot = parseSnapshot(readFileSync(inputPath, 'utf8'));

  const board = buildBoard(snapshot);
  const problem = boardIssue(snapshot, board);
  if (problem !== null) fail(`board failed its own checks: ${problem}`);
  const radar = buildRadar(snapshot);

  const outDir = resolve(output);
  const dashDir = join(outDir, 'dashboard');
  const shotDir = join(outDir, 'screenshots');
  mkdirSync(dashDir, { recursive: true });
  mkdirSync(shotDir, { recursive: true });

  // The ranked board.
  writeFileSync(join(outDir, 'board.json'), `${JSON.stringify({ rows: board }, null, 2)}\n`);

  // The dashboard's data.
  writeFileSync(join(outDir, 'data.js'), dataScript(radar));

  // The page itself, then the screenshots it was captured from.
  copyPlainFiles(join(REPO_ROOT, 'dashboard'), dashDir);
  const shots = copyPlainFiles(join(REPO_ROOT, 'screenshots'), shotDir);
  if (shots.length < 3) fail(`screenshots/ holds ${shots.length} images, need at least 3`);

  // The dossier last, so it covers exactly what was written above.
  const dossier = buildDossier(outDir, {
    text_max_bytes: 65536,
    screenshots: { max: 4, max_bytes: 524288 },
    dashboard: { max_files: 400, max_bytes: 4194304 },
  });
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  const early = board.filter((r) => !snapshot.watchlist.includes(r.slug)).length;
  const fit = radar.fit;
  console.log(`protocols: ${snapshot.protocols.length}`);
  console.log(`watchlist: ${snapshot.watchlist.length}`);
  console.log(`board rows: ${board.length} (${board.length - early} watchlist, ${early} early)`);
  console.log(`live rows: ${radar.live.length}`);
  console.log(`screenshots: ${shots.length} (${shots.join(', ')})`);
  console.log(
    `fit: mcap = ${fit.coefficient.toFixed(1)} x TVL^${fit.exponent.toFixed(4)} ` +
      `(n=${fit.n}, residual log sd ${fit.residual_sd.toFixed(2)})`,
  );
  console.log(`wrote ${outDir}`);
}

run();
