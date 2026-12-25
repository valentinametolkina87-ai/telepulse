# TelePulse — Мессенджер в стиле Telegram (Node.js + Socket.io + SQLite + Google OAuth)

Полноценное веб-приложение / PWA в стиле Telegram с входом через Google, реальным временем через Socket.io и встроенной базой SQLite (`node:sqlite`).

## Что умеет
- **Регистрация и вход через Google (OAuth 2.0)** + быстрый демо/локальный вход (если ключи ещё не добавлены).
- **Чаты**: личные переписки, групповые чаты (добавление/удаление участников, роли) и **«Избранное»**.
- **Сообщения**: текст, фото (с просмотром во весь экран и вставкой `Ctrl+V`), файлы (до 25 МБ, drag & drop), эмодзи и **голосовые сообщения** (запись с микрофона + плеер с волной и скоростью `1x / 1.5x / 2x`).
- **Действия**: ответы (Reply), пересылка (Forward), реакции эмодзи, редактирование (`изм.`), удаление у себя и у всех, закреплённое сообщение в чате, копирование текста.
- **Онлайн-функции**: статусы «в сети / был(а) в...», «печатает… / записывает голосовое…», галочки отправки и прочтения (`✓ / ✓✓`).
- **Организация**: поиск по чатам/пользователям и внутри чата, папки чатов (встроенные и пользовательские), закрепление чатов, отключение звука, тёмная и светлая темы, звуковые уведомления, установка как **PWA**.

---

## Быстрый запуск локально

```bash
# 1. Установка зависимостей (уже выполнена при сборке)
npm run install:all

# 2. Сборка фронтенда (React + Vite -> /public)
npm run build

# 3. Запуск сервера (http://localhost:3001)
npm start
```

После запуска откройте **http://localhost:3001**.  
Чтобы проверить чат в реальном времени без Google-ключей: откройте обычное окно под **Алексеем**, а окно инкогнито под **Марией** — найдите друг друга через поиск и пишите!

---

## Как подключить настоящий вход через Google (OAuth 2.0)

1. Скопируйте файл `.env.example` в `.env`.
2. Откройте [Google Cloud Console → Credentials](https://console.cloud.google.com/apis/credentials).
3. Создайте проект (если ещё нет) и настройте **OAuth consent screen** (External → укажите название приложения и email).
4. Нажмите **Create Credentials → OAuth client ID → Web application**:
   - **Authorized JavaScript origins**: `http://localhost:3001`
   - **Authorized redirect URIs**: `http://localhost:3001/api/auth/google/callback`
5. Скопируйте **Client ID** и **Client Secret** в ваш `.env`:
   ```env
   GOOGLE_CLIENT_ID=ваш_client_id.apps.googleusercontent.com
   GOOGLE_CLIENT_SECRET=ваш_client_secret
   SESSION_SECRET=любая_длинная_случайная_строка
   APP_URL=http://localhost:3001
   ```
6. (По желанию) Поставьте `ALLOW_DEMO_AUTH=0`, чтобы оставить **только** вход через Google.
7. Перезапустите сервер: `npm start`.

---

## Деплой в интернет (HTTPS-ссылка бесплатно через Render)

В проект уже добавлены `Dockerfile`, `render.yaml` и `/api/health` — сервер сам подхватывает `RENDER_EXTERNAL_URL` (или `RAILWAY_PUBLIC_DOMAIN`) и настраивает `trust proxy` + `Secure` cookie.

1. Создай новый репозиторий на GitHub (например, `telepulse`) и загрузи туда файлы проекта (можно перетащить всё прямо через браузер: без `node_modules`, `data`, `uploads`, `public`, `.env`).
2. Зайди на [render.com](https://render.com) → войди через GitHub.
3. Нажми **New → Blueprint** (или **New → Web Service**) и выбери репозиторий `telepulse`.
   - Если через **Web Service**: Runtime выбери **Docker**, Plan — **Free**, Health Check Path — `/api/health`.
4. Нажми **Deploy**. Через 2–3 минуты получишь ссылку вида `https://telepulse-xxxx.onrender.com`.
5. (По желанию) Для настоящего входа через Google добавь в Google Cloud Console новый Redirect URI `https://telepulse-xxxx.onrender.com/api/auth/google/callback`, а в **Environment** на Render задай `GOOGLE_CLIENT_ID` и `GOOGLE_CLIENT_SECRET`.

> **Важно про бесплатный Render:**
> - После 15 минут бездействия сервис «засыпает» (первое открытие потом занимает ~50 сек).
> - На бесплатном тарифе диск временный: при перезапуске/обновлении база SQLite и файлы сбрасываются. Для постоянной истории чатов позже можно подключить внешнюю БД (например, Supabase / Turso / Postgres) или платный диск.

## Установка как приложение (PWA)
В Chrome / Edge откройте `http://localhost:3001` и нажмите иконку **«Установить»** в адресной строке (на телефоне — «Добавить на главный экран»).

## Где лежат данные
- База SQLite: `data/telepulse.sqlite`
- Загруженные фото, файлы и голосовые: `uploads/`
