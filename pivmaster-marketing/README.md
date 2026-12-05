# ИИ-маркетолог ПивМастер v1.4

Полная реализация регламента от 09.11.2026 и дополнений (пуши точки, методики KilBil). Карта покрытия: [`docs/TZ-COVERAGE.md`](./docs/TZ-COVERAGE.md).

## Экраны

**Партнёр:** чат → библиотека механик → журнал акций → пуши точки → воронка → LTV → бонусы → ROMI → соцсети.

**УК:** товарные связки → раннее предупреждение → бонусы сети → сводка акций сети.

## Быстрый старт

```bash
npm ci
npm run demo          # сид + сервер на :8080
npm test              # 48 тестов, включая приёмку MVP §11
```

Откройте http://127.0.0.1:8080/

Демо-точки: **Уфа** (как в PDF-макетах), **Буздяк** (история пушей), **Михайловка** (красная зона предупреждения).

## Архитектура по §11

| Слой | Файлы |
|---|---|
| Инструменты агента | `agent/tools.mjs`, `GET/POST /api/tools` |
| Системный промпт | `agent/prompt.mjs` |
| Чек-листы механик | `public/checklists.js` |
| Витрина / журнал | `storage.mjs`, `public/core.js` |
| KilBil-методики | `public/analytics.js`, `kilbil.mjs` |
| Пуши | `push.mjs`, `import-push.mjs` |
| PVBD MCP | `pvbd.mjs`, `pvbd-sync.mjs` |
| DeepSeek | `deepseek.mjs` |

Агент **не** считает цифры «в уме» и **не** запускает KilBil/пуши сам — только советы, журнал и заявки.

## Установка в кабинет

См. прежние инструкции по JWT, `MARKETING_BASE_PATH`, PVBD MCP и витрине ниже по файлу / в `install.sh`.

```bash
npm run import -- examples/feed.json
npm run import:push -- examples/push-buzdyak.json
npm start
```

## Переменные

| Переменная | Назначение |
|---|---|
| `MARKETING_DEMO=1` | Демо-режим без JWT |
| `MARKETING_DB` | SQLite витрины |
| `MARKETING_PUSH_REPORT` | JSON агрегатов пушей |
| `MARKETING_JWT_SECRET` | HS256 ≥32 символов |
| `DEEPSEEK_API_KEY` | Классификация/перефраз чата |
| `PVBD_MCP_TOKEN` | Синхронизация 1С/KilBil агрегатов |
| `KILBIL_API_KEY` | Прямой Loyalty API (импортёр) |

## Приёмка MVP (§11)

- 20 тестовых вопросов — цифры точки + ссылка на документ
- Совпадение показателей с витриной
- Запрет рекламы пива в интернете/пушах
- Механика → журнал со снимком «до»
- Вне базы — «не знаю»

Запуск: `node --test test/acceptance.test.mjs`
