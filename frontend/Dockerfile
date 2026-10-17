# Bản build tĩnh của SPA phục vụ qua nginx, kèm CSP và các header bảo mật.
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Biến VITE_* được nhúng vào bundle lúc build.
ARG VITE_OIDC_AUTHORITY
ARG VITE_OIDC_CLIENT_ID=profitbrain-spa
ARG VITE_API_BASE_URL
ARG VITE_APP_URL
RUN npm run build

FROM nginx:1.27-alpine
# Image chính thức chạy envsubst cho /etc/nginx/templates/*.template lúc khởi động (API_ORIGIN, IDENTITY_ORIGIN).
COPY nginx/default.conf.template /etc/nginx/templates/default.conf.template
COPY --from=build /app/dist /usr/share/nginx/html
