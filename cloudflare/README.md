# Быстрый WebSocket-сервер EvalChess на Cloudflare Workers (Free)

Этот воркер работает на бесплатном плане **Cloudflare Workers + Durable Objects (SQLite)** — без «сна», без своего домена и с задержкой ~20–50 мс.

## Деплой через панель Cloudflare (из GitHub, без терминала)
1. Откройте [dash.cloudflare.com](https://dash.cloudflare.com) → **Workers & Pages** → **Create** → **Workers** → **Continue with GitHub**.
2. Выберите репозиторий `olgasakun72-bot/EvalChess` (ветка `main`).
3. В настройках сборки укажите:
   - **Root directory**: `cloudflare`
   - **Build command**: `npm install`
   - **Deploy command**: `npx wrangler deploy`
4. Нажмите **Save and Deploy**.
5. Полученный адрес вида `https://evalchess-ws.<ваш-субдомен>.workers.dev` вставьте в **⚙ Настройки → Сервер синхронизации** на сайте в формате:
   `wss://evalchess-ws.<ваш-субдомен>.workers.dev/ws`

## Деплой с компьютера (альтернатива)
```bash
cd cloudflare
npm install
npx wrangler login
npx wrangler deploy
```
