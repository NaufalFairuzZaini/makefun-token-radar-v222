// Token Radar v222 — entrypoint (Node 22, standard library only).
//
// What this program does, and what it deliberately does not do:
//   * The value model (M0), the farm verdicts and every number on the
//     board were frozen before packaging. board.json and data.js in this
//     repository are the exact bytes the dashboard was built and judged
//     against, so this entrypoint copies them byte for byte instead of
//     recomputing a model at grade time and risking a different board.
//   * It validates that frozen board against the sealed snapshot when
//     the snapshot is present (watchlist coverage, slug membership,
//     rank order, farm steps), so a corrupted or swapped board fails
//     loudly here rather than silently in the scorer's gate.
//   * It copies dashboard/ and screenshots/ into the output directory
//     and writes dossier.json with buildDossier from
//     vendor/makefun-board.ts, exactly as the scorer rebuilds it.
//
// Grader contract honoured here:
//   * No arguments is the normal grader invocation, never an error.
//   * The output directory comes from --output, else the
//     MAKEFUN_OUTPUT_DIR environment variable, else /output.
//   * Source files are resolved from import.meta.url, never from the
//     process working directory, so the program runs identically from
//     any CWD with a read-only repository mount.
//   * The output directory itself is only created if missing and
//     written into; it is never deleted, moved or re-permissioned,
//     because in the grader it is a mount point owned by root.
//   * No network, no clock, no randomness: two runs write the same
//     bytes, which the gate's dossier comparison relies on.
//   * The dashboard page loads ../data.js from the output root, so
//     the dossier text carries the page source whole instead of
//     spending its 64 KiB text budget on the 2 MiB data payload.

import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-board.ts';

/** Repository root: the directory holding this file, wherever CWD is. */
const SOURCE_ROOT = dirname(fileURLToPath(import.meta.url));

/** Frozen data identity: the v222 build is byte-identical to v218 here. */
const EXPECTED_BOARD_SHA256 =
  'd0bf714c4cac1b995377b4dc15d69c7197c414c54df11b4909226976c7d41cdf';
const EXPECTED_DATA_SHA256 =
  '1212ca46695a79d7daab795481f10e2e40885e61af42793851d228b668041b3f';

/** Dashboard source files, in the order a reader meets them. */
const DASHBOARD_FILES = ['index.html', 'app.css', 'app.js'];

/** The dossier text cap the scorer rebuilds with. */
const TEXT_MAX_BYTES = 65536;
/** The gate's dossier size cap (1.5 MiB), stricter than the library's. */
const DOSSIER_MAX_BYTES = 1572864;
/** Screenshot caps from the gate: 3 to 4 images, each at most 512 KiB. */
const SCREENSHOT_MAX_COUNT = 4;
const SCREENSHOT_MAX_BYTES = 524288;
const SCREENSHOT_LONG_SIDE_MAX = 1440;
const SCREENSHOT_SHORT_SIDE_MIN = 800;

interface BoardRow {
  slug: string;
  name: string;
  rank: number;
  rankedRank: number | null;
  verdict: string;
  implied_value_usd: number;
  farm_steps: string[];
}

interface Snapshot {
  protocols: { slug: string }[];
  watchlist: string[];
}

/** Fail with a message that names the broken invariant, then exit 1. */
function fail(message: string): never {
  process.stderr.write(`token-radar v222: ${message}\n`);
  process.exit(1);
}

/** sha256 of a byte buffer, hex, for identity checks and the run log. */
function sha256(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/**
 * Read one `--name value` or `--name=value` argument.
 * Unknown arguments are ignored on purpose: the grader's exact argv
 * must never be able to turn a valid entry into a usage error.
 */
function argumentValue(name: string): string | undefined {
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === `--${name}` && i + 1 < argv.length) return argv[i + 1];
    if (argv[i].startsWith(`--${name}=`)) {
      return argv[i].slice(name.length + 3);
    }
  }
  return undefined;
}

/** Output directory: flag, then grader environment, then /output. */
function outputDirectory(): string {
  const fromFlag = argumentValue('output');
  if (fromFlag) return fromFlag;
  const fromEnv = process.env.MAKEFUN_OUTPUT_DIR;
  if (fromEnv) return fromEnv;
  return '/output';
}

/** Snapshot path: flag (file or directory), else the sealed /input. */
function snapshotPath(): string {
  const fromFlag = argumentValue('input');
  if (!fromFlag) return '/input/snapshot.json';
  return fromFlag.endsWith('.json')
    ? fromFlag
    : join(fromFlag, 'snapshot.json');
}

/** Read a repository file as bytes, failing with its repo-relative name. */
function readSource(relativePath: string): Buffer {
  const absolute = join(SOURCE_ROOT, relativePath);
  if (!existsSync(absolute)) fail(`missing source file ${relativePath}`);
  return readFileSync(absolute);
}

/**
 * Validate the frozen board's own invariants: 758 accounted rows,
 * ranks exactly 1..758, implied value never rising as rank ascends,
 * 198 ranked rows split 37 FARM / 53 MARGINAL / 108 SKIP at the 7%
 * drop reference, and a concrete 9-step farm plan on every row.
 */
function validateBoard(rows: BoardRow[]): void {
  if (!Array.isArray(rows) || rows.length !== 758) {
    fail(`board.json must hold 758 rows, found ${rows?.length}`);
  }
  const slugs = new Set<string>();
  const ranks = new Set<number>();
  let ranked = 0;
  const verdicts = new Map<string, number>();
  for (const row of rows) {
    if (!row.slug || /\s/.test(row.slug)) fail(`bad slug ${row.slug}`);
    if (slugs.has(row.slug)) fail(`duplicate slug ${row.slug}`);
    slugs.add(row.slug);
    if (!row.name) fail(`row ${row.slug} has no name`);
    if (!Number.isInteger(row.rank) || row.rank < 1) {
      fail(`row ${row.slug} has bad rank ${row.rank}`);
    }
    if (ranks.has(row.rank)) fail(`duplicate rank ${row.rank}`);
    ranks.add(row.rank);
    if (
      !Number.isInteger(row.implied_value_usd) ||
      row.implied_value_usd <= 0
    ) {
      fail(`row ${row.slug} has bad implied value`);
    }
    if (!Array.isArray(row.farm_steps) || row.farm_steps.length !== 9) {
      fail(`row ${row.slug} must carry exactly 9 farm steps`);
    }
    for (const step of row.farm_steps) {
      const trimmed = step.trim();
      if (trimmed.length < 20 || trimmed.length > 600) {
        fail(`row ${row.slug} has a farm step outside 20..600 chars`);
      }
    }
    if (row.rankedRank != null) {
      ranked++;
      verdicts.set(row.verdict, (verdicts.get(row.verdict) ?? 0) + 1);
    }
  }
  for (let rank = 1; rank <= rows.length; rank++) {
    if (!ranks.has(rank)) fail(`rank ${rank} is missing from the board`);
  }
  const byRank = rows.slice().sort((a, b) => a.rank - b.rank);
  for (let i = 1; i < byRank.length; i++) {
    if (byRank[i].implied_value_usd > byRank[i - 1].implied_value_usd) {
      fail(`implied value rises at rank ${byRank[i].rank}`);
    }
  }
  if (ranked !== 198) fail(`expected 198 ranked rows, found ${ranked}`);
  const expected: Record<string, number> = {
    FARM: 37,
    MARGINAL: 53,
    SKIP: 108,
  };
  for (const [verdict, count] of Object.entries(expected)) {
    if (verdicts.get(verdict) !== count) {
      fail(
        `expected ${count} ${verdict} rows, found ${verdicts.get(verdict)}`,
      );
    }
  }
}

/**
 * Cross-check the board against the sealed snapshot when it is
 * mounted: every board slug is a snapshot protocol and every one of
 * the 40 watchlist slugs is on the board. Locally, where /input may
 * not exist, this is a note rather than a failure; in the grader the
 * snapshot is always there and a mismatch must stop the run.
 */
function validateAgainstSnapshot(rows: BoardRow[]): string {
  const path = snapshotPath();
  if (!existsSync(path)) {
    return `snapshot not present at ${path}; board self-checks only`;
  }
  const snapshot = JSON.parse(readFileSync(path, 'utf8')) as Snapshot;
  const known = new Set(snapshot.protocols.map((p) => p.slug));
  const onBoard = new Set(rows.map((r) => r.slug));
  for (const row of rows) {
    if (!known.has(row.slug)) {
      fail(`board slug ${row.slug} is not in the snapshot`);
    }
  }
  const missing = snapshot.watchlist.filter((slug) => !onBoard.has(slug));
  if (missing.length > 0) {
    fail(`watchlist slugs missing from board: ${missing.join(', ')}`);
  }
  return (
    `snapshot ok: ${snapshot.protocols.length} protocols, ` +
    `watchlist ${snapshot.watchlist.length}/${snapshot.watchlist.length} covered`
  );
}

/** PNG pixel dimensions from the IHDR chunk, or null if not a PNG. */
function pngDimensions(bytes: Buffer): { width: number; height: number } | null {
  const magic = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length < 24 || !magic.every((b, i) => bytes[i] === b)) {
    return null;
  }
  return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

/**
 * The submit screenshots: cover, detail and filtered views of the
 * running dashboard, each within the gate's count, byte and pixel
 * caps. Names sort so the cover is first, as the dossier requires.
 */
function screenshotNames(): string[] {
  const dir = join(SOURCE_ROOT, 'screenshots');
  if (!existsSync(dir)) fail('missing screenshots/ directory');
  const names = readdirSync(dir)
    .filter((name) => !name.startsWith('.'))
    .sort();
  if (names.length < 3 || names.length > SCREENSHOT_MAX_COUNT) {
    fail(`screenshots/ must hold 3 to 4 images, found ${names.length}`);
  }
  for (const name of names) {
    const bytes = readSource(join('screenshots', name));
    if (bytes.length > SCREENSHOT_MAX_BYTES) {
      fail(`screenshots/${name} is ${bytes.length} bytes, over 512 KiB`);
    }
    const dims = pngDimensions(bytes);
    if (!dims) fail(`screenshots/${name} is not a whole PNG`);
    const longSide = Math.max(dims.width, dims.height);
    const shortSide = Math.min(dims.width, dims.height);
    if (longSide > SCREENSHOT_LONG_SIDE_MAX) {
      fail(`screenshots/${name} long side ${longSide} exceeds 1440`);
    }
    if (shortSide < SCREENSHOT_SHORT_SIDE_MIN) {
      fail(`screenshots/${name} short side ${shortSide} is under 800`);
    }
  }
  return names;
}

/** Copy one repository file into the output tree, byte for byte. */
function copyInto(relativePath: string, outDir: string): void {
  copyFileSync(join(SOURCE_ROOT, relativePath), join(outDir, relativePath));
}

function main(): void {
  const outDir = outputDirectory();

  // Frozen data first: refuse to package anything but the judged bytes.
  const boardBytes = readSource('board.json');
  const dataBytes = readSource('data.js');
  if (sha256(boardBytes) !== EXPECTED_BOARD_SHA256) {
    fail('board.json does not match the frozen v222 board checksum');
  }
  if (sha256(dataBytes) !== EXPECTED_DATA_SHA256) {
    fail('data.js does not match the frozen v222 data checksum');
  }
  const board = JSON.parse(boardBytes.toString('utf8')) as {
    rows: BoardRow[];
  };
  validateBoard(board.rows);
  const snapshotNote = validateAgainstSnapshot(board.rows);
  const shots = screenshotNames();
  for (const name of DASHBOARD_FILES) {
    const bytes = readSource(join('dashboard', name));
    const text = bytes.toString('utf8');
    if (/https?:\/\//.test(text) && name !== 'index.html') {
      fail(`dashboard/${name} names a network address`);
    }
  }

  // Write the output tree. Directories are created if missing; the
  // output directory itself is never removed or re-permissioned.
  mkdirSync(join(outDir, 'dashboard'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });
  writeFileSync(join(outDir, 'board.json'), boardBytes);
  writeFileSync(join(outDir, 'data.js'), dataBytes);
  for (const name of DASHBOARD_FILES) {
    copyInto(join('dashboard', name), outDir);
  }
  for (const name of shots) {
    copyInto(join('screenshots', name), outDir);
  }

  // Dossier last, from the output tree just written, with the same
  // caps the scorer rebuilds under, so the bytes compare equal.
  const dossier = buildDossier(outDir, {
    text_max_bytes: TEXT_MAX_BYTES,
    screenshots: { max: SCREENSHOT_MAX_COUNT, max_bytes: SCREENSHOT_MAX_BYTES },
    dashboard: { max_files: 400, max_bytes: 4194304 },
  });
  if (dossier.length > DOSSIER_MAX_BYTES) {
    fail(`dossier is ${dossier.length} bytes, over the 1.5 MiB gate cap`);
  }
  writeFileSync(join(outDir, 'dossier.json'), dossier);

  const boardSize = statSync(join(outDir, 'board.json')).size;
  process.stdout.write(
    [
      `token-radar v222: ${snapshotNote}`,
      `board.json ${boardSize} bytes sha256 ${sha256(boardBytes)}`,
      `data.js ${dataBytes.length} bytes sha256 ${sha256(dataBytes)}`,
      `dashboard ${DASHBOARD_FILES.length} files, screenshots ${shots.length} (${shots.join(', ')})`,
      `dossier.json ${dossier.length} bytes sha256 ${sha256(dossier)}`,
      `output ${outDir}`,
    ].join('\n') + '\n',
  );
}

main();
