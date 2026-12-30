FROM node:20-alpine

WORKDIR /app

# Copy package manifests from app/
COPY app/package.json app/pnpm-lock.yaml* ./

RUN corepack enable && pnpm install --frozen-lockfile

COPY app/ .

EXPOSE 3000

CMD ["pnpm", "run", "dev"]
