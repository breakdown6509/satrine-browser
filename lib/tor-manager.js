'use strict';

const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const { torPaths, ensureTorInstalled, TOR_VERSION } = require('./tor-install');

const BOOTSTRAP_RE = /Bootstrapped (\d+)% \(([^)]+)\)/g;

function portIsOpen(port, host = '127.0.0.1') {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    const done = (value) => { socket.destroy(); resolve(value); };
    socket.setTimeout(700);
    socket.once('connect', () => done(true));
    socket.once('timeout', () => done(false));
    socket.once('error', () => done(false));
  });
}

/**
 * Starts and supervises tor.exe with a local SOCKS port.
 * Events: 'state' with { status, progress, message }.
 */
class TorManager extends EventEmitter {
  constructor({ baseDir, userDataDir, port = 19050 }) {
    super();
    this.baseDir = baseDir;
    this.userDataDir = userDataDir;
    this.port = port;
    this.paths = torPaths(baseDir);
    this.dataDir = path.join(userDataDir, 'tor-data');
    this.logFile = path.join(userDataDir, 'tor.log');
    this.child = null;
    this.status = 'stopped';
    this.progress = 0;
    this.message = '';
    this.stopping = false;
    this.restartTimer = null;
    this.usingExisting = false;
  }

  setState(status, progress = this.progress, message = '') {
    this.status = status;
    this.progress = progress;
    this.message = message;
    this.emit('state', { status, progress, message });
  }

  appendLog(text) {
    try {
      fs.mkdirSync(path.dirname(this.logFile), { recursive: true });
      fs.appendFileSync(this.logFile, text);
    } catch (_) { /* logging must never break Tor */ }
  }

  async start() {
    if (this.child || this.usingExisting) return;
    if (this.restartTimer) { clearTimeout(this.restartTimer); this.restartTimer = null; }
    this.stopping = false;

    try {
      await ensureTorInstalled({ baseDir: this.baseDir, log: (m) => this.appendLog(`${m}\n`) });
    } catch (err) {
      if (!this.stopping) this.setState('error', 0, `Tor could not be installed: ${err.message}`);
      return;
    }
    if (this.stopping) return;

    // Reuse a leftover Tor from another run only when it is our own port.
    if (await portIsOpen(this.port)) {
      this.usingExisting = true;
      this.setState('connected', 100, 'Connected to an existing Tor process.');
      return;
    }

    fs.mkdirSync(this.dataDir, { recursive: true });
    const args = [
      '--SocksPort', `127.0.0.1:${this.port}`,
      '--DataDirectory', this.dataDir,
      '--AvoidDiskWrites', '1',
    ];
    if (fs.existsSync(this.paths.geoip)) args.push('--GeoIPFile', this.paths.geoip);
    if (fs.existsSync(this.paths.geoip6)) args.push('--GeoIPv6File', this.paths.geoip6);

    this.setState('starting', 0, 'Contacting the Tor network...');
    this.appendLog(`\n--- Satrine Tor ${TOR_VERSION} start ${new Date().toISOString()} ---\n`);

    let child;
    try {
      child = spawn(this.paths.binary, args, {
        cwd: path.dirname(this.paths.binary),
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      this.setState('error', 0, `Tor failed to start: ${err.message}`);
      return;
    }
    this.child = child;

    const onData = (chunk) => {
      const text = chunk.toString();
      this.appendLog(text);
      let match;
      let highest = this.progress;
      BOOTSTRAP_RE.lastIndex = 0;
      while ((match = BOOTSTRAP_RE.exec(text)) !== null) {
        const value = Number(match[1]);
        if (value > highest) highest = value;
        if (value >= 100) {
          if (!this.stopping) this.setState('connected', 100, 'Connected through Tor.');
        }
      }
      if (highest > this.progress) {
        this.progress = highest;
        if (this.status === 'starting') this.setState('starting', highest, `Building a private circuit: ${highest}%`);
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);

    child.once('error', (err) => {
      if (this.child !== child) return;
      this.child = null;
      const neverStarted = child.pid == null;
      this.setState('error', this.progress, `Tor error: ${err.message}${neverStarted ? '. Retrying...' : ''}`);
      // A failed spawn does not emit 'exit', so schedule the retry here as well.
      if (neverStarted && !this.stopping && !this.restartTimer) {
        this.restartTimer = setTimeout(() => {
          this.restartTimer = null;
          if (!this.stopping) this.start();
        }, 3500);
      }
    });

    child.once('exit', (code) => {
      // A child that was replaced (stop, retry, or an earlier crash) must not change state.
      if (this.child !== child) return;
      this.child = null;
      this.setState('error', this.progress, `Tor exited unexpectedly (code ${code}). Retrying...`);
      this.restartTimer = setTimeout(() => {
        this.restartTimer = null;
        if (!this.stopping) this.start();
      }, 3500);
    });
  }

  async stop() {
    this.stopping = true;
    if (this.restartTimer) { clearTimeout(this.restartTimer); this.restartTimer = null; }
    this.usingExisting = false;
    this.progress = 0;
    const child = this.child;
    this.child = null;
    if (child) {
      try { child.kill(); } catch (_) { /* ignore */ }
    }
    this.setState('stopped', 0, 'Tor is off.');
  }
}

module.exports = { TorManager, portIsOpen };
