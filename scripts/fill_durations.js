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

  // Read metadata.csv or metadata_filtered.csv to get exact row.id keys
  const csvKeys = new Set();
  let csvPath = path.join(dataset, 'metadata.csv');
  if (!fs.existsSync(csvPath)) {
    csvPath = path.join(dataset, 'metadata_filtered.csv');
  }
  if (fs.existsSync(csvPath)) {
    try {
      const content = fs.readFileSync(csvPath, 'utf8');
      const lines = content.split(/\r?\n/).filter(Boolean);
      for (const line of lines) {
        const lower = line.toLowerCase();
        if (lower.startsWith('column') || lower.startsWith('"column') || lower.startsWith('file_name')) continue;
        const parts = line.split(/[|,]/);
        const id = (parts[0] || '').trim();
        if (id) csvKeys.add(id);
      }
    } catch (e) {}
  }

  let updated = 0;
  console.log(`Found ${files.length} wav files. Scanning durations...`);
  for (const f of files) {
    const baseNameNoExt = path.basename(f, '.wav');

    // Collect all candidate keys that correspond to file f
    const matchingKeys = new Set();

    // Check CSV keys first
    for (const key of csvKeys) {
      const keyBaseName = path.basename(key);
      const keyBaseNoExt = path.basename(key, '.wav');
      if (key === f || key === baseNameNoExt || keyBaseName === f || keyBaseNoExt === baseNameNoExt) {
        matchingKeys.add(key);
      }
    }

    // Check existing cache keys
    for (const key of Object.keys(cache)) {
      const keyBaseName = path.basename(key);
      const keyBaseNoExt = path.basename(key, '.wav');
      if (key === f || key === baseNameNoExt || keyBaseName === f || keyBaseNoExt === baseNameNoExt) {
        matchingKeys.add(key);
      }
    }

    // Fallback if no keys matched CSV or cache
    if (matchingKeys.size === 0) {
      const useWav = csvKeys.size > 0 ? Array.from(csvKeys).some(k => k.endsWith('.wav')) : true;
      matchingKeys.add(useWav ? f : baseNameNoExt);
    }

    try {
      const p = path.join(wavs, f);
      const d = parseWavDuration(p);
      if (d == null || !isFinite(d)) {
        console.warn(`Could not parse duration for ${f}`);
        continue;
      }
      const secs = Math.round(d);

      for (const targetKey of matchingKeys) {
        const current = cache[targetKey];
        if (current && typeof current === 'object') {
          if (current.duration !== secs) {
            cache[targetKey].duration = secs;
            updated++;
          }
        } else if (current === true || current === false || current == null) {
          if (current === true) cache[targetKey] = { done: true, duration: secs };
          else cache[targetKey] = { duration: secs };
          updated++;
        }
      }
    } catch (e) {
      console.error('Error reading', f, e.message);
    }
  }

  // Clean up orphan keys (e.g. "chunk_0001.wav" when "wavs/chunk_0001.wav" is the real CSV key)
  if (csvKeys.size > 0) {
    for (const key of Object.keys(cache)) {
      if (!csvKeys.has(key)) {
        // If there's an exact CSV key matching this orphan key, merge and delete orphan
        const matchingCsvKey = Array.from(csvKeys).find(ck => path.basename(ck) === path.basename(key) || path.basename(ck, '.wav') === path.basename(key, '.wav'));
        if (matchingCsvKey && matchingCsvKey !== key) {
          const orphanVal = cache[key];
          const primaryVal = cache[matchingCsvKey];
          
          let isDone = false;
          let dur = undefined;

          if (primaryVal === true || (primaryVal && primaryVal.done)) isDone = true;
          if (orphanVal === true || (orphanVal && orphanVal.done)) isDone = true;

          if (primaryVal && typeof primaryVal === 'object' && typeof primaryVal.duration === 'number') dur = primaryVal.duration;
          else if (orphanVal && typeof orphanVal === 'object' && typeof orphanVal.duration === 'number') dur = orphanVal.duration;

          cache[matchingCsvKey] = dur !== undefined ? { done: isDone, duration: dur } : isDone;
          delete cache[key];
        }
      }
    }
  }

  writeCache(cachePath, cache);
  console.log(`Updated durations for ${updated} entries. Wrote ${cachePath}`);
}

main();
