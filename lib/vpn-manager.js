'use strict';

const fs = require('fs');
const path = require('path');
const net = require('net');
const { spawn } = require('child_process');
const { EventEmitter } = require('events');
const { vpnPaths, ensureVpnInstalled, USQUE_VERSION } = require('./vpn-install');

const CONNECT_TIMEOUT_MS = 12000;
const REGISTER_TIMEOUT_MS = 40000;
const RESTART_DELAY_MS = 6000;
const CONNECTED_RE = /Connected to MASQUE server/i;
const REQUIRED_CONFIG_KEYS = ['private_key', 'endpoint_v4', 'id', 'access_token', 'ipv4'];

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

function readValidConfig(file) {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8'));
    return parsed && REQUIRED_CONFIG_KEYS.every((key) => typeof parsed[key] === 'string' && parsed[key].trim())
      ? parsed
      : null;
  } catch (_) { return null; }
}

/**
 * Starts and supervises usque.exe, a free Cloudflare WARP client that exposes
 * a local SOCKS5 proxy. It registers a free WARP device automatically on first use.
 * Events: 'state' with { status, message, transport }.
 */
class VpnManager extends EventEmitter {
  constructor({ baseDir, userDataDir, port = 19055 }) {
    super();
    this.baseDir = baseDir;
    this.userDataDir = userDataDir;
    this.port = port;
    this.paths = vpnPaths(baseDir);
    this.configDir = path.join(userDataDir, 'vpn');
    this.configFile = path.join(this.configDir, 'config.json');
    this.logFile = path.join(userDataDir, 'vpn.log');
    this.child = null;
    this.registerChild = null;
    this.status = 'stopped';
    this.message = 'Free VPN is off.';
    this.transport = '';
    this.stopping = false;
    this.registering = false;
    this.transportIndex = 0;
    this.runId = 0;
    this.registerPromise = null;
    this.restartTimer = null;
    this.connectTimer = null;
  }

  setState(status, message = '') {
    if (this.status === status && this.message === message) return;
    this.status = status;
    this.message = message;
    this.emit('state', { status, message, transport: this.transport });
  }

  appendLog(text) {
    try {
      fs.mkdirSync(path.dirname(this.logFile), { recursive: true });
      fs.appendFileSync(this.logFile, text);
    } catch (_) { /* logging must never break the VPN */ }
  }

  clearTimers() {
    if (this.restartTimer) { clearTimeout(this.restartTimer); this.restartTimer = null; }
    if (this.connectTimer) { clearTimeout(this.connectTimer); this.connectTimer = null; }
  }

  scheduleRestart(message) {
    if (this.stopping) return;
    this.clearTimers();
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      if (!this.stopping) this.start();
    }, RESTART_DELAY_MS);
  }

  runRegister() {
    return new Promise((resolve, reject) => {
      fs.mkdirSync(this.configDir, { recursive: true });
      this.appendLog(`\n--- Registering free Cloudflare WARP device ${new Date().toISOString()} ---\n`);
      let child;
      try {
        child = spawn(this.paths.binary, [
          '-c', this.configFile,
          'register', '-a', '-n', 'Satrine Browser',
        ], {
          cwd: this.configDir,
          windowsHide: true,
          stdio: ['ignore', 'pipe', 'pipe'],
        });
      } catch (err) {
        reject(new Error(`Could not start the VPN setup: ${err.message}`));
        return;
      }
      this.registerChild = child;
      let output = '';
      const onData = (chunk) => {
        const text = chunk.toString();
        output += text;
        this.appendLog(text);
      };
      child.stdout.on('data', onData);
      child.stderr.on('data', onData);
      const timer = setTimeout(() => {
        if (this.registerChild === child) this.registerChild = null;
        try { child.kill(); } catch (_) { /* ignore */ }
        reject(new Error('Cloudflare WARP registration timed out.'));
      }, REGISTER_TIMEOUT_MS);
      child.once('error', (err) => {
        clearTimeout(timer);
        if (this.registerChild === child) this.registerChild = null;
        reject(new Error(`Could not start the VPN setup: ${err.message}`));
      });
      child.once('exit', (code) => {
        clearTimeout(timer);
        if (this.registerChild === child) this.registerChild = null;
        if (this.stopping) { reject(new Error('Free VPN stopped.')); return; }
        if (code !== 0) {
          const lines = output.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
          const last = lines.length ? lines[lines.length - 1].replace(/^\d{4}\/\d{2}\/\d{2}\s+\d{2}:\d{2}:\d{2}\s+\S+\s+/, '') : '';
          reject(new Error(last || `Cloudflare WARP registration failed (exit ${code}).`));
          return;
        }
        if (!readValidConfig(this.configFile)) {
          reject(new Error('Cloudflare WARP registration did not create a valid VPN config.'));
          return;
        }
        resolve();
      });
    });
  }

  async ensureConfig() {
    if (readValidConfig(this.configFile)) return;
    try { fs.rmSync(this.configFile, { force: true }); } catch (_) { /* ignore */ }
    this.setState('starting', 'Registering a free Cloudflare WARP account...');
    await this.runRegister();
  }

  startChild() {
    if (this.stopping || this.child) return;
    const http2 = this.transportIndex % 2 === 1;
    this.transport = http2 ? 'HTTP/2' : 'MASQUE (HTTP/3)';
    const args = ['-c', this.configFile, 'socks', '--always-reconnect', '-b', '127.0.0.1', '-p', String(this.port)];
    if (http2) args.push('--http2');
    this.setState('starting', http2
      ? 'Connecting to free Cloudflare WARP over HTTP/2...'
      : 'Connecting to free Cloudflare WARP...');
    this.appendLog(`\n--- Satrine Free VPN ${USQUE_VERSION} start (${this.transport}) ${new Date().toISOString()} ---\n`);

    let child;
    try {
      child = spawn(this.paths.binary, args, {
        cwd: this.configDir,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err) {
      this.setState('error', `Free VPN failed to start: ${err.message}`);
      this.scheduleRestart();
      return;
    }
    this.child = child;
    let connected = false;

    const onData = (chunk) => {
      const text = chunk.toString();
      this.appendLog(text);
      if (!connected && CONNECTED_RE.test(text)) {
        connected = true;
        if (this.connectTimer) { clearTimeout(this.connectTimer); this.connectTimer = null; }
        if (this.child !== child || this.stopping) return;
        this.setState('connected', http2
          ? 'Connected through Cloudflare WARP over HTTP/2.'
          : 'Connected through Cloudflare WARP.');
      }
    };
    child.stdout.on('data', onData);
    child.stderr.on('data', onData);

    if (this.connectTimer) clearTimeout(this.connectTimer);
    this.connectTimer = setTimeout(() => {
      this.connectTimer = null;
      if (this.child !== child || connected || this.stopping) return;
      this.appendLog(`\n[Free VPN] No connection after ${CONNECT_TIMEOUT_MS} ms. Trying the other transport.\n`);
      this.child = null;
      try { child.kill(); } catch (_) { /* ignore */ }
      this.transportIndex += 1;
      if (this.transportIndex % 2 === 0) {
        this.setState('error', 'Free VPN could not connect to Cloudflare WARP. Check your network connection.');
        this.scheduleRestart();
      } else {
        this.startChild();
      }
    }, CONNECT_TIMEOUT_MS);

    child.once('error', (err) => {
      if (this.child !== child) return;
      this.child = null;
      this.clearTimers();
      if (!this.stopping) {
        this.setState('error', `Free VPN error: ${err.message}`);
        this.scheduleRestart();
      }
    });

    child.once('exit', (code) => {
      if (this.child !== child) return;
      this.child = null;
      this.clearTimers();
      if (this.stopping) return;
      if (!connected) {
        this.transportIndex += 1;
        if (this.transportIndex % 2 === 1) {
          this.startChild();
          return;
        }
      }
      this.setState('error', `Free VPN stopped unexpectedly (code ${code}). Retrying...`);
      this.scheduleRestart();
    });
  }

  waitForProcessExit(proc, ms) {
    if (!proc) return Promise.resolve();
    return new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve();
      };
      const timer = setTimeout(done, ms);
      try { proc.once('exit', done); } catch (_) { /* ignore */ }
      try { proc.kill(); } catch (_) { done(); }
    });
  }

  async settleWithin(promise, ms) {
    if (!promise) return;
    let timer = null;
    try {
      await Promise.race([
        promise.catch(() => {}),
        new Promise((resolve) => { timer = setTimeout(resolve, ms); }),
      ]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async start() {
    if (this.child) return;
    const runId = ++this.runId;
    this.stopping = false;
    this.clearTimers();
    // Set the state synchronously so the UI shows Connecting and a second start call
    // cannot overlap installation, port checks or free WARP registration.
    this.setState('starting', 'Starting free Cloudflare WARP...');

    const cancelled = () => this.stopping || runId !== this.runId;
    try {
      await ensureVpnInstalled({ baseDir: this.baseDir, log: (m) => this.appendLog(`${m}\n`) });
    } catch (err) {
      if (!cancelled()) {
        this.setState('error', `Free VPN engine could not be installed: ${err.message}`);
        this.scheduleRestart();
      }
      return;
    }
    if (cancelled()) return;

    if (await portIsOpen(this.port)) {
      if (!cancelled()) this.setState('error', `Free VPN port ${this.port} is already in use. Restart Satrine and try again.`);
      return;
    }
    if (cancelled()) return;

    this.registering = true;
    try {
      const registration = this.ensureConfig();
      this.registerPromise = registration.catch(() => {});
      await registration;
    } catch (err) {
      if (!cancelled()) {
        this.setState('error', `Free VPN could not register with Cloudflare WARP: ${err.message}`);
        this.scheduleRestart();
      }
      return;
    } finally {
      if (runId === this.runId) {
        this.registering = false;
        this.registerPromise = null;
      }
    }
    if (cancelled()) return;
    this.startChild();
  }

  async stop() {
    this.stopping = true;
    const runId = ++this.runId;
    this.clearTimers();
    const registerChild = this.registerChild;
    const registration = this.registerPromise;
    const child = this.child;
    this.registerChild = null;
    this.registerPromise = null;
    this.child = null;
    await Promise.all([
      this.waitForProcessExit(registerChild, 1500),
      this.settleWithin(registration, 2000),
      this.waitForProcessExit(child, 1500),
    ]);
    if (this.runId !== runId) return; // A newer start or stop now owns the manager.
    this.transport = '';
    this.transportIndex = 0;
    this.setState('stopped', 'Free VPN is off.');
  }

  shutdown() {
    this.stopping = true;
    this.runId += 1;
    this.clearTimers();
    this.registerPromise = null;
    if (this.registerChild) {
      try { this.registerChild.kill(); } catch (_) { /* ignore */ }
      this.registerChild = null;
    }
    if (this.child) {
      try { this.child.kill(); } catch (_) { /* ignore */ }
      this.child = null;
    }
    this.removeAllListeners('state');
  }
}

module.exports = { VpnManager, portIsOpen, readValidConfig };
