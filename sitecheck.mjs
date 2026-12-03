import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_ROUTES = 100;

export function validate(spec) {
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) throw Error('INVALID_SPEC');
  const origin = new URL(spec.origin);
  if (!['http:', 'https:'].includes(origin.protocol) || origin.username || origin.password ||
      origin.pathname !== '/' || origin.search || origin.hash) throw Error('INVALID_ORIGIN');
  if (!Array.isArray(spec.routes) || !spec.routes.length || spec.routes.length > MAX_ROUTES)
    throw Error('INVALID_ROUTES');
  const seen = new Set();
  const routes = spec.routes.map(r => {
    if (!r || typeof r.path !== 'string' || !r.path.startsWith('/') || r.path.startsWith('//') ||
        r.path.includes('#') || r.path.includes('\\') || /[\x00-\x20\x7f]/.test(r.path))
      throw Error('INVALID_PATH');
    const url = new URL(r.path, origin);
    if (url.origin !== origin.origin || seen.has(url.href)) throw Error('INVALID_OR_DUPLICATE_ROUTE');
    seen.add(url.href);
    const contains = r.contains ?? [], absent = r.absent ?? [];
    for (const values of [contains, absent])
      if (!Array.isArray(values) || values.some(v => typeof v !== 'string' || !v.length))
        throw Error('INVALID_CONTENT_CHECK');
    if (r.sha256 !== undefined && (typeof r.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(r.sha256))) throw Error('INVALID_DIGEST');
    if (!contains.length && !r.sha256) throw Error('CONTENT_EVIDENCE_REQUIRED');
    if (r.contentType !== undefined && (typeof r.contentType !== 'string' || !r.contentType.trim()))
      throw Error('INVALID_CONTENT_TYPE');
    return {path:r.path, url:url.href, contains:[...contains], absent:[...absent],
            sha256:r.sha256, contentType:r.contentType};
  });
  const timeout = spec.timeoutMs ?? 10000;
  if (!Number.isInteger(timeout) || timeout < 100 || timeout > 60000) throw Error('INVALID_TIMEOUT');
  return {origin:origin.origin, routes, timeout};
}

async function readBounded(response) {
  const reader = response.body?.getReader();
  if (!reader) return Buffer.alloc(0);
  const chunks = []; let size = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BYTES) { await reader.cancel(); throw Error('BODY_LIMIT'); }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks);
  } finally { reader.releaseLock(); }
}

export async function verify(spec) {
  const contract = validate(spec);
  const contractDigest = digest(JSON.stringify(contract));
  const rows = [];
  for (const r of contract.routes) {
    const row = {path:r.path, passed:false, status:null, sha256:null, failures:[]};
    let response;
    try {
      response = await fetch(r.url, {method:'GET', redirect:'manual', cache:'no-store',
        headers:{'Cache-Control':'no-cache', 'Accept':'*/*'},
        signal:AbortSignal.timeout(contract.timeout)});
      row.status = response.status;
      if (response.status !== 200) {
        row.failures.push('HTTP_STATUS');
      } else {
        const bytes = await readBounded(response);
        row.sha256 = digest(bytes);
        if (r.sha256 && row.sha256 !== r.sha256) row.failures.push('DIGEST_MISMATCH');
        const actualType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
        if (r.contentType && actualType !== r.contentType.toLowerCase().trim())
          row.failures.push('CONTENT_TYPE');
        const text = bytes.toString('utf8');
        r.contains.forEach((s,i) => { if (!text.includes(s)) row.failures.push('MISSING_CONTENT_'+i); });
        r.absent.forEach((s,i) => { if (text.includes(s)) row.failures.push('FORBIDDEN_CONTENT_'+i); });
      }
      row.passed = row.failures.length === 0;
    } catch (error) {
      row.failures.push(error.message === 'BODY_LIMIT' ? 'BODY_LIMIT' :
                        ['TimeoutError','AbortError'].includes(error.name) ? 'TIMEOUT' : 'FETCH_ERROR');
    } finally {
      if (response?.body && !response.bodyUsed) {
        try { await response.body.cancel(); } catch {}
      }
    }
    rows.push(row);
  }
  return {schema:'rrglab.site-release-receipt.v1', contract_sha256:contractDigest,
    observed_at:new Date().toISOString(), passed:rows.every(r=>r.passed),
    checked:rows.length, routes:rows, scope:'HTTP readback only; not deploy authority or independent attestation'};
}

async function main() {
  try {
    if (process.argv.length !== 3) throw Error('Usage: node sitecheck.mjs contract.json');
    const spec = JSON.parse(await readFile(process.argv[2], 'utf8'));
    const receipt = await verify(spec);
    console.log(JSON.stringify(receipt,null,2));
    process.exitCode = receipt.passed ? 0 : 1;
  } catch (error) {
    console.error('Invalid or unavailable verification contract:', error.message);
    process.exitCode = 2;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) await main();
