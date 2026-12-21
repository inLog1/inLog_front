# inLog

Корпоративный интерфейс лаборатории: организации, доступ, персонал, справочники, конструктор, формы, разделы, пробы, заявки, задачи и отчёты.

## Стек

React, Vite, TypeScript strict, Tailwind 4, shadcn/Radix, RTK Query, React Router, i18next.

## Установка

```bash
npm ci
```

Скопируйте нужные переменные из `.env.example` и `.env.mock`. Секреты в репозиторий не кладите.

## Mock

Интерфейс разрабатывается только в mock-режиме:

```bash
npm run dev:mock
```

Сборка mock: `npm run build`. Тесты: `npm test`. Проверка стиля: `npm run lint`.

`apiMode` (`mock` / `live`) отделён от `authMode` (`local` / `sso` / `mixed`). Mock SSO — тестовая страница, не корпоративная интеграция. В live нет fallback на тестовую личность.

Демонстрационные аккаунты и публичный пароль фикстур: [docs/users.md](docs/users.md).

## Документация

- [docs/README.md](docs/README.md) — карта документов
- [docs/WORKFLOW.md](docs/WORKFLOW.md) — база, ветки и PR
- [docs/PROJECT_CONTEXT.md](docs/PROJECT_CONTEXT.md) — модули и контракты
- [docs/UI.md](docs/UI.md) — контролы и визуальные правила
- [AGENTS.md](AGENTS.md) — правила для агентов
