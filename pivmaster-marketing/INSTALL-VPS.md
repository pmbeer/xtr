# Установка ИИ-маркетолога ПивМастер на VPS (с MacBook)

Архив `pivmaster-marketing-vps.zip` содержит самодостаточный установщик `install.sh` (внутри уже весь проект) и эту инструкцию.

Требования к VPS: Ubuntu/Debian, root или sudo, nginx, домен с DNS на сервер (для HTTPS — certbot отдельно).

## 1. Скачать архив на MacBook

Положите `pivmaster-marketing-vps.zip` в `~/Downloads` (или любую папку).

```bash
cd ~/Downloads
unzip -o pivmaster-marketing-vps.zip -d pivmaster-install
cd pivmaster-install
chmod +x install.sh
```

## 2. Загрузить установщик на VPS

Подставьте свой SSH-логин и хост (IP или домен):

```bash
# пример: root@marketing.example.com
export VPS='root@ВАШ_ХОСТ'

scp -o StrictHostKeyChecking=accept-new install.sh "$VPS:/root/install-pivmaster.sh"
```

Если вход по ключу из другого файла:

```bash
scp -i ~/.ssh/ваш_ключ install.sh "$VPS:/root/install-pivmaster.sh"
```

## 3. Запустить установку по SSH

```bash
ssh "$VPS" 'bash /root/install-pivmaster.sh ВАШ_ДОМЕН --disable-broken-maket'
```

Пример:

```bash
ssh root@203.0.113.10 'bash /root/install-pivmaster.sh marketing.pivmaster.ru --disable-broken-maket'
```

Установщик:

- поставит Node.js 24 в `/opt/pivmaster-node24` (если ещё нет);
- развернёт приложение в `/opt/pivmaster-marketing`;
- создаст `/etc/pivmaster-marketing/marketing.env` и SQLite в `/var/lib/pivmaster-marketing`;
- спросит **Bearer-токен PVBD MCP** и **API-ключ DeepSeek** (ввод скрыт);
- подключит systemd-сервис `pivmarketing` и location `/marketing/` в nginx;
- перезагрузит nginx и проверит health.

Опции:

| Опция | Назначение |
|--------|------------|
| `--nginx-config /etc/nginx/sites-available/сайт` | явный файл nginx (иначе ищется автоматически) |
| `--disable-broken-maket` | отключить старый сломанный `/maket/` (рекомендуется) |

## 4. После установки

Откройте в браузере:

```text
https://ВАШ_ДОМЕН/marketing/
```

Пароль оператора (если сгенерирован впервые) лежит на сервере:

```bash
ssh "$VPS" 'sudo cat /etc/pivmaster-marketing/operator.credential'
```

Логи и перезапуск:

```bash
ssh "$VPS" 'sudo systemctl status pivmarketing --no-pager'
ssh "$VPS" 'sudo journalctl -u pivmarketing -n 80 --no-pager'
ssh "$VPS" 'sudo systemctl restart pivmarketing'
```

Ключи можно дописать позже:

```bash
ssh "$VPS" 'sudo nano /etc/pivmaster-marketing/marketing.env'
ssh "$VPS" 'sudo systemctl restart pivmarketing'
```

## 5. Одной командой (после распаковки на Mac)

```bash
export VPS='root@ВАШ_ХОСТ'
export DOMAIN='ВАШ_ДОМЕН'
scp install.sh "$VPS:/root/install-pivmaster.sh" \
  && ssh -t "$VPS" "bash /root/install-pivmaster.sh $DOMAIN --disable-broken-maket"
```

Флаг `-t` нужен, чтобы терминал принимал ввод секретов.

## 6. Обновление уже установленного проекта

Специальный архив: `pivmaster-update.zip` (см. [`UPDATE.md`](./UPDATE.md)).

На VPS после загрузки в `/root`:

```bash
cd /root && unzip -o pivmaster-update.zip && bash update.sh
```

Ключи, SQLite и nginx сохраняются; при сбое health — откат на предыдущий релиз.

Тот же эффект: `bash install.sh --update` (домен подхватится из nginx).

## Что куда ставится

| Путь | Содержимое |
|------|------------|
| `/opt/pivmaster-marketing` | релиз приложения |
| `/opt/pivmaster-node24` | Node.js 24 |
| `/etc/pivmaster-marketing/marketing.env` | настройки и ключи |
| `/var/lib/pivmaster-marketing` | SQLite и push-отчёт |
| systemd `pivmarketing` | сервис на `127.0.0.1:8080` |
| nginx `/marketing/` | reverse proxy |
