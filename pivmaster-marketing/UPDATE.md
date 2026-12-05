# Обновление ИИ-маркетолога на уже установленном VPS

Архив кладёте в `/root`, выполняете одну команду — код обновляется.
База SQLite, ключи DeepSeek/PVBD и nginx **не затираются**.

## На сервере (под root)

```bash
cd /root
unzip -o pivmaster-update.zip
bash update.sh
```

Если домен не определился сам:

```bash
bash update.sh ваш.домен.ru
```

## С MacBook одной строкой

```bash
scp pivmaster-update.zip root@ВАШ_ХОСТ:/root/
ssh -t root@ВАШ_ХОСТ 'cd /root && unzip -o pivmaster-update.zip && bash update.sh'
```

## Что произойдёт

1. Распакуется новая версия в `/opt/pivmaster-marketing/releases/...`
2. Поставится `npm ci`, переключится symlink `current`
3. Перезапустится systemd `pivmaster-marketing`
4. Проверится health; при ошибке откатится на предыдущий релиз

## Проверка

```bash
systemctl status pivmaster-marketing --no-pager
curl -fsS https://ВАШ_ДОМЕН/marketing/health
```

Открыть: `https://ВАШ_ДОМЕН/marketing/`
