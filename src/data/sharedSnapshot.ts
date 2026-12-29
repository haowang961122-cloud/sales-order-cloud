const STORAGE_NAMESPACE = 'sales-order-app';
const SHARED_KEYS = ['orders', 'order-sequences', 'footer-note', 'customers', 'products'];
// 以 id 去重合并的列表型数据
const LIST_KEYS = ['orders', 'customers', 'products'];

export type SharedSnapshot = Record<string, string | null>;

const storageKey = (key: string) => `${STORAGE_NAMESPACE}:${key}`;

// 服务端在 /api/status 里告知的权限：云端模式下登录后的电脑浏览器为 true，手机为 false。
let serverAllowsWrite = false;
let cloudModeEnabled = false;

export function setAccessMode(mode: { writeAllowed?: boolean; cloudMode?: boolean }): void {
  if (typeof mode.writeAllowed === 'boolean') serverAllowsWrite = mode.writeAllowed;
  if (typeof mode.cloudMode === 'boolean') cloudModeEnabled = mode.cloudMode;
}

export function isCloudMode(): boolean {
  return cloudModeEnabled;
}

function isLocalHost(): boolean {
  return window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1';
}

// 能写数据：本机浏览器，或云端里被服务端认定为可写的电脑浏览器
export function isLocalDesktop(): boolean {
  return serverAllowsWrite || isLocalHost();
}

export function getLocalSnapshot(): SharedSnapshot {
  return Object.fromEntries(SHARED_KEYS.map((key) => [key, localStorage.getItem(storageKey(key))]));
}

// 手机端：只读，直接以服务端快照为准
export function applySharedSnapshot(snapshot: SharedSnapshot): void {
  for (const key of SHARED_KEYS) {
    const value = snapshot[key];
    if (typeof value === 'string') localStorage.setItem(storageKey(key), value);
    else localStorage.removeItem(storageKey(key));
  }
}

function parseList(value: string | null): Array<Record<string, unknown>> {
  if (!value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    return Array.isArray(parsed) ? (parsed as Array<Record<string, unknown>>) : [];
  } catch {
    return [];
  }
}

function parseObject(value: string | null): Record<string, unknown> {
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

/**
 * 电脑端：本机数据为准。
 * 登录、刷新、断线重连时只把服务端多出来的记录并进来，绝不用服务端快照覆盖本机刚保存的订单，
 * 避免"刚保存的销售单在历史记录里消失"。
 */
export function mergeSharedSnapshot(remote: SharedSnapshot): void {
  for (const key of SHARED_KEYS) {
    const remoteValue = remote[key];
    if (typeof remoteValue !== 'string') continue;

    let localValue: string | null = null;
    try {
      localValue = localStorage.getItem(storageKey(key));
    } catch {
      return; // 本机存储不可用，保持现状
    }

    if (!localValue) {
      localStorage.setItem(storageKey(key), remoteValue);
      continue;
    }

    if (LIST_KEYS.includes(key)) {
      const local = parseList(localValue);
      const localIds = new Set(
        local.map((item) => (item && typeof item.id === 'string' ? item.id : '')).filter(Boolean)
      );
      const extra = parseList(remoteValue).filter((item) => {
        const id = item && typeof item.id === 'string' ? item.id : '';
        return !id || !localIds.has(id);
      });
      if (extra.length > 0) {
        localStorage.setItem(storageKey(key), JSON.stringify([...local, ...extra]));
      }
      continue;
    }

    if (key === 'order-sequences') {
      const local = parseObject(localValue);
      const merged: Record<string, unknown> = { ...parseObject(remoteValue) };
      for (const [date, sequence] of Object.entries(local)) {
        merged[date] = Math.max(Number(merged[date]) || 0, Number(sequence) || 0);
      }
      localStorage.setItem(storageKey(key), JSON.stringify(merged));
      continue;
    }

    // footer-note 等单值数据：本机已有就保留本机
  }
}

type SyncErrorHandler = (message: string) => void;

let syncQueue: Promise<void> = Promise.resolve();
let syncErrorHandler: SyncErrorHandler | null = null;
let lastSyncErrorAt = 0;

export function setSyncErrorHandler(handler: SyncErrorHandler | null): void {
  syncErrorHandler = handler;
}

// PC 本机是数据来源。手机端只读共享快照，不会覆盖电脑里的数据。
export function queueSharedSnapshotSync(): void {
  if (!isLocalDesktop()) return;
  const snapshot = getLocalSnapshot();
  syncQueue = syncQueue
    .catch(() => undefined)
    .then(async () => {
      const response = await fetch('/api/snapshot', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(snapshot),
      });
      if (!response.ok) {
        throw Object.assign(new Error('共享数据同步失败'), { status: response.status });
      }
    });
  void syncQueue.catch((error: unknown) => {
    console.error(error);
    if (!syncErrorHandler) return;
    const now = Date.now();
    if (now - lastSyncErrorAt < 8000) return; // 连续保存时不要反复弹提示
    lastSyncErrorAt = now;
    const status = (error as { status?: number } | null)?.status;
    syncErrorHandler(
      status === 401
        ? '订单已保存在本机，但登录已过期，暂时无法同步到手机。请刷新本页重新登录，本机订单会自动合并并同步。'
        : '订单已保存在本机，但同步到手机失败。请稍后重试，或刷新页面重新登录。'
    );
  });
}
