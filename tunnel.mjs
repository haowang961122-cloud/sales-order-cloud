import { spawn } from 'node:child_process';
import { appendFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.join(ROOT, 'tools', 'cloudflared.exe');
const LOG = path.join(ROOT, '.tunnel.log');
const URL_FILE = path.join(ROOT, '.runtime-data', 'tunnel-url.txt');
const URL_PATTERN = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/gi;

const state = {
  enabled: false,
  running: false,
  starting: false,
  url: '',
  error: '',
};

let child = null;
let retryTimer = null;
let retries = 0;
let currentPort = 0;

async function appendLog(line) {
  try {
    await appendFile(LOG, `${new Date().toISOString()} [tunnel] ${line}\n`);
  } catch {}
}

export function getTunnelState() {
  return {
    enabled: state.enabled,
    running: state.running,
    starting: state.starting,
    url: state.url,
    error: state.error,
  };
}

function clearRetry() {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }
}

function scheduleRetry(reason) {
  clearRetry();
  if (!state.enabled || retries >= 6) return;
  retries += 1;
  const delay = Math.min(4000 + retries * 4000, 25000);
  retryTimer = setTimeout(() => {
    void launch();
  }, delay);
  void appendLog(`${Math.round(delay / 1000)} 秒后重试（第 ${retries} 次）：${reason}`);
}

async function launch() {
  if (!state.enabled || child || !currentPort) return;
  if (!existsSync(BIN)) {
    state.error = '未找到 tools/cloudflared.exe';
    void appendLog(state.error);
    return;
  }
  state.starting = true;
  state.error = '';
  let proc;
  try {
    proc = spawn(
      BIN,
      ['tunnel', '--url', `http://127.0.0.1:${currentPort}`, '--no-autoupdate', '--loglevel', 'info'],
      { windowsHide: true },
    );
  } catch (error) {
    state.starting = false;
    state.error = error.message;
    scheduleRetry(error.message);
    return;
  }
  child = proc;

  const onData = (chunk) => {
    const text = String(chunk);
    void appendFile(LOG, text).catch(() => {});
    const matches = text.match(URL_PATTERN);
    if (!matches || !matches.length) return;
    const url = matches[matches.length - 1].replace(/[.,]+$/, '');
    if (url === state.url) return;
    state.url = url;
    state.running = true;
    state.starting = false;
    retries = 0;
    state.error = '';
    void writeFile(URL_FILE, url, 'utf8').catch(() => {});
    void appendLog(`外网地址就绪：${url}`);
  };

  proc.stdout?.on('data', onData);
  proc.stderr?.on('data', onData);

  proc.on('error', (error) => {
    child = null;
    state.starting = false;
    state.error = error.message;
    void appendLog(`通道启动失败：${error.message}`);
    scheduleRetry('启动失败');
  });

  proc.on('exit', (code) => {
    child = null;
    state.starting = false;
    state.running = false;
    void appendLog(`通道进程退出（code=${code}）`);
    if (state.enabled) scheduleRetry(`进程退出 code=${code}`);
  });
}

export function startTunnel(port) {
  if (port) currentPort = port;
  state.enabled = true;
  clearRetry();
  retries = 0;
  if (!state.running) void launch();
  return getTunnelState();
}

export function stopTunnel() {
  state.enabled = false;
  clearRetry();
  retries = 0;
  state.running = false;
  state.starting = false;
  state.url = '';
  if (child) {
    try {
      child.kill();
    } catch {}
    child = null;
  }
  return getTunnelState();
}

export async function restartTunnel(port) {
  stopTunnel();
  await new Promise((resolve) => setTimeout(resolve, 800));
  return startTunnel(port || currentPort);
}
