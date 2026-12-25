.PHONY: up down logs build ps test test-backend test-worker test-contracts test-frontend demo clean

up:
	docker compose up -d --build

down:
	docker compose down

logs:
	docker compose logs -f --tail=100

ps:
	docker compose ps

build:
	docker compose build

test-backend:
	docker compose run --rm --no-deps -e APP_ENV=test -e DATABASE_URL=sqlite:////tmp/test_cm.db backend python -m pytest -v

test-worker:
	docker compose run --rm --no-deps worker-1 python -m pytest -v /app/tests

test-contracts:
	cd contracts && npm test

test-frontend:
	cd frontend && npm test

test: test-contracts test-backend test-worker test-frontend

demo:
	curl -s -X POST http://localhost:8000/api/demo/run | jq .

clean:
	docker compose down -v --remove-orphans
