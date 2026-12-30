import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { handleApi, isApiPath, sendJson } from './shared-api.mjs';
import { startTunnel } from './tunnel.mjs';
import { hasCloudTarget, pushNow } from './cloud-sync.mjs';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const DIST = path.join(ROOT, 'dist', 'output');
const RESOURCE_DIST = path.join(ROOT, 'dist', 'output_resource');
const PORT = Number(process.env.PORT || 27123);
// 监听全部网卡，手机在同一 Wi-Fi 下即可访问；手机端仍由密码校验保护且只读。
const HOST = process.env.HOST || '0.0.0.0';
// 云端镜像里 dist 已经预构建好，跳过构建；本地默认每次启动重新构建
const SKIP_BUILD = process.env.SKIP_BUILD === '1';
const CLOUD_MODE = process.env.CLOUD_MODE === '1';
function contentType(file) {
  const ext = path.extname(file).toLowerCase();
  return ({
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.ico': 'image/x-icon',
    '.woff': 'font/woff',
    '.woff2': 'font/woff2',
  })[ext] || 'application/octet-stream';
}

if (!SKIP_BUILD) {
  const build = spawnSync(process.execPath, [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'], {
    cwd: ROOT,
    stdio: 'inherit',
    windowsHide: true,
  });
  if (build.error || build.status !== 0) {
    console.error('应用构建失败，远程访问服务未启动。');
    process.exit(1);
  }
}

async function serveStatic(request, response, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    response.writeHead(400).end('Bad Request');
    return;
  }
  const assetPath = decoded.startsWith('/assets/');
  const assetRelativePath = assetPath ? decoded.slice('/assets/'.length) : '';
  const candidate = assetPath
    ? path.resolve(RESOURCE_DIST, 'assets', assetRelativePath)
    : path.resolve(DIST, `.${decoded}`);
  const allowedRoot = assetPath ? path.join(RESOURCE_DIST, 'assets') : DIST;
  const isInsideDist = candidate === allowedRoot || candidate.startsWith(`${allowedRoot}${path.sep}`);
  let file = isInsideDist && !decoded.endsWith('/') ? candidate : path.join(DIST, 'index.html');
  try {
    const bytes = await readFile(file);
    response.writeHead(200, {
      'Content-Type': contentType(file),
      'Cache-Control': file.endsWith('index.html') ? 'no-store' : 'public, max-age=3600',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
    });
    response.end(request.method === 'HEAD' ? undefined : bytes);
  } catch (error) {
    if (error?.code === 'ENOENT' && path.extname(file) === '') {
      file = path.join(DIST, 'index.html');
      try {
        response.writeHead(200, { 'Content-Type': contentType(file), 'Cache-Control': 'no-store' });
        response.end(await readFile(file));
      } catch {
        response.writeHead(503).end('请先构建应用');
      }
      return;
    }
    response.writeHead(error?.code === 'ENOENT' ? 404 : 500).end('Not Found');
  }
}

const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (isApiPath(url.pathname)) {
      await handleApi(request, response, url);
      return;
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405).end('Method Not Allowed');
      return;
    }
    await serveStatic(request, response, url.pathname);
  } catch (error) {
    console.error('Request failed:', error);
    if (!response.headersSent) sendJson(response, error?.status || 500, { error: error?.message || '服务暂时不可用' });
    else response.end();
  }
});

server.listen(PORT, HOST, async () => {
  console.log(`销售单服务已启动：http://${HOST}:${PORT}`);
  if (CLOUD_MODE) {
    console.log('云端模式：登录后的电脑浏览器可写数据，手机只读');
    return;
  }
  // 启动时自动建立外网通道（手机不在同一网络也能查看），可在「手机访问设置」里关闭。
  let tunnelEnabled = true;
  try {
    const settings = JSON.parse(await readFile(path.join(ROOT, '.runtime-data', 'settings.json'), 'utf8'));
    tunnelEnabled = settings?.tunnelEnabled !== false;
  } catch {}
  if (tunnelEnabled) {
    const tunnel = startTunnel(PORT);
    console.log(`外网通道启动中：${tunnel.starting ? '正在建立' : '已开启'}`);
  } else {
    console.log('外网通道已关闭（可在「手机访问设置」里重新开启）');
  }
  // 开机后把本机数据推一次到云端，云端免费实例重启丢数据时能自动补回来
  if (await hasCloudTarget()) {
    pushNow()
      .then((result) => console.log(result?.ok ? '已把最新数据同步到云端' : '云端同步失败，稍后保存订单时会自动重试'))
      .catch(() => console.log('云端同步失败，稍后保存订单时会自动重试'));
    // 免费云端重启会清空数据：电脑开着时每 3 分钟兜一次底，手机上随时打开都能看到数据
    const timer = setInterval(() => {
      pushNow().catch(() => undefined);
    }, 3 * 60 * 1000);
    timer.unref?.();
  }
});

server.on('error', (error) => {
  console.error('销售单服务启动失败：', error.message);
  process.exitCode = 1;
});
