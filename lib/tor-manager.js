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

/** Tor control command list: authenticate with the cookie, then ask for a fresh circuit. */
function newCircuitCommands(cookieHex) {
  const cookie = String(cookieHex || '').replace(/[^0-9a-fA-F]/g, '');
  return `AUTHENTICATE "${cookie}"\r\nSIGNAL NEWNYM\r\nQUIT\r\n`;
}

/**
 * Starts and supervises tor.exe with a local SOCKS port and a local control port.
 * Events: 'state' with { status, progress, message }.
 */
class TorManager extends EventEmitter {
  constructor({ baseDir, userDataDir, port = 19050, controlPort = 19051 }) {
    super();
    this.baseDir = baseDir;
    this.userDataDir = userDataDir;
    this.port = port;
    this.controlPort = controlPort;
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
    this.runId = 0;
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
    // A newer start or a stop makes this run stale, so a slow await below cannot start Tor after it.
    const runId = ++this.runId;

    try {
      await ensureTorInstalled({ baseDir: this.baseDir, log: (m) => this.appendLog(`${m}\n`) });
    } catch (err) {
      if (!this.stopping && this.runId === runId) this.setState('error', 0, `Tor could not be installed: ${err.message}`);
      return;
    }
    if (this.stopping || this.runId !== runId) return;

    // Reuse a leftover Tor from another run only when it is our own port.
    const portOpen = await portIsOpen(this.port);
    if (this.stopping || this.runId !== runId) return;
    if (portOpen) {
      this.usingExisting = true;
      this.setState('connected', 100, 'Connected to an existing Tor process.');
      return;
    }

    fs.mkdirSync(this.dataDir, { recursive: true });
    const args = [
      '--SocksPort', `127.0.0.1:${this.port}`,
      '--ControlPort', `127.0.0.1:${this.controlPort}`,
      '--CookieAuthentication', '1',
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

  /**
   * Ask Tor for a new circuit (SIGNAL NEWNYM). Tor has no per-site circuit command, so every new
   * connection, including the next reload of the site, gets a fresh route. Only works when
   * Satrine started this Tor process (it holds the control cookie in the data folder).
   */
  async newCircuit() {
    if (this.status !== 'connected') return { ok: false, error: 'Tor is not connected yet. Try again when Tor is connected.' };
    if (this.usingExisting) return { ok: false, error: 'Satrine does not control the Tor process that was already running.' };
    let cookie = '';
    try {
      cookie = fs.readFileSync(path.join(this.dataDir, 'control_auth_cookie')).toString('hex');
    } catch (err) {
      return { ok: false, error: `Could not read the Tor control cookie: ${err.message}` };
    }
    return new Promise((resolve) => {
      let data = '';
      let done = false;
      const socket = net.connect({ port: this.controlPort, host: '127.0.0.1' });
      const finish = (res) => {
        if (done) return;
        done = true;
        try { socket.destroy(); } catch (_) { /* ignore */ }
        resolve(res);
      };
      socket.setTimeout(5000);
      socket.on('connect', () => { try { socket.write(newCircuitCommands(cookie)); } catch (err) { finish({ ok: false, error: `Tor control error: ${err.message}` }); } });
      socket.on('data', (chunk) => {
        data += chunk.toString();
        if ((data.match(/250 OK/g) || []).length >= 2) finish({ ok: true });
        else if (/^5\d\d /m.test(data)) finish({ ok: false, error: 'Tor refused the control command.' });
      });
      socket.on('timeout', () => finish({ ok: false, error: 'Tor did not answer the circuit request.' }));
      socket.on('error', (err) => finish({ ok: false, error: `Tor control port: ${err.message}` }));
    });
  }

  async stop() {
    this.stopping = true;
    this.runId += 1;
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

module.exports = { TorManager, portIsOpen, newCircuitCommands };
