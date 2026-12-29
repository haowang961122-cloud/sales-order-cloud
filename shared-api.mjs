import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getTunnelState, restartTunnel, startTunnel, stopTunnel } from './tunnel.mjs';
import { scheduleCloudSync } from './cloud-sync.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, '.runtime-data');
// 云端托管模式：没有「本机」概念，登录后的电脑浏览器可以写数据，手机保持只读
const CLOUD_MODE = process.env.CLOUD_MODE === '1';
const AUTH_FILE = path.join(DATA_DIR, 'access.json');
const SETTINGS_FILE = path.join(DATA_DIR, 'settings.json');
const SNAPSHOT_FILE = path.join(DATA_DIR, 'snapshot.json');
const TUNNEL_LOG = path.join(ROOT, '.tunnel.log');

const sessions = new Map();
const loginAttempts = new Map();

export function isApiPath(pathname) {
  return pathname.startsWith('/api/');
}

export function sendJson(response, status, value, extraHeaders = {}) {
  response.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  response.end(JSON.stringify(value));
}

function cookieValue(request, name) {
  const cookieHeader = request.headers.cookie || '';
  for (const part of cookieHeader.split(';')) {
    const index = part.indexOf('=');
    if (index >= 0 && part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return '';
}

function isLoopback(address = '') {
  return address === '127.0.0.1' || address === '::1' || address === '::ffff:127.0.0.1';
}

function isLocalOrigin(request) {
  const origin = request.headers.origin;
  if (typeof origin !== 'string') return false;
  try {
    const hostname = new URL(origin).hostname;
    return hostname === 'localhost' || hostname === '127.0.0.1';
  } catch {
    return false;
  }
}

function isLocalHostRequest(request) {
  if (!isLoopback(request.socket.remoteAddress)) return false;
  const host = String(request.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, '');
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

function hasSession(request) {
  const id = cookieValue(request, 'sales_session');
  const session = sessions.get(id);
  if (!session || session.expiresAt < Date.now()) {
    if (id) sessions.delete(id);
    return false;
  }
  return true;
}

// 手机浏览器（含微信内置浏览器）一律只读，避免在云端误改数据
function isMobileRequest(request) {
  const ua = String(request.headers['user-agent'] || '');
  return /Mobi|Android|iPhone|iPad|iPod|HarmonyOS|MicroMessenger|Mobile Safari/i.test(ua);
}

async function readJsonFile(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error?.code === 'ENOENT') return null;
    throw error;
  }
}

async function writeJsonFile(file, value) {
  await mkdir(DATA_DIR, { recursive: true });
  const tempFile = `${file}.${randomBytes(6).toString('hex')}.tmp`;
  await writeFile(tempFile, JSON.stringify(value), { encoding: 'utf8', mode: 0o600 });
  await rename(tempFile, file);
}

async function readBody(request, maxBytes = 12 * 1024 * 1024) {
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > maxBytes) throw Object.assign(new Error('请求内容过大'), { status: 413 });
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw Object.assign(new Error('请求内容格式不正确'), { status: 400 });
  }
}

function createSession(response, request) {
  const id = randomBytes(32).toString('base64url');
  sessions.set(id, { expiresAt: Date.now() + 7 * 24 * 60 * 60 * 1000 });
  const origin = request.headers.origin;
  let secure = request.headers['x-forwarded-proto'] === 'https' || Boolean(request.socket.encrypted);
  try {
    secure ||= new URL(origin).protocol === 'https:';
  } catch {}
  response.setHeader('Set-Cookie', `sales_session=${id}; HttpOnly; SameSite=Strict; Path=/; Max-Age=604800${secure ? '; Secure' : ''}`);
}

function passwordIsValid(password, config) {
  const actual = scryptSync(password, Buffer.from(config.salt, 'base64url'), 64);
  const expected = Buffer.from(config.hash, 'base64url');
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function getSnapshotFromBody(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const snapshot = {};
  for (const key of ['orders', 'order-sequences', 'footer-note', 'customers', 'products']) {
    const value = body[key];
    if (value !== null && typeof value !== 'string') return null;
    snapshot[key] = value;
  }
  return snapshot;
}


export async function handleApi(request, response, url) {
  // 电脑本机直达：只有真的从本机回环地址访问、且 Host 是本机地址时才算免密。
  // 手机/远程访问默认仍然需要登录密码；也可以在「手机访问」里关闭密码，改为免密只读。
  const localTrusted = isLocalHostRequest(request);
  const settings = await readJsonFile(SETTINGS_FILE);
  const passwordRequired = settings?.requirePassword !== false;
  const session = hasSession(request);
  // 云端模式下，登录后的电脑浏览器（非手机 UA）算作可写客户端，手机始终只读
  const writeAllowed = Boolean(
    (localTrusted && !CLOUD_MODE) || (CLOUD_MODE && session && !isMobileRequest(request)),
  );

  if (url.pathname === '/api/health' && request.method === 'GET') {
    sendJson(response, 200, { ok: true, cloudMode: CLOUD_MODE });
    return;
  }

  if (url.pathname === '/api/status' && request.method === 'GET') {
    const auth = await readJsonFile(AUTH_FILE);
    sendJson(response, 200, {
      configured: Boolean(auth),
      authenticated: Boolean(localTrusted || !passwordRequired || (auth && session)),
      canSetup: Boolean(!auth && (CLOUD_MODE || (localTrusted && passwordRequired))),
      localTrusted,
      passwordRequired,
      writeAllowed,
      cloudMode: CLOUD_MODE,
    });
    return;
  }

  if (url.pathname === '/api/access-info' && request.method === 'GET') {
    if (CLOUD_MODE) {
      sendJson(response, 200, { cloudMode: true, passwordConfigured: true, passwordRequired, tunnelUrl: '', lanUrls: [] });
      return;
    }
    if (!localTrusted) {
      sendJson(response, 401, { error: '只在电脑本机可查看访问设置' });
      return;
    }
    const auth = await readJsonFile(AUTH_FILE);
    const port = Number(process.env.PORT || 27123);
    const lanUrls = [];
    for (const list of Object.values(networkInterfaces())) {
      for (const item of list || []) {
        if (item.family !== 'IPv4' || item.internal) continue;
        // 跳过 198.18/15（部分虚拟网卡占用的测试网段）等无用地址
        if (/^198\.(18|19)\./.test(item.address)) continue;
        lanUrls.push(`http://${item.address}:${port}`);
      }
    }
    const rank = (url) => {
      const ip = url.slice(7).split(':')[0];
      if (ip.startsWith('192.168.')) return 0;
      if (ip.startsWith('10.')) return 1;
      if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) return 2;
      if (ip.startsWith('100.')) return 3;
      return 4;
    };
    lanUrls.sort((a, b) => rank(a) - rank(b));
    const tunnel = getTunnelState();
    const tunnelUrl = tunnel.running ? tunnel.url : '';
    sendJson(response, 200, {
      passwordConfigured: Boolean(auth),
      passwordRequired,
      tunnelUrl,
      tunnelRunning: tunnel.running,
      tunnelStarting: tunnel.starting,
      tunnelEnabled: tunnel.enabled,
      tunnelError: tunnel.error,
      lanUrls,
    });
    return;
  }

  if (url.pathname === '/api/tunnel' && request.method === 'POST') {
    if (CLOUD_MODE) {
      sendJson(response, 409, { error: '云端版本不需要外网通道' });
      return;
    }
    if (!localTrusted || !isLocalOrigin(request)) {
      sendJson(response, 403, { error: '只能在电脑本机管理外网通道' });
      return;
    }
    const body = await readBody(request, 8 * 1024);
    const action = String(body.action || '');
    const port = Number(process.env.PORT || 27123);
    if (!['start', 'stop', 'restart'].includes(action)) {
      sendJson(response, 400, { error: '参数不正确' });
      return;
    }
    let tunnel;
    if (action === 'stop') {
      tunnel = stopTunnel();
      await writeJsonFile(SETTINGS_FILE, { ...(await readJsonFile(SETTINGS_FILE)) || {}, tunnelEnabled: false });
    } else if (action === 'restart') {
      tunnel = await restartTunnel(port);
      await writeJsonFile(SETTINGS_FILE, { ...(await readJsonFile(SETTINGS_FILE)) || {}, tunnelEnabled: true });
    } else {
      tunnel = startTunnel(port);
      await writeJsonFile(SETTINGS_FILE, { ...(await readJsonFile(SETTINGS_FILE)) || {}, tunnelEnabled: true });
    }
    sendJson(response, 200, { ok: true, ...tunnel });
    return;
  }

  if (url.pathname === '/api/access-mode' && request.method === 'POST') {
    if (CLOUD_MODE) {
      sendJson(response, 409, { error: '云端版本固定需要登录密码' });
      return;
    }
    if (!localTrusted || !isLocalOrigin(request)) {
      sendJson(response, 403, { error: '只能在电脑本机修改手机访问方式' });
      return;
    }
    const body = await readBody(request, 8 * 1024);
    if (typeof body.requirePassword !== 'boolean') {
      sendJson(response, 400, { error: '参数不正确' });
      return;
    }
    await writeJsonFile(SETTINGS_FILE, { ...(settings || {}), requirePassword: body.requirePassword });
    sendJson(response, 200, { ok: true, requirePassword: body.requirePassword });
    return;
  }

  if (url.pathname === '/api/password' && request.method === 'POST') {
    // 电脑本机可以设置或重置访问密码；云端模式下由已登录的电脑浏览器修改。
    const localPasswordWrite = localTrusted && isLocalOrigin(request);
    if (!localPasswordWrite && !(CLOUD_MODE && writeAllowed)) {
      sendJson(response, 403, { error: '只能在电脑上修改手机访问密码' });
      return;
    }
    const body = await readBody(request, 8 * 1024);
    if (typeof body.password !== 'string' || body.password.length < 8) {
      sendJson(response, 400, { error: '请设置至少 8 位访问密码' });
      return;
    }
    const salt = randomBytes(16);
    await writeJsonFile(AUTH_FILE, {
      salt: salt.toString('base64url'),
      hash: scryptSync(body.password, salt, 64).toString('base64url'),
    });
    sessions.clear();
    // 重设密码后清空失败次数，避免刚改完密码却被锁在 15 分钟冷却里
    loginAttempts.clear();
    sendJson(response, 200, { ok: true });
    return;
  }

  if (url.pathname === '/api/setup' && request.method === 'POST') {
    // 本机首次设置；云端模式下允许在云端页面首次设置（否则远程无法初始化）
    const localSetup = isLoopback(request.socket.remoteAddress) && isLocalOrigin(request);
    if (!localSetup && !CLOUD_MODE) {
      sendJson(response, 403, { error: '首次设置只允许在电脑本机完成' });
      return;
    }
    if (await readJsonFile(AUTH_FILE)) {
      sendJson(response, 409, { error: '访问密码已经设置' });
      return;
    }
    const body = await readBody(request);
    if (typeof body.password !== 'string' || body.password.length < 12) {
      sendJson(response, 400, { error: '请设置至少 12 位访问密码' });
      return;
    }
    const snapshot = getSnapshotFromBody(body.snapshot);
    if (!snapshot) {
      sendJson(response, 400, { error: '电脑中的订单数据格式不正确' });
      return;
    }
    const salt = randomBytes(16);
    await writeJsonFile(AUTH_FILE, {
      salt: salt.toString('base64url'),
      hash: scryptSync(body.password, salt, 64).toString('base64url'),
    });
    await writeJsonFile(SNAPSHOT_FILE, snapshot);
    createSession(response, request);
    sendJson(response, 201, { ok: true });
    return;
  }

  if (url.pathname === '/api/login' && request.method === 'POST') {
    const now = Date.now();
    const ip = request.socket.remoteAddress || 'unknown';
    const attempts = loginAttempts.get(ip) || { startedAt: now, count: 0 };
    if (now - attempts.startedAt > 15 * 60 * 1000) {
      attempts.startedAt = now;
      attempts.count = 0;
    }
    attempts.count += 1;
    loginAttempts.set(ip, attempts);
    if (attempts.count > 10) {
      sendJson(response, 429, { error: '尝试次数过多，请稍后再试' });
      return;
    }
    const config = await readJsonFile(AUTH_FILE);
    if (!config) {
      sendJson(response, 409, { error: '请先在电脑上完成首次设置' });
      return;
    }
    const body = await readBody(request, 8 * 1024);
    if (typeof body.password !== 'string' || !passwordIsValid(body.password, config)) {
      sendJson(response, 401, { error: '访问密码不正确' });
      return;
    }
    attempts.count = 0;
    createSession(response, request);
    sendJson(response, 200, { ok: true });
    return;
  }

  if (url.pathname === '/api/logout' && request.method === 'POST') {
    const id = cookieValue(request, 'sales_session');
    sessions.delete(id);
    const origin = request.headers.origin;
    let secure = request.headers['x-forwarded-proto'] === 'https' || Boolean(request.socket.encrypted);
    try {
      secure ||= new URL(origin).protocol === 'https:';
    } catch {}
    sendJson(response, 200, { ok: true }, {
      'Set-Cookie': `sales_session=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0${secure ? '; Secure' : ''}`,
    });
    return;
  }

  if (url.pathname === '/api/snapshot' && request.method === 'GET') {
    if (!localTrusted && passwordRequired && !session) {
      sendJson(response, 401, { error: '请先登录' });
      return;
    }
    sendJson(response, 200, await readJsonFile(SNAPSHOT_FILE) || {});
    return;
  }

  if (url.pathname === '/api/ship' && request.method === 'POST') {
    // 手机也能标记「已发货」：只改这一张单的发货状态，其余字段一律不动
    const canShip = localTrusted || Boolean(session) || !passwordRequired;
    if (!canShip) {
      sendJson(response, 401, { error: '请先登录' });
      return;
    }
    const body = await readBody(request, 64 * 1024);
    const id = String(body?.id || '');
    const shipped = body?.shipped === true;
    if (!id) {
      sendJson(response, 400, { error: '参数不正确' });
      return;
    }
    const current = (await readJsonFile(SNAPSHOT_FILE)) || {};
    let orders = [];
    try {
      const parsed = JSON.parse(current.orders || '[]');
      orders = Array.isArray(parsed) ? parsed : [];
    } catch {
      orders = [];
    }
    const index = orders.findIndex((item) => item && item.id === id);
    if (index < 0) {
      sendJson(response, 404, { error: '单据不存在' });
      return;
    }
    const now = new Date().toISOString();
    const next = { ...orders[index], shipped, shippedUpdatedAt: now };
    if (shipped) next.shippedAt = now;
    else delete next.shippedAt;
    orders[index] = next;
    await writeJsonFile(SNAPSHOT_FILE, { ...current, orders: JSON.stringify(orders) });
    if (!CLOUD_MODE) scheduleCloudSync();
    sendJson(response, 200, { ok: true, order: next });
    return;
  }

  if (url.pathname === '/api/snapshot' && request.method === 'POST') {
    // 电脑本机（回环地址 + 本机 Host + 本机 Origin）不需要登录即可写入；
    // 云端模式下登录后的电脑浏览器也可以写；手机会话一律只读。
    const localWrite = localTrusted && isLoopback(request.socket.remoteAddress) && isLocalOrigin(request);
    if (!localWrite && !writeAllowed) {
      if (passwordRequired && !session) {
        sendJson(response, 401, { error: '请先登录' });
        return;
      }
      sendJson(response, 403, { error: '手机端为只读访问' });
      return;
    }
    const snapshot = getSnapshotFromBody(await readBody(request));
    if (!snapshot) {
      sendJson(response, 400, { error: '订单数据格式不正确' });
      return;
    }
    await writeJsonFile(SNAPSHOT_FILE, snapshot);
    // 电脑本机保存后，顺手把最新数据同步到云端（未配置云端地址时自动跳过）
    if (!CLOUD_MODE) scheduleCloudSync();
    sendJson(response, 200, { ok: true });
    return;
  }

  sendJson(response, 404, { error: '接口不存在' });
}

