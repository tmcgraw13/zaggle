.DEFAULT_GOAL := help
.PHONY: help start stop restart logs ps clean

COMPOSE := docker compose

help: ## Show available commands
	@echo "Zaggle (Docker Compose) - available make targets:"
	@echo ""
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-12s\033[0m %s\n", $$1, $$2}'

start: ## Build and start containers (frontend http://localhost:3000, backend :8081)
	$(COMPOSE) up --build

stop: ## Stop and remove containers
	$(COMPOSE) down

restart: stop start ## Stop, then start containers again

logs: ## Follow logs from running containers
	$(COMPOSE) logs -f

ps: ## List running containers
	$(COMPOSE) ps

clean: ## Stop containers and remove their images and volumes
	$(COMPOSE) down --rmi local --volumes
