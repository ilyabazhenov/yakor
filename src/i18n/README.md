# Языки Yakor

Русский словарь `ru.ts` — образец. Остальные повторяют его ключи и места `{name}`: пропущенная фраза не даёт собрать приложение, остальное проверяет `tests/i18n.test.ts`.

## Как поправить перевод

Найдите фразу в `<язык>.ts` и пришлите правку. Кроме фразы менять ничего не нужно.

- **`{name}`** — место для значения. Все места русской фразы должны остаться, порядок любой.
- **Число.** Если во фразе есть `{n}` и слово зависит от него, напишите набор форм: `{ one: '…', other: '…' }`.
- **Вставки со временем.** `{when}` — это «только что», «5 минут назад», «сегодня в 10:12» или дата. Если предлог перед ними не ложится, поставьте двоеточие.
- **Пути и команды** (`~/.zshenv`, `git clone`, `cacerts`) не переводим.
- **Точка в конце** стоит только там, где она есть в русской фразе: такие фразы бывают частью другой.
- **`[!]` в `ru.ts`** отмечает тексты про доверие и согласие. Человек решает по ним, доверять ли сертификату. Для таких фраз приложите к правке обратный перевод.

## Как добавить язык

1. Скопируйте `en.ts` в `<код>.ts` и переведите.
2. Добавьте код в `src/shared/langs.ts` и в `DICTS` и `TAGS` в `index.ts`.
3. Добавьте язык в `electronLanguages` в `electron-builder.yml` и в список `RESOURCES` в `scripts/app-check.mjs`.
4. Запустите `npm run check` и `npm run e2e`: второй проверит, что ничего не обрезано.

Языкам справа налево нужно зеркальное окно, его пока нет.

## Ключи в истории

История хранит ключ и значения, а не готовые слова, поэтому меняет язык вместе с окном. Ключи `log.*`, `tool.*`, `why.*` и `bye.*` не переименовываем и не удаляем: старые записи потеряли бы текст. Их список — в `tests/support/history-keys.txt`.

## Тон

Пишем как толковый коллега: коротко, без канцелярита и восклицаний. Говорим, что случилось и что сделать. Обращение: русский — «вы», немецкий — Sie, французский — vous, португальский — você, испанский — tú, китайский — 你.

## Словарь терминов

Слова, которые есть в macOS, берём такими, какими их пишет Apple на этом языке.

| Русский                         | English             | Deutsch                   | Español                     | Français                   | Português (BR)             | 简体中文   |
| ------------------------------- | ------------------- | ------------------------- | --------------------------- | -------------------------- | -------------------------- | ---------- |
| сертификат компании             | company certificate | Firmenzertifikat          | certificado de la empresa   | certificat de l’entreprise | certificado da empresa     | 公司证书   |
| корневой сертификат             | root certificate    | Root-Zertifikat           | certificado raíz            | certificat racine          | certificado raiz           | 根证书     |
| связка ключей (название строки) | Keychain            | Schlüsselbund             | Llavero                     | Trousseau                  | Acesso às Chaves           | 钥匙串     |
| личная связка ключей            | login keychain      | Schlüsselbund „Anmeldung“ | llavero de inicio de sesión | trousseau de session       | chaves de início de sessão | 登录钥匙串 |
| закрытый ключ                   | private key         | privater Schlüssel        | clave privada               | clé privée                 | chave privada              | 私钥       |
| отпечаток                       | fingerprint         | Fingerabdruck             | huella digital              | empreinte                  | impressão digital          | 指纹       |
| доверять                        | trust               | vertrauen                 | confiar en                  | faire confiance à          | confiar em                 | 信任       |
| источник                        | source              | Quelle                    | fuente                      | source                     | fonte                      | 来源       |
| репозиторий                     | repository          | Repository                | repositorio                 | dépôt                      | repositório                | 仓库       |
| инструмент                      | tool                | Tool                      | herramienta                 | outil                      | ferramenta                 | 工具       |
| команда безопасности            | security team       | Sicherheitsteam           | equipo de seguridad         | équipe sécurité            | equipe de segurança        | 安全团队   |
| портал безопасности             | security portal     | Sicherheitsportal         | portal de seguridad         | portail de sécurité        | portal de segurança        | 安全门户   |
| администратор                   | administrator       | Administrator             | administrador               | administrateur             | administrador              | 管理员     |
| Обзор                           | Overview            | Übersicht                 | Resumen                     | Vue d’ensemble             | Visão geral                | 概览       |
| История                         | History             | Verlauf                   | Historial                   | Historique                 | Histórico                  | 历史记录   |
| Настройки                       | Settings            | Einstellungen             | Ajustes                     | Réglages                   | Ajustes                    | 设置       |
| «Программы» (папка)             | Applications        | „Programme“               | «Aplicaciones»              | « Applications »           | “Aplicativos”              | “应用程序” |
| терминал                        | Terminal            | Terminal                  | Terminal                    | Terminal                   | Terminal                   | 终端       |
| Отменить (сделанное)            | Undo                | Widerrufen                | Deshacer                    | Annuler                    | Desfazer                   | 撤销       |
| Вернуть                         | Put back            | Zurückholen               | Restaurar                   | Rétablir                   | Restaurar                  | 恢复       |
| Завершить                       | Quit                | Beenden                   | Salir                       | Quitter                    | Encerrar                   | 退出       |
| Свернуть (меню)                 | Minimize            | Im Dock ablegen           | Minimizar                   | Minimiser                  | Minimizar                  | 最小化     |
