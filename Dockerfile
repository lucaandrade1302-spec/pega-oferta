FROM node:22-bookworm-slim AS base
WORKDIR /app

# Chrome estável + bibliotecas gráficas mínimas para executar em tela virtual.
# O navegador roda como usuário node; a aplicação nunca precisa de --no-sandbox.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl gnupg fonts-liberation xvfb gosu \
       libasound2 libatk-bridge2.0-0 libatk1.0-0 libc6 libcairo2 libcups2 libdbus-1-3 \
       libdrm2 libgbm1 libglib2.0-0 libgtk-3-0 libnspr4 libnss3 libpango-1.0-0 \
       libx11-6 libx11-xcb1 libxcb1 libxcomposite1 libxdamage1 libxext6 libxfixes3 libxrandr2 \
    && install -d -m 0755 /etc/apt/keyrings \
    && curl -fsSL https://dl.google.com/linux/linux_signing_key.pub | gpg --dearmor -o /etc/apt/keyrings/google-chrome.gpg \
    && chmod 0644 /etc/apt/keyrings/google-chrome.gpg \
    && echo "deb [arch=amd64 signed-by=/etc/apt/keyrings/google-chrome.gpg] http://dl.google.com/linux/chrome/deb/ stable main" > /etc/apt/sources.list.d/google-chrome.list \
    && apt-get update \
    && apt-get install -y --no-install-recommends google-chrome-stable \
    && rm -rf /var/lib/apt/lists/*

ENV CHROME_BIN=/usr/bin/google-chrome-stable
ENV CHROMIUM_PATH=/usr/bin/google-chrome-stable
ENV DISPLAY=:99

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
# O WhatsApp é um serviço separado e precisa das próprias dependências.
RUN npm ci --prefix servicos/whatsapp
RUN npm run build

ENV NODE_ENV=production
ENV PORT=8080
ENV APP_URL=http://127.0.0.1:8080
ENV PEGA_DADOS_DIR=/app/dados
ENV PEGA_WHATSAPP_DADOS_DIR=/app/dados/whatsapp
ENV PEGA_ML_HEADLESS=0

RUN mkdir -p /app/dados && chown -R node:node /app

EXPOSE 8080

# A tela virtual permite Chrome com janela sem expor VNC/noVNC na internet.
# O volume persistente pode chegar como root; ajustamos a posse e então
# iniciamos painel, WhatsApp e coletor com o usuário sem privilégios.
CMD ["sh", "-c", "mkdir -p /app/dados && chown -R node:node /app/dados && chmod 700 /app/dados && exec gosu node sh -c 'umask 077; Xvfb :99 -screen 0 1280x800x24 -nolisten tcp -ac & exec node scripts/tudo.mjs --producao'"]
