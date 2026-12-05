# Подключение KilBil API

В `/etc/pivmaster-marketing/marketing.env` добавьте (под root):

```bash
sudo nano /etc/pivmaster-marketing/marketing.env
```

Строки:

```env
KILBIL_API_KEY=ваш_ключ
KILBIL_API_BASE=https://bonus.kilbil.ru/load
```

Затем:

```bash
sudo systemctl restart pivmaster-marketing
```

Ключ не коммитьте в git и не светите в чатах. Если ключ уже засветился — перевыпустите в кабинете KilBil.
