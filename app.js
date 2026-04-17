/**
 * PixelPress — app.js
 * Client-side image optimization using Canvas API
 * All processing is done locally — no server uploads.
 */

'use strict';

/* ══════════════════════════════════
   STATE
   ══════════════════════════════════ */
const state = {
  files: [],            // Array of FileEntry objects
  selectedFormat: 'image/jpeg',
  totalSaved: 0,
  filesProcessed: 0,
};

/* ══════════════════════════════════
   DOM REFERENCES
   ══════════════════════════════════ */
const dom = {
  dropzone:       document.getElementById('dropzone'),
  fileInput:      document.getElementById('fileInput'),
  fileList:       document.getElementById('fileList'),
  optimizeBtn:    document.getElementById('optimizeBtn'),
  downloadBtn:    document.getElementById('downloadBtn'),
  actionBar:      document.getElementById('actionBar'),
  resultsSummary: document.getElementById('resultsSummary'),
  filesProcessed: document.getElementById('filesProcessed'),
  totalSaved:     document.getElementById('totalSaved'),
  avgRatio:       document.getElementById('avgRatio'),
  formatChips:    document.querySelectorAll('#formatChips .chip'),

  // Summary fields
  rFiles:     document.getElementById('rFiles'),
  rOriginal:  document.getElementById('rOriginal'),
  rOptimized: document.getElementById('rOptimized'),
  rSaved:     document.getElementById('rSaved'),

  // Settings
  quality:    document.getElementById('quality'),
  maxWidth:   document.getElementById('maxWidth'),
  keepAspect: document.getElementById('keepAspect'),
};

/* ══════════════════════════════════
   INIT
   ══════════════════════════════════ */
function init() {
  setupDropzone();
  setupFormatChips();
}

/* ══════════════════════════════════
   DROP ZONE
   ══════════════════════════════════ */
function setupDropzone() {
  dom.dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dom.dropzone.classList.add('drag-over');
  });

  dom.dropzone.addEventListener('dragleave', () => {
    dom.dropzone.classList.remove('drag-over');
  });

  dom.dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dom.dropzone.classList.remove('drag-over');
    const dropped = [...e.dataTransfer.files].filter(f => f.type.startsWith('image/'));
    addFiles(dropped);
  });

  dom.fileInput.addEventListener('change', () => {
    addFiles([...dom.fileInput.files]);
  });
}

/* ══════════════════════════════════
   FORMAT CHIPS
   ══════════════════════════════════ */
function setupFormatChips() {
  dom.formatChips.forEach(chip => {
    chip.addEventListener('click', () => {
      dom.formatChips.forEach(c => c.classList.remove('active'));
      chip.classList.add('active');
      state.selectedFormat = chip.dataset.fmt;
    });
  });
}

/* ══════════════════════════════════
   FILE MANAGEMENT
   ══════════════════════════════════ */

/**
 * Add new image files to the state and render them.
 * @param {File[]} newFiles
 */
function addFiles(newFiles) {
  newFiles.forEach(file => {
    const entry = {
      id:            generateId(),
      file,
      status:        'pending',
      originalSize:  file.size,
      optimizedBlob: null,
    };
    state.files.push(entry);
    renderFileItem(entry);
  });

  if (state.files.length > 0) {
    dom.actionBar.classList.add('visible');
    dom.optimizeBtn.disabled = false;
  }
}

/**
 * Remove a file entry by id.
 * @param {string} id
 */
function removeFile(id) {
  const idx = state.files.findIndex(f => f.id === id);
  if (idx > -1) state.files.splice(idx, 1);

  const el = document.getElementById('item-' + id);
  if (el) el.remove();

  if (state.files.length === 0) {
    dom.actionBar.classList.remove('visible');
    dom.optimizeBtn.disabled = true;
  }
}

/**
 * Clear all files and reset UI.
 */
function clearAll() {
  state.files = [];
  dom.fileList.innerHTML = '';
  dom.resultsSummary.classList.remove('visible');
  dom.downloadBtn.classList.remove('visible');
  dom.actionBar.classList.remove('visible');
  dom.fileInput.value = '';
  dom.optimizeBtn.textContent = '⚡ Optimize All';
  dom.optimizeBtn.disabled = true;
  updateGlobalStats(0, 0, null);
}

/* ══════════════════════════════════
   RENDER
   ══════════════════════════════════ */

/**
 * Render a file item row in the file list.
 * @param {Object} entry
 */
function renderFileItem(entry) {
  const ext = entry.file.name.split('.').pop().toUpperCase();
  const div = document.createElement('div');
  div.className = 'file-item';
  div.id = 'item-' + entry.id;

  div.innerHTML = `
    <div class="file-thumb" id="thumb-${entry.id}">📷</div>
    <div class="file-info">
      <div class="file-name">${escapeHtml(entry.file.name)}</div>
      <div class="file-meta">${formatBytes(entry.file.size)} · ${ext}</div>
      <div class="progress-bar-wrap">
        <div class="progress-bar-fill" id="prog-${entry.id}" style="width:0%"></div>
      </div>
    </div>
    <div class="file-status">
      <span class="status-badge status-pending" id="badge-${entry.id}">Pending</span>
      <div class="savings" id="savings-${entry.id}"></div>
    </div>
    <button class="remove-btn" title="Remove" onclick="removeFile('${entry.id}')">✕</button>
  `;

  dom.fileList.appendChild(div);
  loadThumbnail(entry.id, entry.file);
}

/**
 * Load and display a thumbnail preview for a file entry.
 * @param {string} id
 * @param {File} file
 */
function loadThumbnail(id, file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    const thumb = document.getElementById('thumb-' + id);
    if (thumb) {
      thumb.innerHTML = `<img src="${e.target.result}" alt="preview"/>`;
    }
  };
  reader.readAsDataURL(file);
}

/* ══════════════════════════════════
   OPTIMIZATION
   ══════════════════════════════════ */

/**
 * Optimize all pending/error files.
 */
async function optimizeAll() {
  const btn = dom.optimizeBtn;
  btn.disabled = true;
  btn.innerHTML = '<span class="spinner"></span> Optimizing…';

  const settings = getSettings();

  let totalOriginal  = 0;
  let totalOptimized = 0;
  let doneCount      = 0;

  for (const entry of state.files) {
    setBadge(entry.id, 'processing', 'Processing…');
    setProgress(entry.id, 30);

    try {
      const blob = await optimizeImage(entry.file, settings);
      entry.optimizedBlob = blob;
      entry.status = 'done';

      const saved = entry.originalSize - blob.size;
      const pct   = Math.round((saved / entry.originalSize) * 100);

      totalOriginal  += entry.originalSize;
      totalOptimized += blob.size;
      doneCount++;

      setProgress(entry.id, 100);
      setBadge(entry.id, 'done', 'Done');

      const savingsEl = document.getElementById('savings-' + entry.id);
      if (savingsEl) {
        savingsEl.textContent = saved > 0
          ? `↓ ${pct}% saved (${formatBytes(blob.size)})`
          : `→ ${formatBytes(blob.size)}`;
      }
    } catch (err) {
      entry.status = 'error';
      setBadge(entry.id, 'error', 'Error');
      setProgress(entry.id, 0);
      console.error('Optimization failed for', entry.file.name, err);
    }
  }

  // Update button
  btn.innerHTML = '✓ Optimized';

  // Show download button
  dom.downloadBtn.classList.add('visible');

  // Show summary
  updateSummary(doneCount, totalOriginal, totalOptimized);

  // Update global stats
  const savedBytes = totalOriginal - totalOptimized;
  const avgPct = totalOriginal ? Math.round((savedBytes / totalOriginal) * 100) : 0;
  state.filesProcessed += doneCount;
  state.totalSaved     += savedBytes;
  updateGlobalStats(state.filesProcessed, state.totalSaved, avgPct);
}

/**
 * Optimize a single image file using Canvas API.
 * @param {File} file
 * @param {Object} settings
 * @returns {Promise<Blob>}
 */
function optimizeImage(file, { quality, maxWidth, keepAspect, format }) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);

    img.onload = () => {
      let w = img.naturalWidth;
      let h = img.naturalHeight;

      // Resize if needed
      if (w > maxWidth) {
        if (keepAspect) {
          h = Math.round(h * (maxWidth / w));
        }
        w = maxWidth;
      }

      const canvas = document.createElement('canvas');
      canvas.width  = w;
      canvas.height = h;

      const ctx = canvas.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);

      canvas.toBlob(
        (blob) => {
          URL.revokeObjectURL(url);
          if (blob) {
            resolve(blob);
          } else {
            reject(new Error('Canvas toBlob returned null'));
          }
        },
        format,
        quality
      );
    };

    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load image: ' + file.name));
    };

    img.src = url;
  });
}

/* ══════════════════════════════════
   DOWNLOAD
   ══════════════════════════════════ */

/**
 * Download all optimized files one by one.
 */
async function downloadAll() {
  const extMap = {
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/png':  'png',
  };
  const ext = extMap[state.selectedFormat] || 'jpg';

  for (const entry of state.files) {
    if (!entry.optimizedBlob) continue;

    const a    = document.createElement('a');
    const blobUrl = URL.createObjectURL(entry.optimizedBlob);
    const base = entry.file.name.replace(/\.[^.]+$/, '');

    a.href     = blobUrl;
    a.download = `${base}-optimized.${ext}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);

    URL.revokeObjectURL(blobUrl);

    // Brief pause between downloads to avoid browser blocking
    await sleep(120);
  }
}

/* ══════════════════════════════════
   UI HELPERS
   ══════════════════════════════════ */

/**
 * Update a file's status badge.
 * @param {string} id
 * @param {string} type  - 'pending' | 'processing' | 'done' | 'error'
 * @param {string} label
 */
function setBadge(id, type, label) {
  const el = document.getElementById('badge-' + id);
  if (!el) return;
  el.className = `status-badge status-${type}`;
  el.textContent = label;
}

/**
 * Update a file's progress bar.
 * @param {string} id
 * @param {number} pct  - 0 to 100
 */
function setProgress(id, pct) {
  const fill = document.getElementById('prog-' + id);
  if (fill) fill.style.width = pct + '%';
}

/**
 * Populate the results summary panel.
 */
function updateSummary(files, original, optimized) {
  const saved = original - optimized;
  const pct   = original ? Math.round((saved / original) * 100) : 0;

  dom.rFiles.textContent     = files;
  dom.rOriginal.textContent  = formatBytes(original);
  dom.rOptimized.textContent = formatBytes(optimized);
  dom.rSaved.textContent     = pct + '%';

  dom.resultsSummary.classList.add('visible');
}

/**
 * Update the hero stats row.
 */
function updateGlobalStats(count, saved, ratio) {
  dom.filesProcessed.textContent = count;
  dom.totalSaved.textContent     = formatBytes(saved);
  dom.avgRatio.textContent       = ratio !== null ? ratio + '%' : '—';
}

/* ══════════════════════════════════
   SETTINGS READER
   ══════════════════════════════════ */

/**
 * Read current settings from the DOM.
 * @returns {Object}
 */
function getSettings() {
  return {
    quality:    parseInt(dom.quality.value, 10) / 100,
    maxWidth:   parseInt(dom.maxWidth.value, 10),
    keepAspect: dom.keepAspect.checked,
    format:     state.selectedFormat,
  };
}

/* ══════════════════════════════════
   UTILITIES
   ══════════════════════════════════ */

/**
 * Format bytes into a human-readable string.
 * @param {number} bytes
 * @returns {string}
 */
function formatBytes(bytes) {
  if (bytes === 0)       return '0 B';
  if (bytes < 1024)      return bytes + ' B';
  if (bytes < 1_048_576) return (bytes / 1024).toFixed(1) + ' KB';
  return (bytes / 1_048_576).toFixed(2) + ' MB';
}

/**
 * Generate a simple unique ID.
 * @returns {string}
 */
function generateId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/**
 * Escape HTML special characters.
 * @param {string} str
 * @returns {string}
 */
function escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Promise-based setTimeout.
 * @param {number} ms
 * @returns {Promise<void>}
 */
function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/* ══════════════════════════════════
   EXPOSE GLOBALS (called from HTML)
   ══════════════════════════════════ */
window.removeFile   = removeFile;
window.optimizeAll  = optimizeAll;
window.downloadAll  = downloadAll;
window.clearAll     = clearAll;

/* ══════════════════════════════════
   BOOT
   ══════════════════════════════════ */
document.addEventListener('DOMContentLoaded', init);
