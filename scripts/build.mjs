import { promises as fs } from 'node:fs';
import path from 'node:path';
import { createWriteStream } from 'node:fs';
import zlib from 'node:zlib';

const ROOT = path.resolve(process.cwd());
const EXT = path.join(ROOT, 'extension');
const DIST = path.join(ROOT, 'dist');
const BUILD = path.join(ROOT, '.build');

const manifest = JSON.parse(await fs.readFile(path.join(EXT, 'manifest.json'), 'utf8'));
const VERSION = manifest.version;

const TARGETS = ['chrome', 'firefox', 'edge', 'opera'];

function manifestFor(target) {
  const m = structuredClone(manifest);
  if (target === 'firefox') {
    m.browser_specific_settings = {
      gecko: {
        id: 'clearfeed@vtuli8709.github.io',
        strict_min_version: '121.0'
      }
    };
  }
  return m;
}

async function rmrf(p) { await fs.rm(p, { recursive: true, force: true }); }
async function mkdirp(p) { await fs.mkdir(p, { recursive: true }); }
async function copyDir(src, dst) {
  await fs.cp(src, dst, { recursive: true });
}

async function collectFiles(dir, base = dir) {
  const out = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...await collectFiles(full, base));
    else out.push({ full, rel: path.relative(base, full).replace(/\\/g, '/') });
  }
  return out;
}

// Minimal ZIP writer (STORE method, no compression) using Node buffers.
function createZip(files) {
  // files: [{name, data: Buffer}]
  const locals = [];
  const central = [];
  let offset = 0;
  for (const f of files) {
    const nameBuf = Buffer.from(f.name, 'utf8');
    const data = f.data;
    const crc = crc32(data);
    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4); // version needed
    localHeader.writeUInt16LE(0, 6); // flags
    localHeader.writeUInt16LE(0, 8); // method STORE
    localHeader.writeUInt16LE(0, 10); // mod time
    localHeader.writeUInt16LE(0, 12); // mod date
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(data.length, 18);
    localHeader.writeUInt32LE(data.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);
    locals.push({ header: localHeader, name: nameBuf, data, crc });
    offset += localHeader.length + nameBuf.length + data.length;
  }

  // Build output
  const chunks = [];
  let off = 0;
  const offsets = [];
  for (const f of locals) {
    offsets.push(off);
    chunks.push(f.header, f.name, f.data);
    off += f.header.length + f.name.length + f.data.length;
  }
  // central directory
  const centralStart = off;
  locals.forEach((f, i) => {
    const nameBuf = Buffer.from(files[i].name, 'utf8');
    const cd = Buffer.alloc(46);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(0, 8);
    cd.writeUInt16LE(0, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0, 14);
    cd.writeUInt32LE(f.crc, 16);
    cd.writeUInt32LE(f.data.length, 20);
    cd.writeUInt32LE(f.data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offsets[i], 42);
    chunks.push(cd, nameBuf);
    off += cd.length + nameBuf.length;
  });
  const centralSize = off - centralStart;
  // EOCD
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(centralStart, 16);
  eocd.writeUInt16LE(0, 20);
  chunks.push(eocd);
  return Buffer.concat(chunks);
}

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let k = 0; k < 8; k++) crc = (crc & 1) ? (0xedb88320 ^ (crc >>> 1)) : (crc >>> 1);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

await rmrf(BUILD);
await rmrf(DIST);
await mkdirp(DIST);

for (const target of TARGETS) {
  const dir = path.join(BUILD, target);
  await mkdirp(dir);
  await copyDir(EXT, dir);
  // remove original manifest, write variant
  await fs.rm(path.join(dir, 'manifest.json'), { force: true });
  await fs.writeFile(path.join(dir, 'manifest.json'), JSON.stringify(manifestFor(target), null, 2) + '\n');

  const collected = await collectFiles(dir);
  const zipFiles = [];
  for (const c of collected) {
    const data = await fs.readFile(c.full);
    zipFiles.push({ name: c.rel, data });
  }
  const zip = createZip(zipFiles);
  const out = path.join(DIST, `clearfeed-${VERSION}-${target}.zip`);
  await fs.writeFile(out, zip);
  console.log('built', out, zipFiles.length, 'files');
}

// Also produce a combined "all" zip containing each target folder? Skip; release multiple zips.
console.log('Done. Artifacts in dist/');
