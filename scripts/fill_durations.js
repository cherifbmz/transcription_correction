'use strict';
const fs = require('fs');
const path = require('path');

function readUIntLE(buf, offset, byteLength) {
  let val = 0;
  for (let i = 0; i < byteLength; i++) {
    val |= buf[offset + i] << (8 * i);
  }
  return val >>> 0;
}

function parseWavDuration(filePath) {
  const fd = fs.openSync(filePath, 'r');
  const stat = fs.fstatSync(fd);
  const maxRead = Math.min(stat.size, 128 * 1024);
  const buf = Buffer.alloc(maxRead);
  fs.readSync(fd, buf, 0, maxRead, 0);
  fs.closeSync(fd);

  // RIFF header
  if (buf.toString('ascii', 0, 4) !== 'RIFF') return null;
  // find fmt chunk
  let offset = 12;
  let fmt = null;
  let dataSize = null;
  while (offset + 8 <= buf.length) {
    const chunkId = buf.toString('ascii', offset, offset + 4);
    const chunkSize = readUIntLE(buf, offset + 4, 4);
    const chunkDataStart = offset + 8;
    if (chunkId === 'fmt ') {
      const audioFormat = readUIntLE(buf, chunkDataStart + 0, 2);
      const numChannels = readUIntLE(buf, chunkDataStart + 2, 2);
      const sampleRate = readUIntLE(buf, chunkDataStart + 4, 4);
      const byteRate = readUIntLE(buf, chunkDataStart + 8, 4);
      const blockAlign = readUIntLE(buf, chunkDataStart + 12, 2);
      const bitsPerSample = readUIntLE(buf, chunkDataStart + 14, 2);
      fmt = { audioFormat, numChannels, sampleRate, byteRate, blockAlign, bitsPerSample };
    } else if (chunkId === 'data') {
      dataSize = chunkSize;
      break; // data chunk found, enough
    }
    offset = chunkDataStart + chunkSize;
  }

  if (!fmt || dataSize == null) return null;
  const bytesPerSample = fmt.bitsPerSample / 8;
  const duration = dataSize / (fmt.sampleRate * fmt.numChannels * bytesPerSample);
  return duration;
}

function loadCache(cachePath) {
  if (!fs.existsSync(cachePath)) return {};
  try { return JSON.parse(fs.readFileSync(cachePath, 'utf8') || '{}'); } catch (e) { return {}; }
}

function writeCache(cachePath, cache) {
  const backup = cachePath + '.bak';
  if (fs.existsSync(cachePath)) fs.copyFileSync(cachePath, backup);
  fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2), 'utf8');
}

function main() {
  const args = process.argv.slice(2);
  const folder = args[0] || 'audio1';
  const workspace = path.resolve(__dirname, '..');
  const dataset = path.join(workspace, folder);
  const wavs = path.join(dataset, 'wavs');
  const cachePath = path.join(dataset, 'verification_cache.json');

  if (!fs.existsSync(dataset) || !fs.existsSync(wavs) || !fs.statSync(wavs).isDirectory()) {
    console.error('Dataset or wavs folder not found:', dataset);
    process.exit(1);
  }

  const files = fs.readdirSync(wavs).filter(f => f.endsWith('.wav'));
  if (files.length === 0) {
    console.error('No wav files found in', wavs);
    process.exit(1);
  }

  const cache = loadCache(cachePath);
  let updated = 0;
  console.log(`Found ${files.length} wav files. Scanning durations...`);
  for (const f of files) {
    const id = path.basename(f, '.wav');
    try {
      const p = path.join(wavs, f);
      const d = parseWavDuration(p);
      if (d == null || !isFinite(d)) {
        console.warn(`Could not parse duration for ${f}`);
        continue;
      }
      const secs = Math.round(d);
      const current = cache[id];
      if (current && typeof current === 'object') {
        if (current.duration !== secs) {
          cache[id].duration = secs;
          updated++;
        }
      } else if (current === true || current === false || current == null) {
        // preserve done flag if present
        if (current === true) cache[id] = { done: true, duration: secs };
        else cache[id] = { duration: secs };
        updated++;
      }
    } catch (e) {
      console.error('Error reading', f, e.message);
    }
  }

  writeCache(cachePath, cache);
  console.log(`Updated durations for ${updated} entries. Wrote ${cachePath}`);
}

main();
