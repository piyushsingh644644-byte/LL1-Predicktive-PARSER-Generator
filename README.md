# LL(1) Parser Lab — React + Python + SQL

This version separates the original single HTML/JavaScript application into:

- `frontend/` — React + JavaScript UI
- `backend/` — Python FastAPI API and LL(1) algorithms
- `database/` — SQL schema used by the backend

The original application contained grammar parsing, left-recursion removal, left factoring, FIRST/FOLLOW calculation, LL(1) table construction, simulation, parse-tree rendering and JSON export. This structure keeps those responsibilities separated while moving the grammar-processing logic to Python.

## Run

### 1. Backend

```bash
cd backend
python -m venv venv

# Windows
venv\Scripts\activate

# macOS/Linux
source venv/bin/activate

pip install -r requirements.txt
uvicorn main:app --reload
```

Backend: `http://localhost:8000`

### 2. Frontend

Open a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Frontend: `http://localhost:5173`

The React frontend calls `POST /api/analyze`.

## Database

The backend uses SQLite with the SQL schema in `database/schema.sql`.

The database file is created automatically as:

`backend/parser_lab.db`

Each analysis is saved in the `analyses` table.

## Project structure

```text
ll1-parser-fullstack/
├── frontend/
│   ├── package.json
│   ├── index.html
│   └── src/
│       ├── main.jsx
│       └── styles.css
├── backend/
│   ├── main.py
│   ├── requirements.txt
│   └── parser_lab.db          # created after first backend start
├── database/
│   └── schema.sql
└── README.md
```

## Important architecture change

The browser is now responsible for presentation and interaction only. The Python API is responsible for:

1. Parsing the CFG
2. Removing direct left recursion
3. Applying left factoring
4. Computing FIRST
5. Computing FOLLOW
6. Building the LL(1) parsing table
7. Detecting conflicts
8. Generating the parsing simulation
9. Saving analysis history to SQL

The React app displays the returned analysis and renders the parse tree.

## Notes

- The backend intentionally preserves the behavior of the supplied application, including choosing the first rule when a parsing-table conflict exists during simulation.
- The original source used Tailwind CDN and Font Awesome CDN. This version uses a standalone CSS file for the UI and Font Awesome CDN for icons.
- For production deployment, change the CORS settings, API URL, database configuration, and use a production database such as PostgreSQL if required.
