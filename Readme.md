# Smart Photo Filter

Веб-приложение компьютерного зрения: клиентские фильтры (OpenCV.js) + серверные операции (Flask + OpenCV).

## Структура проекта

```
smart-photo-filter/
├── app.py                  # Flask-приложение (точка входа)
├── requirements.txt        # Зависимости Python
├── templates/
│   └── index.html          # шаблон (HTML)
└── static/
    ├── css/
    │   └── main.css        # Все стили
    └── js/
        └── app.js          # Вся клиентская логика
```

## Запуск

```bash
python3 -m venv venv                                                                                    127 ✘
source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements.txt
python app.py
```

Откройте **http://localhost:3000**

## API

`POST /api/process` — multipart/form-data

| Поле        | Значение                                          |
|-------------|---------------------------------------------------|
| `image`     | файл изображения                                  |
| `operation` | `detect_faces` / `remove_bg` / `find_edges`       |

`GET /api/health` — проверка работоспособности сервера