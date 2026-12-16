# Контракты конструктора БД

Префикс mock — существующий `MOCK_PREFIX`. Работоспособность этих маршрутов в mock не означает, что production API их уже принимает. Live-сборку клиент не переключает на фиктивный ответ.

## Уже существовавшие маршруты

Оставлены без смены URL:

- `organizations/:id/structure-element-group/`
- `organizations/:id/structure-element/`
- `organizations/:id/structure-element/multiple-update/`
- `organizations/:id/structure-element-field/`
- `organizations/:id/structure-element-object/`
- `organizations/:id/get-combined-constructor-data/`

В тела полей добавлены необязательные `directory_id`, `relation_target_id`, `relation_target_ids`, `relation_target_tab_id`, `system_relation`, `relation_match_source_field_id`, `relation_match_target_field_id`, `relation_match_target_field_ids`. У вкладки и у узла необязателен `report_tab_mode`. Старый клиент, который их не шлёт, продолжает работать: список без `directory_id` по-прежнему требует `dropdown_choices`. Если у узла задан `report_tab_mode`, отчёт использует его; иначе остаётся режим вкладки.

`DELETE structure-element-object/:rowId/` принимает необязательный query `confirm`. Без зависимых записей подтверждение не требуется, ответ по-прежнему `204`.

## Реализовано только в MSW

| Метод | URL | Право | Ответ |
| --- | --- | --- | --- |
| GET | `.../structure-element-object/?group=&structure_element=` | `constructor.records` read | `{ id, label, tabId, values }` |
| GET | `.../structure-element-object/:rowId/dependents/` | `constructor.records` delete | `{ id, confirm, dependents }` |
| GET | `.../constructor-templates/` | `constructor.schema` read | список, включая системный шаблон |
| POST | `.../constructor-templates/` | `constructor.schema` create | пользовательский шаблон |
| POST | `.../constructor-templates/:id/apply/` | `constructor.schema` create и права справочников, если шаблон их создаёт | `{ templateId, nodes, records: 0 }` |
| DELETE | `.../constructor-templates/:id/` | `constructor.schema` delete | пользовательский шаблон; системный — `409 system_template` |
| POST | `.../constructor-setup/` | `constructor.schema` create | пустая инициализация |
| POST | `.../constructor-dropdown-migration/` | schema update, directories.structure update, records update | `{ migrated }` |

Коды отказа, которые уже проверяет mock: `forbidden`, `invalid_relation`, `invalid_value`, `in_use`, `source_change_blocked`, `choice_in_use`, `stale_dependents`, `structure_exists`, `system_template`.

`confirm` для удаления — отсортированные id зависимых записей через запятую. Если набор изменился, mock возвращает `409 stale_dependents` и не пишет состояние. Удаление корня и зависимых выполняется одним изменением состояния.

Если предпросмотр зависимостей не удался, включая `404`, клиент не вызывает `DELETE`. Запись остаётся. Подтверждённый список отправляется одним `DELETE` с `confirm`. Пока live не отдаёт предпросмотр и не обрабатывает `confirm` атомарно, удаление записи со связями на production недоступно из интерфейса.

## Что нужно от реального backend

1. Принять новые необязательные поля DTO и сохранять их, не требуя их у старых клиентов.
2. Хранить значение списка как ссылку на запись справочника и отдавать `409 in_use`, если запись или справочник используются полем конструктора.
3. Отклонять смену источника списка и цели связи, если у поля есть сохранённые значения.
4. Проверять правила связи при сохранении записи: совпадение полей, несколько допустимых узлов, пустую исходную связь, обязательность и запрет, исключительность между узлами. Обязательность и запрет сравнивать со стабильным ключом значения справочника, а не с текущим названием. Ключ задаётся при создании значения и сохраняется при переименовании. Для значений без ключа допустимо прежнее сравнение с текущей подписью. Шаблон передаёт исходные подписи и, если они есть, `valueKeys`.
5. Реализовать `GET .../dependents/` и атомарный `DELETE` с `confirm`. Без этого маршрута клиент запись не удаляет. Применение шаблона — одна транзакция. Стартовые значения справочника требуют `directories.structure` update и `directories` update.
6. В отчёте для режима `columns` присоединять связанную запись по id, а не по позиции, и отдавать `display` отдельно от сохранённого `value`.
7. Не включать рабочие записи, файлы и чужие справочники в шаблон. Справочники шаблона принадлежат целевой организации и получают новые id.

8. Пользовательский шаблон применяется только в той организации, которой принадлежит. Общий каталог шаблонов между организациями этим контрактом не добавляется.
9. Автонумерация идентификатора, если её добавят отдельно, должна быть последовательностью сервера для организации, узла и вкладки. Клиент не вычисляет следующий номер по количеству уже загруженных записей. Поле Identifier в текущем контракте остаётся обычным целым.
10. Подписи колонок вкладок параметров («Значение мД», «ID керн») — отображение. Их не нужно сохранять как новые правила связи. Если сервер когда-нибудь будет отдавать заголовки, ключ вкладки должен быть стабильным (`param-porosity` и аналоги), а не русской подписью.

До этих изменений источником истины для live остаётся сервер. Mock не подменяет отсутствующий production-ответ успешным результатом.

## Обновление 16.12.2026, только mock

Новые поля ответа узла: `required_relation_field_ids`, `behavior_profile`. `demo_behavior_profile` и `demo_report_tab_mode` — алиасы для уже проверенных функций отчёта, в mock DB не хранятся. Поле может иметь `auto_relation`. Узел, вкладка и поле могут хранить `templateKey`; клиент его не присылает.

`PATCH structure-element-group` принимает `required_relation_field_ids` и, только в mock, `sync_relation_fields: true`. Новая структурная связь не может указывать на себя, потомка, чужую организацию или замыкать цикл по `related_groups`. Уже сохранённая legacy-связь при повторной отправке остаётся. Если изменение родителя или связей лишает вкладку допустимого пути, ответ `409 tab_link_conflict`, состояние не меняется.

Вкладка может ссылаться на другую вкладку своего узла. Межузловая ссылка по-прежнему только на родителя или структурно связанный узел. Цикл и ссылка на потомка — `400 invalid_relation`.

Обязательная связь пустой таблицы включается. Если в строке значение пустое, `409 required_relation_in_use`. Создание и изменение записи без обязательной связи — `400 required_relation`. Снятие обязательности значение не удаляет.

`GET organizations/:organizationId/constructor-templates/:templateId/` читает системный или доступный local/corporate шаблон. Значения справочников только при `directories.read`. Ничего не материализует.

Шаблоны отчёта, не шаблоны БД:

- `GET/POST organizations/:organizationId/report-templates/`
- `GET/PATCH/DELETE organizations/:organizationId/report-templates/:templateId/`

Список и чтение требуют `reports.read`. Создание, изменение и удаление требуют `reports.read` и `reports.generate`. `ownerUserId` берётся из сессии. Шаблон хранит id узлов, вкладок и полей, фильтры по ключу колонки, путь, `revision`. Пустая конфигурация — `400 empty_template`. Повтор названия у того же владельца — `409 duplicate_title`. Чужой `revision` — `409 stale_write`. Удаление шаблона не удаляет строки конструктора.

Экспорт структуры в браузере: JSON `format: inlog-db-constructor-schema`, `formatVersion: 1`. Без записей, результатов отчёта и сессий. Если справочник недоступен, его значения не попадают в файл, а `directoriesIncomplete` равен true. Импорт этого JSON не реализован.

