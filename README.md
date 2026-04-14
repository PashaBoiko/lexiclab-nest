# 📚 LexicLab Nest API

A NestJS backend API service with MongoDB.

## 📋 Prerequisites

- Docker & Docker Compose (recommended)
- Node.js (v22.10+) - for manual setup
- pnpm - for manual setup

## ⚙️ Environment Setup

Copy the example environment files:

```bash
cp env/.env.mongo.dist env/.env.mongo
cp env/.env.server.dist env/.env.server
```

Update the `.env.server` file with your configuration (MongoDB URL, JWT secret, AWS credentials, etc.)

## 🚀 Running the App

### 🐳 Option 1: Docker Compose (Recommended)

The easiest way to run the application with all dependencies:

```bash
# Start all services (MongoDB + Server)
docker-compose up

# Start in detached mode
docker-compose up -d

# Stop services
docker-compose down
```

The server will be available at `http://localhost:3010`.

### 🔧 Option 2: Manual Setup

If you prefer to run the application manually:

1. **Install dependencies:**
```bash
pnpm install
```

2. **Start MongoDB** (via Docker or local installation):
```bash
docker-compose up mongodb
```

3. **Run the server:**
```bash
# development
pnpm run start

# watch mode (recommended for development)
pnpm run start:dev

# production mode
pnpm run start:prod
```

The server will be available at `http://localhost:3001`.

## 🏥 Health Check

```
GET /api/health
```

Returns `{ status: 'ok' }` when the service is running. Use this endpoint for ALB health checks.

## 🧪 Testing

```bash
# unit tests
pnpm run test

# e2e tests
pnpm run test:e2e

# test coverage
pnpm run test:cov
```
