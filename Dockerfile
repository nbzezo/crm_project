# ---- Build stage ----
# node:22-bookworm (full) có sẵn build tools cho better-sqlite3 nếu prebuilt không khớp.
# Ghim dòng 22.23 (1.45.0): tag trôi `22-bookworm` có thể đổi Node giữa hai lần deploy mà không
# ai biết. Build và runtime PHẢI cùng tag (better-sqlite3 biên dịch theo ABI của Node). Nâng cấp:
# sửa cả hai dòng FROM, chạy đủ kiểm tra, ghi vào ghi chú phát hành.
FROM node:22.23-bookworm AS build
WORKDIR /app

# Dùng npm mirror để tải nhanh trên mạng VNPT (đường tới registry.npmjs.org bị nghẽn quốc tế)
ARG NPM_REGISTRY=https://registry.npmmirror.com

COPY package.json package-lock.json ./
COPY server/package.json server/package.json
COPY client/package.json client/package.json
COPY packages packages/
RUN npm ci --registry=$NPM_REGISTRY --ignore-scripts
# Build native module tu source (tranh tai prebuild tu github.com - duong VNPT cham)
RUN npm rebuild better-sqlite3 --build-from-source --registry=$NPM_REGISTRY

COPY . .
RUN npm run build

# ---- Runtime stage ----
FROM node:22.23-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3001
# Gio Viet Nam: hon 50 truy van dung `datetime('now','localtime')` (nhac hen, qua han,
# Telegram, sao luu) va so voi gio nguoi dung nhap. Khong dat thi container chay UTC,
# moi moc gio lech 7 tieng. Chep zoneinfo tu anh build cho chac: thieu thi build bao loi
# ngay, khong am tham quay ve UTC.
ENV TZ=Asia/Ho_Chi_Minh
COPY --from=build /usr/share/zoneinfo /usr/share/zoneinfo

COPY --from=build /app/package.json /app/package-lock.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/server ./server
COPY --from=build /app/packages ./packages
COPY --from=build /app/client/dist ./client/dist
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

# Tien trinh app chay bang user `node` (uid 1000), khong phai root (1.45.0). Entrypoint van
# bat dau bang root de chown volume /data cu (tao tu khi app con chay root) roi ha quyen qua
# setpriv — xem docker-entrypoint.sh.
EXPOSE 3001
ENTRYPOINT ["/docker-entrypoint.sh"]
CMD ["node", "server/dist/index.js"]
