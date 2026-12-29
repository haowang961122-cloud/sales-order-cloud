// 云端同步：电脑本机每次保存订单后，自动把最新数据推到云端，保证云端始终是最新的。
// 配置来源（按优先级）：环境变量 CLOUD_SYNC_URL / CLOUD_SYNC_PASSWORD，或 .runtime-data/cloud-target.json
// 该文件形如：{ "url": "https://xxx.onrender.com", "password": "xxxx" }
import { readFile, appendFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, '.runtime-data');
const TARGET_FILE = path.join(DATA_DIR, 'cloud-target.json');
const SNAPSHOT_FILE = path.join(DATA_DIR, 'snapshot.json');
const LOG_FILE = path.join(ROOT, '.cloud-sync.log');

let timer = null;
let running = false;
let pending = false;

async function log(message) {
  const line = `[${new Date().toISOString()}] ${message}\n`;
  try {
    await appendFile(LOG_FILE, line);
  } catch {
    /* 忽略日志失败 */
  }
}

function parseList(value) {
  try {
    const parsed = JSON.parse(value || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

// 手机端只改发货状态：谁最后一次改动更新就听谁的，避免电脑推送时把手机上的标记冲掉
function mergeShippedFlags(localSnapshot, remoteSnapshot) {
  const localOrders = parseList(localSnapshot.orders);
  const remoteOrders = parseList(remoteSnapshot?.orders);
  const remoteById = new Map(
    remoteOrders
      .filter((item) => item && typeof item.id === 'string')
      .map((item) => [item.id, item])
  );
  let changed = false;
  const merged = localOrders.map((order) => {
    if (!order || typeof order.id !== 'string') return order;
    const remote = remoteById.get(order.id);
    if (!remote) return order;
    const remoteAt = String(remote.shippedUpdatedAt || remote.shippedAt || '');
    if (!remoteAt) return order;
    const localAt = String(order.shippedUpdatedAt || order.shippedAt || '');
    if (localAt && localAt >= remoteAt) return order;
    if ((order.shipped === true) === (remote.shipped === true)) return order;
    changed = true;
    const next = { ...order, shipped: remote.shipped === true, shippedUpdatedAt: remoteAt };
    if (remote.shipped === true) next.shippedAt = remoteAt;
    else delete next.shippedAt;
    return next;
  });
  return { orders: JSON.stringify(merged), changed };
}

async function writeJsonFileSafe(file, data) {
  const { writeFile, rename } = await import('node:fs/promises');
  const tempFile = `${file}.tmp`;
  await writeFile(tempFile, JSON.stringify(data, null, 2));
  await rename(tempFile, file);
}

async function readTarget() {
  if (process.env.CLOUD_SYNC_URL && process.env.CLOUD_SYNC_PASSWORD) {
    return { url: process.env.CLOUD_SYNC_URL.replace(/\/+$/, ''), password: process.env.CLOUD_SYNC_PASSWORD };
  }
  try {
    const conf = JSON.parse(await readFile(TARGET_FILE, 'utf8'));
    if (conf && conf.url && conf.password) return { url: String(conf.url).replace(/\/+$/, ''), password: String(conf.password) };
  } catch {
    /* 没有配置就不启用同步 */
  }
  return null;
}

async function pushOnce() {
  const target = await readTarget();
  if (!target) return { skipped: true };

  const loginRes = await fetch(`${target.url}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ password: target.password }),
    signal: AbortSignal.timeout(30000),
  });
  if (!loginRes.ok) {
    await log(`登录云端失败：${loginRes.status}`);
    return { ok: false, status: loginRes.status };
  }
  const cookie = (loginRes.headers.getSetCookie?.() || []).map((c) => c.split(';')[0]).join('; ');

  const snapshot = JSON.parse(await readFile(SNAPSHOT_FILE, 'utf8'));

  // 手机上改过的发货状态要用最新的：先取云端快照，把手机端的改动并进来，再整体推送
  try {
    const remoteRes = await fetch(`${target.url}/api/snapshot`, {
      headers: { cookie },
      signal: AbortSignal.timeout(30000),
    });
    if (remoteRes.ok) {
      const remote = await remoteRes.json();
      const merged = mergeShippedFlags(snapshot, remote);
      if (merged.changed) {
        snapshot.orders = merged.orders;
        writeJsonFileSafe(SNAPSHOT_FILE, snapshot);
        await log('已把手机上的发货状态合并回电脑');
      }
    }
  } catch {
    /* 取不到云端快照就按本地数据推送 */
  }

  const saveRes = await fetch(`${target.url}/api/snapshot`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify(snapshot),
    signal: AbortSignal.timeout(60000),
  });
  if (!saveRes.ok) {
    await log(`推送数据失败：${saveRes.status} ${await saveRes.text().catch(() => '')}`);
    return { ok: false, status: saveRes.status };
  }
  const counts = (key) => {
    try {
      return JSON.parse(snapshot[key] || '[]').length;
    } catch {
      return 0;
    }
  };
  await log(`已同步到云端：订单 ${counts('orders')} 单、商品 ${counts('products')} 个、客户 ${counts('customers')} 个`);
  return { ok: true };
}

// 防抖：短时间内多次保存只推一次，避免频繁占用云端额度
export function scheduleCloudSync(delay = 2500) {
  if (timer) clearTimeout(timer);
  timer = setTimeout(async () => {
    timer = null;
    if (running) {
      pending = true;
      return;
    }
    running = true;
    try {
      await pushOnce();
    } catch (error) {
      await log(`同步异常：${error?.message || error}`);
    } finally {
      running = false;
      if (pending) {
        pending = false;
        scheduleCloudSync(1000);
      }
    }
  }, delay);
  if (timer.unref) timer.unref();
}

export async function pushNow() {
  return pushOnce();
}

export async function hasCloudTarget() {
  return Boolean(await readTarget());
}
