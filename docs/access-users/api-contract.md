# Контракт чтения пользователей

Это предложенный mock-контракт рядом с существующим access API. Прежние `GET access/directory/`, `POST access/assignments/` и `DELETE access/assignments/:id/` не меняют семантику. `scope=corporation` у directory по-прежнему возвращает только назначения с `scope.type === 'corporation'`.

Live (`VITE_API_MODE` не `mock`) эти запросы не отправляет. Страница списка и карточка показывают экран недоступности и не монтируют query.

Ответы — только разрешённые DTO. Токенов, паролей, хешей и полного mock-документа в них нет. Legacy platform-admin API не используется.

## `GET /mock-api/access/users/`

Параметры:

| Параметр | Значение |
| --- | --- |
| `organization` | `all` или id организации. Пустое значение трактуется как `all` |
| `q` | подстрока имени или рабочей почты, до 200 символов |
| `page` | с 1, по умолчанию 1 |
| `pageSize` | по умолчанию 20, максимум 50 |
| `role` | ID роли для фильтрации по видимым назначениям |
| `unassigned` | `1` для пользователей без видимых назначений в выбранной области. Используется отдельно от `role` |

Ошибки: `400 invalid_organization`, `400 invalid_query`, `400 invalid_page`, `404 not_found` для неизвестной организации этой корпорации, `403 forbidden` без count, если организацию нельзя читать или читать справочник негде.

`200`:

```json
{
  "accessVersion": 1,
  "corporationId": 1,
  "coverage": "corporation",
  "organizations": [{ "id": 101, "shortName": "Лаб. А" }],
  "projects": [{ "id": 1001, "name": "Проект А-1", "organizationId": 101 }],
  "query": { "organization": "all", "q": "", "page": 1, "pageSize": 20 },
  "count": 1,
  "users": [],
  "roleOptions": [],
  "canAssign": true
}
```

`coverage` принимает значение `corporation` у суперадминистратора установки и `granted` у остальных. `count` включает только видимых пользователей после всех фильтров и до разбивки на страницы. `query` повторяет разобранные аргументы. Один пользователь появляется один раз даже при нескольких назначениях. `roleOptions` содержит роли из видимых назначений в выбранной области. `canAssign` определяет доступность выбора сотрудников для назначения.

Строка включает `id`, `fullName`, `email`, `status` (`active` | `blocked`), `corporateSuperadmin`, видимые `organizations` и `assignments`. У назначения в читаемой области есть `id`, роль, область и `canRevoke`. Поле `roleArea` задаёт ссылку на определение роли при наличии права её чтения.

## `GET /mock-api/access/users/:userId/`

`userId` — положительное целое. Иначе и для скрытого человека: `404 { "code": "not_found" }`.

`200` добавляет к полям списка `canAssign`, `roleChoices` и `effectiveAccess`. Вариант назначения включает `id`, `displayName`, `description`, `ownerScope`, `operational`, `hasDelegation` и `scopes[]` с `assignable` и `reason`. В список областей попадают те, где актор может управлять назначением и получатель допустим.

`effectiveAccess` группирует действующие операционные права по читаемым областям. Каждая группа содержит пары ресурса и действия от применимых ролей и системных полномочий. Для назначения за пределами видимой области возвращаются пары без названия и идентификатора роли. Для заблокированного пользователя области содержат пустые наборы.

## `GET /mock-api/access/assignment-options/?users=2,3`

Запрос принимает от одного до двадцати уникальных идентификаторов видимых пользователей. Ответ содержит `accessVersion`, каталоги областей и `roleChoices` с парами роли и области, доступными для назначения всем выбранным пользователям.

## Запись

- `POST /mock-api/access/assignments/` с `{ userId, roleId, scope, expectedAccessVersion }`
- `DELETE /mock-api/access/assignments/:assignmentId/?expectedAccessVersion=`
- `POST /mock-api/access/assignments/batch/` с `{ userIds, roleId, scope, expectedAccessVersion }`. Сервер применяет проверки обычного назначения к каждому получателю. При отказе любое изменение в этой операции отменяется. При успехе ответ содержит `{ assigned, unchanged }`.

`409 stale_write` не меняет назначения и capability. Идемпотентный повтор отвечает `200` и не создаёт вторую строку. `403` на создании или снятии оставляет уже существующие назначения.
