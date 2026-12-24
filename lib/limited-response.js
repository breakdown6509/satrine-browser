'use strict';

/**
 * Read a fetch Response body into one Buffer with a byte limit.
 *
 * A Content-Length over the limit is refused before the body is read. A streamed body is
 * cancelled as soon as the total passes the limit, so a very large or endless answer cannot
 * fill memory. Throws an error with code 'TOO_LARGE' when the limit is passed.
 */
function tooLarge() {
  const err = new Error('too large');
  err.code = 'TOO_LARGE';
  return err;
}
async function readLimitedResponse(res, maxBytes) {
  const length = Number(res.headers.get('content-length') || 0);
  if (length && length > maxBytes) {
    try { if (res.body) await res.body.cancel(); } catch (_) { /* ignore */ }
    throw tooLarge();
  }
  if (!res.body || typeof res.body.getReader !== 'function') {
    const whole = Buffer.from(await res.arrayBuffer());
    if (whole.length > maxBytes) throw tooLarge();
    return whole;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      if (!part.value || !part.value.byteLength) continue;
      total += part.value.byteLength;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch (_) { /* ignore */ }
        throw tooLarge();
      }
      chunks.push(Buffer.from(part.value.buffer, part.value.byteOffset, part.value.byteLength));
    }
  } finally {
    try { reader.releaseLock(); } catch (_) { /* ignore */ }
  }
  return Buffer.concat(chunks, total);
}

module.exports = { readLimitedResponse };
