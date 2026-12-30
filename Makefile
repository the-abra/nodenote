.DEFAULT_GOAL := help
.PHONY: help dev build publish htdocs publish-redirect publish-redirect-push start test clean check-lines docker-build docker-dev docker-test

CYAN := \033[36m
GREEN := \033[32m
YELLOW := \033[33m
BOLD := \033[1m
RESET := \033[0m

##@ Helpers

help:  ## Display available commands
	@awk 'BEGIN {FS = ":.*##"; printf "\n$(BOLD)Usage:$(RESET)\n  make $(CYAN)<target>$(RESET)\n"} /^[a-zA-Z_0-9-]+:.*?##/ { printf "  $(CYAN)%-22s$(RESET) %s\n", $$1, $$2 } /^##@/ { printf "\n$(BOLD)%s$(RESET)\n", substr($$0, 5) } ' $(MAKEFILE_LIST)
	@echo ""

##@ Development

dev: ## Run Vite development server (port 3000)
	@echo "$(CYAN)Starting Vite development server...$(RESET)"
	@cd app && pnpm run dev

start: ## Preview compiled production build locally
	@echo "$(YELLOW)Starting production preview server...$(RESET)"
	@cd app && pnpm run preview

test: ## Build production bundle and run Playwright E2E suite
	@echo "$(CYAN)Running build + Playwright tests...$(RESET)"
	@cd app && pnpm run test

check-lines: ## Verify soft (250) and hard (400) line-count limits
	@echo "$(CYAN)Checking source file line counts...$(RESET)"
	@find app/src backend -type f \( -name '*.js' -o -name '*.css' -o -name '*.php' -o -name '*.sql' \) | sort | xargs wc -l | awk '$$2 != "total" && $$1 > 400 { print "HARD FAIL (" $$1 "): " $$2; fail=1 } $$2 != "total" && $$1 > 250 && $$1 <= 400 { print "SOFT WARN (" $$1 "): " $$2 } END { if (fail) exit 1; else print "All source files within hard limit (400)." }'

##@ Production & InfinityFree Deploy

build: ## Build frontend bundle into app/dist/
	@echo "$(CYAN)Building production assets via Vite...$(RESET)"
	@cd app && pnpm run build
	@echo "$(GREEN)Build complete! Output ready in app/dist/.$(RESET)"

publish: ## Build app/dist/ + backend/ into gitignored htdocs/ for InfinityFree
	@bash deploy/publish.sh

htdocs: publish ## Alias for make publish

publish-redirect: ## Build orphan 'publish' redirect branch (uses REDIRECT_URL or deploy/redirect.url)
	@bash deploy/publish-redirect.sh

publish-redirect-push: publish-redirect ## Build and force-with-lease push redirect 'publish' branch
	@echo "$(YELLOW)Pushing redirect 'publish' branch to origin...$(RESET)"
	@git push --force-with-lease origin publish
	@echo "$(GREEN)Redirect published!$(RESET)"

clean: ## Clean build artifacts (app/dist and htdocs)
	@echo "$(YELLOW)Cleaning build artifacts...$(RESET)"
	@rm -rf app/dist/* htdocs
	@echo "$(GREEN)Clean complete.$(RESET)"

##@ Docker

docker-build: ## Build Docker image from deploy/Dockerfile
	@docker build -f deploy/Dockerfile -t nodenote:latest .

docker-dev: ## Run live dev container on http://localhost:3000
	@docker run --rm -it -p 3000:3000 -v $(CURDIR)/app:/app --name nodenote-dev nodenote:latest

docker-test: ## Test production build inside Docker container
	@docker run --rm -v $(CURDIR)/app:/app nodenote:latest npm run build
