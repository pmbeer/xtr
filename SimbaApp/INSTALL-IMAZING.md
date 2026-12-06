# Установка Симбы через iMazing

Файл: **`Simba.ipa`** (скачать из GitHub Actions → artifact **Simba-iPhone-IPA**).

## Важно

iOS требует подпись приложения. Собранный IPA без вашего Apple ID на обычный iPhone напрямую часто не встаёт. Поэтому:

### Вариант A — Sideloadly (рекомендуется) + iMazing

1. Скачай [Sideloadly](https://sideloadly.io/) на Mac или Windows.
2. Подключи iPhone, введи свой **Apple ID**.
3. Перетащи `Simba.ipa` → Start (Sideloadly подпишет IPA твоим Apple ID).
4. Либо ставь сразу Sideloadly, либо сохрани переподписанный IPA и поставь его через **iMazing → Apps → Install .ipa**.

### Вариант B — только iMazing

1. Открой iMazing → выбери iPhone → **Apps**.
2. **Manage Apps** → **Install an app (.ipa)** → выбери `Simba.ipa`.
3. Если iMazing пишет про provisioning / signature — сначала переподпиши через Sideloadly (вариант A).

### Вариант C — Xcode (если есть Mac)

Открой `SimbaApp.xcodeproj`, укажи Team (Apple ID), Run на iPhone.

## После установки

На домашнем экране появится **Симба**.  
Настройки → Основные → VPN и управление устройством → доверься сертификату разработчика (для free Apple ID).

Free Apple ID: подпись живёт ~7 дней, потом переустанови/обнови через Sideloadly.
