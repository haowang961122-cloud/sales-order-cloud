# 高定家居销售单 —— 云端部署镜像
# 用法：docker build -t sales-order-cloud . && docker run -d -p 8080:8080 -v sales-data:/data sales-order-cloud
FROM node:22-bookworm-slim

WORKDIR /app

# 云端模式：登录后的电脑浏览器可写数据，手机只读；数据目录放 /data（挂载卷持久化）
ENV PORT=8080 \
    HOST=0.0.0.0 \
    DATA_DIR=/data \
    CLOUD_MODE=1 \
    SKIP_BUILD=1

COPY package.json package-lock.json .npmrc ./
RUN npm ci --no-audit --no-fund

COPY . .
# 镜像里预构建前端，运行时不重复构建
RUN node node_modules/vite/bin/vite.js build

EXPOSE 8080
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||8080)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.mjs"]
