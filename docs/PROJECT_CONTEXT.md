# Контекст проекта

Краткая карта модулей. Детали — в предметных документах из [README.md](README.md). Источник истины при расхождении — код.

## Модули

| Область | UI | Контракт и mock |
| --- | --- | --- |
| Вход и сессия | `src/pages/auth`, `src/features/auth`, `src/app/session` | `src/entities/session`, `src/app/mocks/auth` |
| Доступ и роли | `src/pages/app/access` | `src/entities/access`, `docs/access-users/` |
| Организации | `src/pages/app/organizations`, `src/pages/dashboard/settings` | `docs/organizations-projects/` |
| Первый запуск | `src/features/installation-setup` | `docs/first-run/` |
| Персонал и справочники | `src/features/reference`, `src/pages/app/organizations` | `docs/personnel-directories/` |
| Конструктор | `src/pages/admin/admin-constructor` | `docs/constructor-v2/` |
| Формы, таблицы, разделы | `src/pages/app/forms`, `src/pages/app/sections` | `docs/stage-3b/`, `docs/stage-3v/`, `docs/stage-3g/` |
| Пробы | `src/pages/app/samples` | `src/app/mocks/samples` |
| Заявки | `src/pages/app/requests` | `src/app/mocks/requests` |
| Задачи, отчёты, доска, геомеханика | `src/features/tasks`, `src/features/report`, `src/features/whiteboard`, `src/pages/dashboard` | `docs/stage-2a/legacy-api-map.md`, `docs/migration/06-preservation-checklist.md` |

Данные идут по цепочке RTK Query → MSW → сервис → repository. UI не читает IndexedDB. Новые endpoints подключаются через существующие API и `platformApi.injectEndpoints` в `src/shared/api/platformApi.ts`.

## Хранилище

- Документ mock: `schemaVersion` = `MOCK_SCHEMA_VERSION` в `src/app/mocks/db/constants.ts` (сейчас 29).
- IndexedDB: `MOCK_DB_VERSION` = 1. Это не версия документа.
- Демонстрационный namespace: `inlog:mock:corporate-v2`. Личная установка: `inlog:mock:personal-v1`. Сценарий: `inlog:mock:scenario`.
- Миграции: `src/app/mocks/db/migrate.ts`. Неизвестную новую версию не сбрасывать. Logout не очищает базу.

## Доступ

- Регистрация и синхронизация сотрудника не выдают рабочие права. Без назначений сессия остаётся `pending`, экран «Доступ пока не назначен»: `src/app/session/SessionScreens.tsx`, `docs/first-run/model.md`.
- `corporate_superadmin` — системная capability в `systemCapabilities`, не название роли. Каталог разворачивается в `src/entities/access/model/grants.ts`. Неизвестный resource/action владельцу не открывается. Область `own` каталогом не покрывается.
- Название роли, email и legacy `admin` прав не дают.

## Пробы и заявки

- `steelWorkspace` в `src/app/mocks/samples/registry-settings.ts`: организация — лаборатория и шаблон конструктора `STEEL_PIPE_TEMPLATE_ID`. От этого флага зависят `constructorEnabled` реестра проб и лабораторный режим заявок.
- `RequestsPage` при `GET .../lab-requests/:organizationId/availability/` с `enabled: true` показывает лабораторные заявки, иначе обычные заявки заказчика.
- Новая связь заявки с пробой: `src/app/mocks/requests/sample-links.ts`. Уже сохранённый id остаётся; новый id можно добавить только из своей организации при праве чтения реестра.
- Настройки реестра проб: отдельная страница `/samples/settings` (`SampleRegistrySettingsPage`). Та же структура открывается в «Справочники → Атрибуты → Реестр проб». Контракт: `docs/sample-registry/model.md`. Настройки лабораторных заявок: `LabRequestSettings` на `/requests` в лабораторном режиме.
