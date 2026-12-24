'use strict';

const fs = require('fs');
const path = require('path');

/** A small JSON file store with atomic writes. */
class JsonStore {
  constructor(file, defaults) {
    this.file = file;
    this.defaults = defaults;
    this.data = structuredClone(defaults);
    this.load();
  }

  load() {
    try {
      if (fs.existsSync(this.file)) {
        const parsed = JSON.parse(fs.readFileSync(this.file, 'utf8'));
        if (Array.isArray(this.defaults)) {
          this.data = Array.isArray(parsed) ? parsed : structuredClone(this.defaults);
        } else {
          this.data = { ...structuredClone(this.defaults), ...(parsed || {}) };
        }
      }
    } catch (err) {
      // Keep the defaults when a file is corrupt. Preserve the bad file for inspection.
      try {
        if (fs.existsSync(this.file)) {
          fs.copyFileSync(this.file, `${this.file}.corrupt-${Date.now()}`);
        }
      } catch (_) { /* best effort */ }
      this.data = structuredClone(this.defaults);
    }
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.tmp-${process.pid}`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2), 'utf8');
    fs.renameSync(tmp, this.file);
  }

  set(data) {
    this.data = data;
    this.save();
    return this.data;
  }
}

module.exports = { JsonStore };
