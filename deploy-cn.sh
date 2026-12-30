#!/usr/bin/env bash
# 高定家居销售单 —— 国内轻量服务器一键部署（Ubuntu 20.04/22.04/24.04、Debian 11/12）
# 用法（在服务器上，用 root 执行）：
#   curl -fsSL https://raw.githubusercontent.com/haowang961122-cloud/sales-order-cloud/main/deploy-cn.sh | bash
# 部署完成后访问： http://服务器公网IP:8080
set -euo pipefail

APP_DIR=/opt/sales-order-app
DATA_DIR=/opt/sales-order-app-data
PORT="${PORT:-8080}"
NODE_VERSION=v22.14.0
REPO=https://github.com/haowang961122-cloud/sales-order-cloud.git
NODE_MIRROR=https://registry.npmmirror.com/-/binary/node
NPM_REGISTRY=https://registry.npmmirror.com
SERVICE=sales-order

log() { printf '\n\033[1;32m==> %s\033[0m\n' "$1"; }

if [ "$(id -u)" -ne 0 ]; then
  echo "请用 root 执行：sudo bash deploy-cn.sh" >&2
  exit 1
fi

log "1/7 安装基础工具"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y -qq
apt-get install -y -qq curl ca-certificates git xz-utils tar >/dev/null

log "2/7 安装 Node.js ${NODE_VERSION}"
if ! command -v node >/dev/null 2>&1 || [ "$(node -v)" != "${NODE_VERSION}" ]; then
  case "$(uname -m)" in
    x86_64|amd64) ARCH=x64 ;;
    aarch64|arm64) ARCH=arm64 ;;
    *) echo "不支持的 CPU 架构：$(uname -m)" >&2; exit 1 ;;
  esac
  PKG="node-${NODE_VERSION}-linux-${ARCH}"
  curl -fsSL "${NODE_MIRROR}/${NODE_VERSION}/${PKG}.tar.xz" -o /tmp/node.tar.xz
  mkdir -p /usr/local/lib/nodejs
  tar -xJf /tmp/node.tar.xz -C /usr/local/lib/nodejs
  ln -sf "/usr/local/lib/nodejs/${PKG}/bin/node" /usr/local/bin/node
  ln -sf "/usr/local/lib/nodejs/${PKG}/bin/npm" /usr/local/bin/npm
  ln -sf "/usr/local/lib/nodejs/${PKG}/bin/npx" /usr/local/bin/npx
  rm -f /tmp/node.tar.xz
fi
node -v
npm -v

log "3/7 拉取代码"
if [ -d "${APP_DIR}/.git" ]; then
  git -C "${APP_DIR}" fetch --depth=1 origin main
  git -C "${APP_DIR}" reset --hard origin/main
else
  rm -rf "${APP_DIR}"
  git clone --depth=1 "${REPO}" "${APP_DIR}"
fi

log "4/7 安装依赖并构建前端"
cd "${APP_DIR}"
npm ci --no-audit --no-fund --registry="${NPM_REGISTRY}"
node node_modules/vite/bin/vite.js build

log "5/7 准备数据目录与每日备份"
mkdir -p "${DATA_DIR}" /opt/sales-order-backups
chmod 700 "${DATA_DIR}"
cat > /etc/cron.daily/sales-order-backup <<EOF
#!/bin/sh
# 每天自动备份销售单数据，保留最近 14 份
tar -czf /opt/sales-order-backups/\$(date +%F).tgz -C /opt sales-order-app-data 2>/dev/null
ls -1t /opt/sales-order-backups/*.tgz 2>/dev/null | tail -n +15 | xargs -r rm -f
EOF
chmod +x /etc/cron.daily/sales-order-backup

log "6/7 注册开机自启服务"
cat > "/etc/systemd/system/${SERVICE}.service" <<EOF
[Unit]
Description=Gaoding Sales Order Web
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=${APP_DIR}
Environment=PORT=${PORT}
Environment=HOST=0.0.0.0
Environment=DATA_DIR=${DATA_DIR}
Environment=CLOUD_MODE=1
Environment=SKIP_BUILD=1
ExecStart=/usr/local/bin/node ${APP_DIR}/server.mjs
Restart=always
RestartSec=3
StandardOutput=append:/var/log/${SERVICE}.log
StandardError=append:/var/log/${SERVICE}.log

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable "${SERVICE}" >/dev/null
systemctl restart "${SERVICE}"
sleep 3
systemctl is-active --quiet "${SERVICE}" && echo "服务已启动" || { journalctl -u "${SERVICE}" -n 30 --no-pager; exit 1; }

log "7/7 放行端口"
if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"; then
  ufw allow "${PORT}/tcp" >/dev/null || true
  echo "已放行 ufw ${PORT} 端口"
fi
if command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state 2>/dev/null | grep -q running; then
  firewall-cmd --permanent --add-port="${PORT}/tcp" >/dev/null || true
  firewall-cmd --reload >/dev/null || true
  echo "已放行 firewalld ${PORT} 端口"
fi

PUBLIC_IP="$(curl -fsS --max-time 8 https://ipinfo.io/ip 2>/dev/null || curl -fsS --max-time 8 https://ifconfig.me 2>/dev/null || echo '服务器公网IP')"
cat <<EOF

部署完成 ✅
  访问地址： http://${PUBLIC_IP}:${PORT}
  程序目录： ${APP_DIR}
  数据目录： ${DATA_DIR}
  运行日志： /var/log/${SERVICE}.log
  常用命令： systemctl status ${SERVICE} / systemctl restart ${SERVICE}
  更新代码： bash ${APP_DIR}/deploy-cn.sh  （重新跑一遍即可）

注意：还需要在云厂商控制台的「防火墙 / 安全组」里放行 TCP ${PORT} 端口，否则外网打不开。
EOF
