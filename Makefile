.DEFAULT_GOAL := help
.PHONY: help dev build start clean

# ANSI Colors
CYAN := \033[36m
GREEN := \033[32m
YELLOW := \033[33m
BOLD := \033[1m
RESET := \033[0m

##@ Helpers

help:  ## Display this colorful help menu
	@awk 'BEGIN {FS = ":.*##"; printf "\n$(BOLD)Usage:$(RESET)\n  make $(CYAN)<target>$(RESET)\n"} /^[a-zA-Z_0-9-]+:.*?##/ { printf "  $(CYAN)%-15s$(RESET) %s\n", $$1, $$2 } /^##@/ { printf "\n$(BOLD)%s$(RESET)\n", substr($$0, 5) } ' $(MAKEFILE_LIST)
	@echo ""

##@ Development

dev: ## Run the development server with live reloading
	@echo "$(CYAN)Starting Vite development server...$(RESET)"
	@cd UI && pnpm run dev

start: ## Serve the compiled production build to test locally
	@echo "$(YELLOW)Starting production preview server...$(RESET)"
	@cd UI && pnpm run preview

##@ Production Build

build: ## Build for production and sync to docs/ for GitHub Pages
	@echo "$(CYAN)Building production assets via Vite...$(RESET)"
	@cd UI && pnpm run build
	@echo "$(YELLOW)Syncing build to docs folder for GitHub Pages...$(RESET)"
	@rm -rf docs/*
	@cp -r dist/* docs/
	@echo "$(GREEN)Build complete! Project is fully ready for GitHub upload.$(RESET)"

clean: ## Clean the build artifacts (dist and docs)
	@echo "$(YELLOW)Cleaning build artifacts...$(RESET)"
	@rm -rf dist/*
	@rm -rf docs/*
	@echo "$(GREEN)Clean complete.$(RESET)"
