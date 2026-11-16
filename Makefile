.PHONY: dev dev-backend dev-frontend build test lint install

install:
	cd backend && /opt/homebrew/bin/python3.11 -m venv .venv && .venv/bin/pip install --upgrade pip && .venv/bin/pip install -r requirements.txt
	npm install
	npm --prefix frontend install

dev:
	npm run dev

dev-backend:
	cd backend && .venv/bin/uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

dev-frontend:
	npm --prefix frontend run dev

build:
	npm --prefix frontend run build

test:
	cd backend && .venv/bin/pytest
	npm --prefix frontend run test

lint:
	cd backend && .venv/bin/ruff check .
	npm --prefix frontend run lint
