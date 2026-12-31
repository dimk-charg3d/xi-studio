# XI Studio

Локальный редактор презентаций с библиотекой ассетов, диаграммами и экспортом PDF.

## Запуск

Установите Python 3 с поддержкой venv и Node.js LTS. При первом запуске нужны интернет и доступ к установке Python-пакетов, npm-пакетов и Chromium.

- Windows — дважды нажмите start.cmd.
- Linux — запустите ./start.sh в терминале или откройте файл как исполняемый.

Скрипт подготовит окружение, соберёт приложение и откроет его по адресу http://127.0.0.1:8000. Оставьте окно запуска открытым. Чтобы завершить работу, нажмите Ctrl+C.

Для PDF на Linux могут потребоваться системные библиотеки Chromium. Команда npx playwright install-deps chromium в папке frontend устанавливает необходимые зависимости при наличии прав администратора.

## Разработка

Backend: cd backend и ../.venv/bin/python -m uvicorn app.main:app --reload --port 8000

Frontend: cd frontend и npm run dev

Проверка сборки: npm --prefix frontend run build. Тесты: .venv/bin/python -m pytest backend/tests.
