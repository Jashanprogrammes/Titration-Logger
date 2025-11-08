import fs from 'fs';
import path from 'path';
import express from 'express';
import cors from 'cors';

const app = express();
const PORT = process.env.PORT || 5174;
const DATA_FILE = path.join(process.cwd(), 'runs.json');

app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use(express.static(process.cwd()));

function readRuns() {
  try {
    if (!fs.existsSync(DATA_FILE)) return [];
    const txt = fs.readFileSync(DATA_FILE, 'utf-8');
    const data = JSON.parse(txt);
    return Array.isArray(data) ? data : [];
  } catch (e) {
    console.error('readRuns failed', e);
    return [];
  }
}

function writeRuns(runs) {
  try {
    fs.writeFileSync(DATA_FILE, JSON.stringify(runs, null, 2));
    return true;
  } catch (e) {
    console.error('writeRuns failed', e);
    return false;
  }
}

app.get('/api/runs', (req, res) => {
  res.json(readRuns());
});

app.post('/api/runs', (req, res) => {
  const body = req.body;
  if (!Array.isArray(body)) return res.status(400).json({ error: 'Expected array of runs' });
  // naive validation
  const cleaned = body.map(r => ({
    id: String(r.id || ''),
    date: String(r.date || ''),
    analyte: String(r.analyte || ''),
    titrant: String(r.titrant || ''),
    molarity: Number(r.molarity),
    volume: Number(r.volume),
    sampleVolume: Number(r.sampleVolume),
    n: Number(r.n || 1),
    m: Number(r.m || 1),
    notes: String(r.notes || ''),
  }));
  if (!writeRuns(cleaned)) return res.status(500).json({ error: 'Write failed' });
  res.json({ ok: true });
});

app.delete('/api/runs', (req, res) => {
  if (!writeRuns([])) return res.status(500).json({ error: 'Write failed' });
  res.json({ ok: true });
});

app.listen(PORT, () => {
  console.log(`Titration server running on http://localhost:${PORT}`);
});

