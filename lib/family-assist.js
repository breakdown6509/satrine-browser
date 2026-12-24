'use strict';

const crypto = require('crypto');

/*
 * Satrine Family Assist permission model.
 * Helpers can get guided help permissions and user-approved screen sharing only.
 * Passwords, vault data, private tabs, cookies, history and financial accounts are never
 * grantable scopes and are rejected by sanitizePermissions.
 */

const ALLOWED_PERMISSIONS = ['screenShare', 'setupHelp', 'troubleshooting'];
const FORBIDDEN_SCOPES = ['passwords', 'vault', 'privateTabs', 'financialAccounts', 'cookies', 'history', 'autofill'];
const PERMISSION_LABELS = {
  screenShare: 'See my screen (I approve each time)',
  setupHelp: 'Help me set up the browser',
  troubleshooting: 'Help me fix browser problems',
};

function sanitizePermissions(input) {
  const source = input && typeof input === 'object' ? input : {};
  const out = {};
  const rejected = [];
  for (const key of ALLOWED_PERMISSIONS) out[key] = source[key] === undefined ? true : Boolean(source[key]);
  for (const key of Object.keys(source)) {
    if (!ALLOWED_PERMISSIONS.includes(key) && source[key]) rejected.push(key);
  }
  return { permissions: out, rejected };
}

function generateInviteCode(randomBytes = crypto.randomBytes) {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = randomBytes(8);
  let out = '';
  for (let i = 0; i < 8; i += 1) out += alphabet[bytes[i] % alphabet.length];
  return `FAM-${out.slice(0, 4)}-${out.slice(4, 8)}`;
}

function cleanHelperName(name) {
  return String(name || '').replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60);
}

function createInvite({ helperName, permissions } = {}, { now = Date.now(), randomBytes } = {}) {
  const name = cleanHelperName(helperName);
  if (!name) return { ok: false, error: 'Enter the name of the person who will help you.' };
  const clean = sanitizePermissions(permissions);
  if (!ALLOWED_PERMISSIONS.some((key) => clean.permissions[key])) {
    return { ok: false, error: 'Choose at least one kind of help. Screen sharing always needs your approval each time.' };
  }
  return {
    ok: true,
    invite: {
      code: generateInviteCode(randomBytes),
      helperName: name,
      createdAt: now,
      permissions: clean.permissions,
    },
    rejected: clean.rejected,
  };
}

function normalizeAssistState(raw) {
  const state = { invite: null, share: null, history: [] };
  if (!raw || typeof raw !== 'object') return state;
  if (raw.invite && typeof raw.invite === 'object' && typeof raw.invite.code === 'string' && raw.invite.code) {
    const name = cleanHelperName(raw.invite.helperName);
    if (name) {
      state.invite = {
        code: String(raw.invite.code).slice(0, 40),
        helperName: name,
        createdAt: Number(raw.invite.createdAt) || Date.now(),
        permissions: sanitizePermissions(raw.invite.permissions).permissions,
      };
    }
  }
  if (Array.isArray(raw.history)) {
    state.history = raw.history.filter((item) => item && typeof item === 'object').slice(0, 10).map((item) => ({
      helperName: cleanHelperName(item.helperName),
      action: String(item.action || '').slice(0, 40),
      at: Number(item.at) || 0,
    })).filter((item) => item.helperName && item.action);
  }
  return state;
}

function publicState(state) {
  const safe = normalizeAssistState(state);
  // The live screen-share marker is memory-only and is not stored on disk, so read it from the input.
  const rawShare = state && state.share && typeof state.share === 'object' ? state.share : null;
  const shareName = rawShare ? cleanHelperName(rawShare.helperName) : '';
  const share = shareName ? { helperName: shareName, startedAt: Number(rawShare.startedAt) || 0 } : null;
  return {
    invite: safe.invite,
    sharing: Boolean(share),
    share,
    history: safe.history,
    permissions: PERMISSION_LABELS,
    guarantees: {
      forbiddenScopes: FORBIDDEN_SCOPES,
      text: 'A helper can never open your Password Vault, see private tabs, read history or cookies, or use financial accounts. Screen sharing starts only after you approve it, and you can revoke access at any time.',
    },
  };
}

module.exports = {
  ALLOWED_PERMISSIONS,
  FORBIDDEN_SCOPES,
  PERMISSION_LABELS,
  sanitizePermissions,
  generateInviteCode,
  cleanHelperName,
  createInvite,
  normalizeAssistState,
  publicState,
};
