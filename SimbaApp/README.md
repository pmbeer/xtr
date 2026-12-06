# SimbaApp — IPA для iPhone

Нативное iOS-приложение **Симба** (`.ipa`) для установки через **iMazing** / Sideloadly.

Внутри: охота за Симбой через камеру (живой кот, радар, альбом).

## Скачать IPA

После зелёного CI: GitHub Actions → workflow **Build Simba iPhone IPA** → artifact **Simba-iPhone-IPA** → `Simba.ipa`.

## Установка

См. [INSTALL-IMAZING.md](./INSTALL-IMAZING.md).

## Локальная сборка (Mac)

```bash
cd SimbaApp
./Scripts/build-ipa.sh
# → dist/Simba.ipa
```
