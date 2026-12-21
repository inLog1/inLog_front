# UI

Контролы берите из `src/shared/ui`. Токены темы: `src/shared/styles/index.css`. Не подменяйте существующий контрол нативным видимым `select`, `input type="checkbox"` и подобными без технического обоснования.

## Экспорты

| Контрол | Файл | Экспорт | Пример |
| --- | --- | --- | --- |
| Select | `select.tsx` | `Select`, `SelectTrigger`, `SelectValue`, `SelectContent`, `SelectItem`, `SelectGroup`, `SelectLabel`, `SelectSeparator` | выбор одного значения |
| MultiSelect | `multiple-select.tsx` | `MultiSelect`, `MultiSelectOption` | несколько значений |
| DirectoryRecordSelect | `directory-record-select.tsx` | `DirectoryRecordSelect`, `DIRECTORY_RECORD_NONE` | запись справочника |
| Checkbox | `checkbox.tsx` | `Checkbox` | флаг |
| RadioGroup | `radio-group.tsx` | `RadioGroup`, `RadioGroupItem` | взаимоисключающий выбор |
| Switch | `switch.tsx` | `Switch` | вкл/выкл |
| Даты | `date-picker.tsx`, `calendar-date-picker.tsx`, `range-picker.tsx` | `DatePicker`, `CalendarDatePicker`, `RangePicker` | дата и период |
| Input / Textarea | `input.tsx`, `textarea.tsx` | `Input`, `Textarea` | текст |
| Button | `button.tsx` | `Button`, `buttonVariants` | действие |
| Dialog | `dialog.tsx` | `Dialog`, `DialogTrigger`, `DialogContent`, `DialogHeader`, `DialogFooter`, `DialogTitle`, `DialogDescription`, `DialogClose` | модальная форма |
| AlertDialog | `alert-dialog.tsx` | `AlertDialog`, `AlertDialogTrigger`, `AlertDialogContent`, `AlertDialogHeader`, `AlertDialogFooter`, `AlertDialogTitle`, `AlertDialogDescription`, `AlertDialogAction`, `AlertDialogCancel` | подтверждение |
| Sheet | `sheet.tsx` | `Sheet`, `SheetTrigger`, `SheetContent`, `SheetHeader`, `SheetFooter`, `SheetTitle`, `SheetDescription`, `SheetClose` | боковая панель |

Образцы композиции: `src/pages/app/samples/ui/SampleSelect.tsx`, `src/pages/app/samples/ui/SampleDateField.tsx`, `DraftField` в `src/pages/app/requests/ui/draft/draft-ui.tsx`.

## Правила

- Два языка RU/EN, светлая и тёмная темы, ширины 1440 и 390 px.
- Клавиатура: Tab, Escape, видимый фокус. Диалоги и Sheet — порталы; после закрытия фокус возвращается на триггер. Длинная форма прокручивается внутри своей области, не ломая оболочку.
- `DialogHeader` / `DialogFooter` и `SheetHeader` / `SheetFooter` сами линию не рисуют. Границу шапки, строк и подвала задавайте явно: `border-t border-border`, `border-b border-border`, `divide-y divide-border`. В Tailwind 4 линия без явного цвета может взять цвет текста.
- Обязательность — по текущему действию. Звёздочка `aria-hidden`, рядом скрытая локализованная подпись. `data-field` стоит до отправки. После ошибки прокрутка и фокус на первом ошибочном контроле.
- Не отключайте outline фокуса. Сохраняйте существующие логотип, плотность и токены `--background`, `--foreground`, `--border`, `--muted-foreground`.
