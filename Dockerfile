FROM node:22-alpine AS base
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
# O WhatsApp e um servico separado e precisa das proprias dependencias.
RUN npm ci --prefix servicos/whatsapp
RUN npm run build

ENV NODE_ENV=production
ENV PORT=8080
ENV APP_URL=http://127.0.0.1:8080
ENV PEGA_DADOS_DIR=/app/dados
ENV PEGA_WHATSAPP_DADOS_DIR=/app/dados/whatsapp

EXPOSE 8080
# Inicia painel, WhatsApp e coletor sob o supervisor do projeto.
CMD ["node", "scripts/tudo.mjs", "--producao"]
