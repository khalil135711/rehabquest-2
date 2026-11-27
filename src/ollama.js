// Minimal Ollama client. In the native iPhone app it uses CapacitorHttp (no CORS / mixed-content limits for http:// LAN addresses).
import { Capacitor, CapacitorHttp } from '@capacitor/core';

const K = 'rehabquest.ollama';
export const cfg = () => {
  let s = {}; try { s = JSON.parse(localStorage.getItem(K) || '{}'); } catch { /* ignore */ }
  return { enabled: true, url: 'http://localhost:11434', model: 'llama3.1:8b', ...s };
};
export const setCfg = c => localStorage.setItem(K, JSON.stringify(c));
const base = () => { let u = cfg().url.trim().replace(/\/+$/, ''); if (!/^https?:\/\//.test(u)) u = 'http://' + u; return u; };

async function call(method, path, body, ms) {
  const url = base() + path;
  if (Capacitor.isNativePlatform()) {
    const r = await CapacitorHttp.request({ url, method, headers: { 'Content-Type': 'application/json' }, data: body, connectTimeout: 8000, readTimeout: ms });
    if (r.status >= 400) throw new Error(`HTTP ${r.status}${r.data?.error ? ': ' + r.data.error : ''}`);
    return typeof r.data === 'string' ? JSON.parse(r.data) : r.data;
  }
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), ms);
  try {
    const r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : undefined, body: body ? JSON.stringify(body) : undefined, signal: ac.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return await r.json();
  } catch (e) { throw new Error(e.name === 'AbortError' ? 'Timeout' : e.message); } finally { clearTimeout(t); }
}

export const listModels = async () => (await call('GET', '/api/tags', null, 8000)).models.map(m => m.name);

/** Returns the parsed JSON object the model answered with. */
export async function askJson(system, user) {
  const r = await call('POST', '/api/chat', {
    model: cfg().model, stream: false, format: 'json',
    options: { temperature: 0.3, num_ctx: 4096 },
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
  }, 240000);
  return JSON.parse(r.message.content);
}
