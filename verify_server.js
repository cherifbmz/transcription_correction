'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');

const workspaceRoot = __dirname;
const pageFile = path.join(workspaceRoot, 'verification_step.html');
const backupSuffix = '.bak';

function safeFolderName(name) {
  if (!name || typeof name !== 'string') return '';
  try { name = decodeURIComponent(name); } catch (e) {}
  if (name === '..' || name === '.') return '';
  const safe = name.replace(/[/\\]/g, '');
  return safe;
}

function getDatasetRoot(folder) {
  if (!folder) return null;
  const datasetPath = path.join(workspaceRoot, folder);
  // Try metadata.csv first, then metadata_filtered.csv
  let csvPath = path.join(datasetPath, 'metadata.csv');
  if (!fs.existsSync(csvPath)) {
    csvPath = path.join(datasetPath, 'metadata_filtered.csv');
  }
  const wavsPath = path.join(datasetPath, 'wavs');
  try {
    if (fs.statSync(datasetPath).isDirectory() &&
      fs.existsSync(csvPath) &&
      fs.statSync(wavsPath).isDirectory()) {
      return { datasetPath, csvPath, wavsPath };
    }
  } catch (e) { }
  return null;
}

function getVerificationCachePath(datasetPath) {
  return path.join(datasetPath, 'verification_cache.json');
}

function readVerificationCache(datasetPath) {
  const cachePath = getVerificationCachePath(datasetPath);
  if (fs.existsSync(cachePath)) {
    try {
      return JSON.parse(fs.readFileSync(cachePath, 'utf8') || '{}');
    } catch (e) {
      return {};
    }
  }
  return {};
}

function writeVerificationCache(datasetPath, cache) {
  const cachePath = getVerificationCachePath(datasetPath);
  fs.writeFileSync(cachePath, JSON.stringify(cache, null, 2), 'utf8');
}

function detectDelimiter(lines) {
  // Check the first few non-empty lines (skip potential headers)
  for (const line of lines) {
    if (line.includes('|')) return '|';
    if (line.includes(',')) return ',';
  }
  return '|'; // default fallback
}

function isHeaderRow(line) {
  // Skip rows that look like CSV headers (e.g. "Column1,Column2")
  const lower = line.toLowerCase();
  return lower.startsWith('column') || lower.startsWith('"column');
}

function parseCsvLine(line, delimiter) {
  // Handle quoted fields for comma-delimited CSVs
  if (delimiter === ',') {
    const result = [];
    let current = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && i + 1 < line.length && line[i + 1] === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === delimiter && !inQuotes) {
        result.push(current);
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current);
    return result;
  }
  // For pipe delimiter, simple split
  return line.split(delimiter);
}

function readCsvRows(csvPath) {
  const raw = fs.readFileSync(csvPath, 'utf8');
  const lines = raw.split(/\r?\n/).filter(Boolean);
  const delimiter = detectDelimiter(lines);
  console.log(`نوع الفاصل المكتشف: "${delimiter === '|' ? 'pipe' : 'comma'}" في ${path.basename(csvPath)}`);

  const rows = [];
  for (const line of lines) {
    // Skip header rows
    if (isHeaderRow(line)) continue;

    const parts = parseCsvLine(line, delimiter);
    const id = (parts[0] || '').trim();
    const text = parts.slice(1).join(delimiter === '|' ? '|' : ',').trim();

    // Skip rows with empty id
    if (!id) continue;

    rows.push({ id, text });
  }

  // Store detected delimiter for writing later
  readCsvRows._lastDelimiter = delimiter;
  return rows;
}

function writeCsvRows(csvPath, rows) {
  const backupPath = csvPath + backupSuffix;
  if (fs.existsSync(csvPath)) {
    fs.copyFileSync(csvPath, backupPath);
  }
  // Use the delimiter that was detected when reading
  const delimiter = readCsvRows._lastDelimiter || '|';
  const content = rows.map(row => `${row.id}${delimiter}${row.text}`).join('\n') + '\n';
  fs.writeFileSync(csvPath, content, 'utf8');
}

function listDatasets() {
  const entries = fs.readdirSync(workspaceRoot, { withFileTypes: true });
  const folders = entries
    .filter(entry => entry.isDirectory())
    .map(entry => entry.name)
    .filter(name => {
      const valid = getDatasetRoot(name) !== null;
      if (!valid) {
        console.log(`تخطي المجلد: ${name} (لا يحتوي على metadata_filtered.csv أو metadata.csv و wavs)`);
      } else {
        console.log(`وجد مجلد صالح: ${name}`);
      }
      return valid;
    });
  console.log(`المجلدات الصالحة: ${folders.join(', ') || 'لا توجد'}`);
  return folders;
}

function serveStatic(filePath, res, contentType) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('غير موجود');
      return;
    }
    res.writeHead(200, { 'Content-Type': contentType });
    res.end(data);
  });
}

function getMimeType(name) {
  if (name.endsWith('.html')) return 'text/html; charset=utf-8';
  if (name.endsWith('.js')) return 'application/javascript; charset=utf-8';
  if (name.endsWith('.css')) return 'text/css; charset=utf-8';
  if (name.endsWith('.wav')) return 'audio/wav';
  if (name.endsWith('.json')) return 'application/json; charset=utf-8';
  return 'application/octet-stream';
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => { body += chunk; });
    req.on('end', () => {
      try {
        resolve(JSON.parse(body || '{}'));
      } catch (error) {
        reject(error);
      }
    });
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const pathname = parsed.pathname;

  if (pathname === '/' || pathname === '/verification_step.html') {
    serveStatic(pageFile, res, getMimeType(pageFile));
    return;
  }

  if (pathname === '/datasets' && req.method === 'GET') {
    try {
      console.log('طلب قائمة المجلدات...');
      const folders = listDatasets();
      console.log(`إرسال ${folders.length} مجلد(ات)`);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ folders, default: folders[0] || '' }));
    } catch (error) {
      console.error('خطأ في /datasets:', error);
      res.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  if (pathname === '/data' && req.method === 'GET') {
    try {
      const folder = parsed.query.folder;
      const ds = getDatasetRoot(folder);
      if (!ds) throw new Error('المجلد غير صالح أو غير موجود');
      const rows = readCsvRows(ds.csvPath);
      const cache = readVerificationCache(ds.datasetPath);
      const rowsWithStatus = rows.map(row => {
        const entry = cache[row.id];
        const doneFlag = (entry === true) || (entry && typeof entry === 'object' && entry.done === true);
        const durationVal = (entry && typeof entry === 'object' && typeof entry.duration === 'number') ? entry.duration : undefined;
        return { ...row, done: !!doneFlag, duration: durationVal };
      });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(rowsWithStatus));
    } catch (error) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  if (pathname === '/save' && req.method === 'POST') {
    try {
      const payload = await parseBody(req);
      const ds = getDatasetRoot(payload.folder);
      if (!ds) throw new Error('المجلد غير صالح أو غير موجود');
      const rows = readCsvRows(ds.csvPath);
      const target = rows.find(r => r.id === payload.id);
      if (!target) throw new Error('هذا المعرف غير موجود');
      target.text = String(payload.text || '').trim();
      writeCsvRows(ds.csvPath, rows);

      // Save to verification cache
      const cache = readVerificationCache(ds.datasetPath);
      const existing = cache[payload.id];
      const durationVal = (typeof payload.duration === 'number') ? payload.duration : (existing && typeof existing === 'object' && typeof existing.duration === 'number' ? existing.duration : undefined);
      if (typeof durationVal === 'number') {
        cache[payload.id] = { done: true, duration: durationVal };
      } else {
        cache[payload.id] = true;
      }
      writeVerificationCache(ds.datasetPath, cache);

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true }));
    } catch (error) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: error.message }));
    }
    return;
  }

  if (pathname === '/mark-done' && req.method === 'POST') {
    try {
      const payload = await parseBody(req);
      const ds = getDatasetRoot(payload.folder);
      if (!ds) throw new Error('المجلد غير صالح أو غير موجود');

      const cache = readVerificationCache(ds.datasetPath);
      // Preserve duration if provided or existing
      const existing = cache[payload.id];
      const durationVal = (typeof payload.duration === 'number') ? payload.duration : (existing && typeof existing === 'object' && typeof existing.duration === 'number' ? existing.duration : undefined);
      if (typeof durationVal === 'number') {
        cache[payload.id] = { done: !!payload.done, duration: durationVal };
      } else {
        cache[payload.id] = !!payload.done;
      }
      writeVerificationCache(ds.datasetPath, cache);

      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true }));
    } catch (error) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: error.message }));
    }
    return;
  }

  if (pathname === '/delete' && req.method === 'POST') {
    try {
      const payload = await parseBody(req);
      const ds = getDatasetRoot(payload.folder);
      if (!ds) throw new Error('المجلد غير صالح أو غير موجود');
      const rows = readCsvRows(ds.csvPath);
      const index = rows.findIndex(r => r.id === payload.id);
      if (index === -1) throw new Error('هذا المعرف غير موجود');
      const removed = rows.splice(index, 1)[0];
      writeCsvRows(ds.csvPath, rows);

      // Remove from cache
      const cache = readVerificationCache(ds.datasetPath);
      delete cache[payload.id];
      writeVerificationCache(ds.datasetPath, cache);

      const cleanId = removed.id.replace(/^.*[/\\]/, '');
      const audioFileName = cleanId.toLowerCase().endsWith('.wav') ? cleanId : `${cleanId}.wav`;
      const audioPath = path.join(ds.wavsPath, audioFileName);
      if (fs.existsSync(audioPath)) fs.unlinkSync(audioPath);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true }));
    } catch (error) {
      res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: false, error: error.message }));
    }
    return;
  }

  if (pathname.startsWith('/wavs/')) {
    const fragments = pathname.split('/').filter(Boolean);
    if (fragments.length >= 3 && fragments[0] === 'wavs') {
      const folder = safeFolderName(fragments[1]);
      let rawFileName = fragments[fragments.length - 1];
      try { rawFileName = decodeURIComponent(rawFileName); } catch (e) {}
      const fileName = path.basename(rawFileName);
      const ds = getDatasetRoot(folder);
      if (ds) {
        const target = path.join(ds.wavsPath, fileName);
        if (fs.existsSync(target) && target.startsWith(ds.wavsPath)) {
          serveStatic(target, res, getMimeType(fileName));
          return;
        }
      }
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('ملف الصوت غير موجود');
    return;
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('المسار غير موجود');
});

const port = process.env.PORT || 3000;
server.listen(port, () => {
  console.log(`\n=== خادم التحقق ===`);
  console.log(`يعمل على http://localhost:${port}/`);
  console.log(`مسار الجذر: ${workspaceRoot}`);
  console.log(`\nالمجلدات الموجودة:`);
  try {
    const entries = fs.readdirSync(workspaceRoot, { withFileTypes: true });
    entries.filter(e => e.isDirectory()).forEach(e => {
      console.log(`  - ${e.name}`);
    });
  } catch (e) {
    console.log('  لا يمكن قراءة المجلدات');
  }
  console.log(`\n`);
});
