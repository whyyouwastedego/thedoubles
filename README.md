# The Double — Next.js

Перенос исходного HTML-приложения в проект Next.js. Интерфейс, стили и исходная логика шифров сохранены; Next.js отвечает за оболочку и загрузку приложения на клиенте.

## Запуск

Требуется Node.js 18.18+.

```bash
npm install
npm run dev
```

Откройте http://localhost:3000.

## Production

```bash
npm run build
npm start
```

## Структура

- `app/` — Next.js App Router, layout и страница приложения.
- `app/globals.css` — стили исходного интерфейса.
- `public/legacy-content.html` — разметка интерфейса.
- `public/legacy.js` — логика шифрования, автодетекта, Энигмы и каталога.

Примечание: исходная DOM-логика оставлена без переписывания в React, чтобы сохранить поведение исходного HTML максимально близко.
