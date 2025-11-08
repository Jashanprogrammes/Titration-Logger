(() => {
    const form = document.getElementById('titrationForm');
    const runsBody = document.getElementById('runsBody');
    const searchInput = document.getElementById('search');
    const exportBtn = document.getElementById('exportBtn');
    const exportJsonBtn = document.getElementById('exportJsonBtn');
    const importInput = document.getElementById('importInput');
    const importJsonInput = document.getElementById('importJsonInput');
    const clearAllBtn = document.getElementById('clearAllBtn');

    /** Storage helpers (backend with fallback to localStorage) **/
    const STORAGE_KEY = 'titration_runs_v1';
    let useBackend = false;
    let currentRuns = [];

    async function tryBackend() {
        try {
            const res = await fetch('/api/runs', { method: 'GET' });
            if (!res.ok) throw new Error('bad');
            useBackend = true;
            return await res.json();
        } catch {
            useBackend = false;
            return loadRunsLocal();
        }
    }

    function loadRunsLocal() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            return raw ? JSON.parse(raw) : [];
        } catch (e) {
            console.error('Failed to load runs', e);
            return [];
        }
    }

    async function saveRuns(runs) {
        currentRuns = runs.slice();
        if (useBackend) {
            try {
                const res = await fetch('/api/runs', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(currentRuns),
                });
                if (!res.ok) throw new Error('post failed');
                return;
            } catch (e) {
                console.warn('Backend save failed, falling back to localStorage', e);
                useBackend = false;
            }
        }
        localStorage.setItem(STORAGE_KEY, JSON.stringify(currentRuns));
    }

    /** Domain helpers **/
    function computeAnalyteConcentration({ molarity, volume, sampleVolume, n, m }) {
        const cT = Number(molarity);
        const VT = Number(volume) / 1000; // mL -> L
        const VA = Number(sampleVolume) / 1000; // mL -> L
        const nSto = Number(n);
        const mSto = Number(m);
        if (cT <= 0 || VT <= 0 || VA <= 0 || nSto <= 0 || mSto <= 0) return NaN;
        // c_A = (n/m) * (c_T * V_T / V_A)
        return (nSto / mSto) * (cT * (VT / VA));
    }

    function formatNumber(x, digits = 4) {
        const num = Number(x);
        if (!isFinite(num)) return '';
        return num.toFixed(digits).replace(/\.0+$/, '');
    }

    /** UI rendering **/
    function render(runs, q = '') {
        const query = q.trim().toLowerCase();
        const filtered = !query
            ? runs
            : runs.filter(r =>
                [r.analyte, r.titrant, r.notes]
                    .filter(Boolean)
                    .some(v => String(v).toLowerCase().includes(query))
              );

        runsBody.innerHTML = '';
        if (filtered.length === 0) {
            const tr = document.createElement('tr');
            const td = document.createElement('td');
            td.colSpan = 10; td.style.color = '#9aa3bd';
            td.textContent = 'No runs yet. Add your first above!';
            tr.appendChild(td); runsBody.appendChild(tr);
            return;
        }

        for (const run of filtered) {
            const tr = document.createElement('tr');
            const ca = computeAnalyteConcentration(run);

            tr.innerHTML = `
                <td>${escapeHtml(run.date)}</td>
                <td>${escapeHtml(run.analyte)}</td>
                <td>${escapeHtml(run.titrant)}</td>
                <td>${formatNumber(run.molarity, 4)}</td>
                <td>${formatNumber(run.volume, 2)}</td>
                <td>${formatNumber(run.sampleVolume, 2)}</td>
                <td><span class="pill">${run.n}:${run.m}</span></td>
                <td>${isFinite(ca) ? formatNumber(ca, 5) : '-'}</td>
                <td>${escapeHtml(run.notes || '')}</td>
                <td>
                    <div class="row-actions">
                        <button class="icon-btn" data-action="edit" data-id="${run.id}">Edit</button>
                        <button class="icon-btn" data-action="delete" data-id="${run.id}">Delete</button>
                    </div>
                </td>`;

            runsBody.appendChild(tr);
        }
    }

    function escapeHtml(s) {
        return String(s)
            .replaceAll('&', '&amp;')
            .replaceAll('<', '&lt;')
            .replaceAll('>', '&gt;');
    }

    /** Event handlers **/
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        const run = {
            id: crypto.randomUUID(),
            date: fd.get('date') || new Date().toISOString().slice(0,10),
            analyte: String(fd.get('analyte') || '').trim(),
            titrant: String(fd.get('titrant') || '').trim(),
            molarity: Number(fd.get('molarity')),
            volume: Number(fd.get('volume')),
            sampleVolume: Number(fd.get('sampleVolume')),
            n: Number(fd.get('n')) || 1,
            m: Number(fd.get('m')) || 1,
            notes: String(fd.get('notes') || '').trim(),
        };

        const errors = validate(run);
        if (errors.length) {
            alert('Please fix: \n' + errors.join('\n'));
            return;
        }

        const runs = currentRuns.slice();
        runs.unshift(run);
        await saveRuns(runs);
        form.reset();
        // keep default n:m
        document.getElementById('n').value = 1;
        document.getElementById('m').value = 1;
        render(currentRuns, searchInput.value);
    });

    function validate(run) {
        const errs = [];
        if (!run.analyte) errs.push('Analyte is required');
        if (!run.titrant) errs.push('Titrant is required');
        if (!(run.molarity > 0)) errs.push('Molarity must be > 0');
        if (!(run.volume > 0)) errs.push('Titrant volume must be > 0');
        if (!(run.sampleVolume > 0)) errs.push('Sample volume must be > 0');
        if (!(run.n > 0 && Number.isInteger(run.n))) errs.push('n must be a positive integer');
        if (!(run.m > 0 && Number.isInteger(run.m))) errs.push('m must be a positive integer');
        return errs;
    }

    runsBody.addEventListener('click', async (e) => {
        const target = e.target;
        if (!(target instanceof HTMLElement)) return;
        const action = target.getAttribute('data-action');
        const id = target.getAttribute('data-id');
        if (!action || !id) return;

        const runs = currentRuns.slice();
        const index = runs.findIndex(r => r.id === id);
        if (index < 0) return;

        if (action === 'delete') {
            if (confirm('Delete this run?')) {
                runs.splice(index, 1);
                await saveRuns(runs);
                render(currentRuns, searchInput.value);
            }
        } else if (action === 'edit') {
            const r = runs[index];
            const updated = promptEdit(r);
            if (updated) {
                runs[index] = { ...r, ...updated };
                await saveRuns(runs);
                render(currentRuns, searchInput.value);
            }
        }
    });

    function promptEdit(run) {
        const fields = [
            ['date', run.date],
            ['analyte', run.analyte],
            ['titrant', run.titrant],
            ['molarity', run.molarity],
            ['volume', run.volume],
            ['sampleVolume', run.sampleVolume],
            ['n', run.n],
            ['m', run.m],
            ['notes', run.notes || ''],
        ];
        const entries = {};
        for (const [k, v] of fields) {
            const val = prompt(`Edit ${k}:`, String(v ?? ''));
            if (val === null) return null; // cancel
            entries[k] = val;
        }
        const updated = {
            date: entries.date,
            analyte: String(entries.analyte).trim(),
            titrant: String(entries.titrant).trim(),
            molarity: Number(entries.molarity),
            volume: Number(entries.volume),
            sampleVolume: Number(entries.sampleVolume),
            n: Number(entries.n),
            m: Number(entries.m),
            notes: String(entries.notes).trim(),
        };
        const errs = validate(updated);
        if (errs.length) { alert('Invalid edits:\n' + errs.join('\n')); return null; }
        return updated;
    }

    searchInput.addEventListener('input', () => {
        render(currentRuns, searchInput.value);
    });

    exportBtn.addEventListener('click', () => {
        const runs = loadRuns();
        const header = ['date','analyte','titrant','molarity','volume','sampleVolume','n','m','notes'];
        const rows = runs.map(r => header.map(h => csvEscape(r[h] ?? '')));
        const csv = [header.join(','), ...rows.map(r => r.join(','))].join('\n');
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'titration_runs.csv';
        document.body.appendChild(a); a.click(); a.remove();
        URL.revokeObjectURL(url);
    });

    exportJsonBtn.addEventListener('click', () => {
        const runs = loadRuns();
        const blob = new Blob([JSON.stringify(runs, null, 2)], { type: 'application/json;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = 'titration_runs.json';
        document.body.appendChild(a); a.click(); a.remove();
        URL.revokeObjectURL(url);
    });

    function csvEscape(value) {
        const s = String(value ?? '');
        if (/[",\n]/.test(s)) return '"' + s.replaceAll('"', '""') + '"';
        return s;
    }

    importInput.addEventListener('change', async () => {
        const file = importInput.files && importInput.files[0];
        if (!file) return;
        const text = await file.text();
        const imported = parseCsv(text);
        if (!Array.isArray(imported)) { alert('Invalid CSV file'); return; }
        const runs = currentRuns.slice();
        // Merge by pushing new with fresh IDs
        for (const r of imported) {
            runs.unshift({ ...r, id: crypto.randomUUID() });
        }
        await saveRuns(runs);
        render(currentRuns, searchInput.value);
        importInput.value = '';
    });

    importJsonInput.addEventListener('change', async () => {
        const file = importJsonInput.files && importJsonInput.files[0];
        if (!file) return;
        try {
            const text = await file.text();
            const data = JSON.parse(text);
            if (!Array.isArray(data)) throw new Error('Root is not an array');
            const runs = currentRuns.slice();
            for (const maybe of data) {
                const r = normalizeJsonRun(maybe);
                if (!r) continue;
                const errs = validate(r);
                if (errs.length) continue;
                runs.unshift({ ...r, id: crypto.randomUUID() });
            }
            await saveRuns(runs);
            render(currentRuns, searchInput.value);
        } catch (e) {
            alert('Invalid JSON file');
        } finally {
            importJsonInput.value = '';
        }
    });

    function normalizeJsonRun(obj) {
        if (!obj || typeof obj !== 'object') return null;
        const r = {
            date: obj.date || new Date().toISOString().slice(0,10),
            analyte: String(obj.analyte || '').trim(),
            titrant: String(obj.titrant || '').trim(),
            molarity: Number(obj.molarity),
            volume: Number(obj.volume),
            sampleVolume: Number(obj.sampleVolume),
            n: Number(obj.n || 1),
            m: Number(obj.m || 1),
            notes: String(obj.notes || '').trim(),
        };
        return r;
    }

    function parseCsv(text) {
        const lines = text.split(/\r?\n/).filter(Boolean);
        if (lines.length === 0) return [];
        const header = lines[0].split(',').map(h => h.trim());
        const expected = ['date','analyte','titrant','molarity','volume','sampleVolume','n','m','notes'];
        if (header.join(',') !== expected.join(',')) return null;
        const rows = [];
        for (let i = 1; i < lines.length; i++) {
            const cols = splitCsvLine(lines[i]);
            if (cols.length !== expected.length) continue;
            const obj = {
                date: cols[0],
                analyte: cols[1],
                titrant: cols[2],
                molarity: Number(cols[3]),
                volume: Number(cols[4]),
                sampleVolume: Number(cols[5]),
                n: Number(cols[6]),
                m: Number(cols[7]),
                notes: cols[8],
            };
            const errs = validate(obj);
            if (errs.length) continue;
            rows.push(obj);
        }
        return rows;
    }

    function splitCsvLine(line) {
        const out = [];
        let cur = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
            const ch = line[i];
            if (inQuotes) {
                if (ch === '"') {
                    if (line[i+1] === '"') { cur += '"'; i++; }
                    else { inQuotes = false; }
                } else { cur += ch; }
            } else {
                if (ch === ',') { out.push(cur); cur = ''; }
                else if (ch === '"') { inQuotes = true; }
                else { cur += ch; }
            }
        }
        out.push(cur);
        return out;
    }

    clearAllBtn.addEventListener('click', async () => {
        if (!confirm('Clear all runs? This cannot be undone.')) return;
        if (useBackend) {
            try {
                const res = await fetch('/api/runs', { method: 'DELETE' });
                if (!res.ok) throw new Error('delete failed');
            } catch (e) {
                console.warn('Backend clear failed, falling back to localStorage');
                useBackend = false;
            }
        }
        if (!useBackend) localStorage.removeItem(STORAGE_KEY);
        currentRuns = [];
        render(currentRuns, searchInput.value);
    });

    // Initialize
    document.getElementById('date').valueAsDate = new Date();
    (async () => {
        currentRuns = await tryBackend();
        render(currentRuns);
    })();
})();


