#!/bin/bash
set -e

echo ""
echo "🔧 Bootstrap — outro-saas-automotivo monorepo"
echo "======================================"

# Pastas
mkdir -p apps/api/src apps/api/prisma
mkdir -p apps/web/src
mkdir -p packages/shared/src/schemas packages/shared/src/types
mkdir -p specs/foundation specs/skills
mkdir -p specs/modules/01-core-cadastros specs/modules/02-patio
mkdir -p specs/modules/03-estoque      specs/modules/04-servicos
mkdir -p specs/modules/05-os           specs/modules/06-checklist
mkdir -p specs/modules/07-dashboard    specs/modules/08-relatorios
mkdir -p specs/modules/09-pesquisa-veiculo specs/modules/10-diagnostico-ia
mkdir -p specs/modules/11-crm          specs/modules/12-fiscal
mkdir -p specs/modules/13-financeiro
echo "✅ Pastas criadas"

# Copiar package.json para os lugares certos
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
cp "$SCRIPT_DIR/package.root.json"   ./package.json
cp "$SCRIPT_DIR/package.shared.json" ./packages/shared/package.json
cp "$SCRIPT_DIR/package.api.json"    ./apps/api/package.json
cp "$SCRIPT_DIR/package.web.json"    ./apps/web/package.json
echo "✅ package.json copiados"

# tsconfigs
cp "$SCRIPT_DIR/tsconfig.base.json"   ./tsconfig.base.json
cp "$SCRIPT_DIR/tsconfig.shared.json" ./packages/shared/tsconfig.json
cp "$SCRIPT_DIR/tsconfig.api.json"    ./apps/api/tsconfig.json
cp "$SCRIPT_DIR/tsconfig.web.json"    ./apps/web/tsconfig.json
echo "✅ tsconfig.json copiados"

# Vite
cp "$SCRIPT_DIR/vite.config.ts" ./apps/web/vite.config.ts
echo "✅ vite.config.ts copiado"

# Docker e env
cp "$SCRIPT_DIR/docker-compose.yml"   ./docker-compose.yml
cp "$SCRIPT_DIR/.env.example"         ./apps/api/.env.example
cp "$SCRIPT_DIR/.env.web.example"     ./apps/web/.env.example
cp "$SCRIPT_DIR/.gitignore"           ./.gitignore
echo "✅ docker-compose, .env.example e .gitignore copiados"

echo ""
echo "======================================"
echo "✅ Bootstrap concluído!"
echo ""
echo "Próximos passos:"
echo "  1. cp apps/api/.env.example apps/api/.env"
echo "  2. cp apps/web/.env.example apps/web/.env"
echo "  3. docker compose up -d"
echo "  4. npm install"
echo "  5. npm run db:generate"
echo "  6. Copiar specs/ do arquivo gerado pelo Claude"
echo ""
