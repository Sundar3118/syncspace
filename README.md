# SyncSpace

SyncSpace is a full-stack real-time team communication application built with React, Vite, TypeScript, Tailwind CSS, Express, Socket.io, and MongoDB (Mongoose).

## Features

- **Authentication & Profiles** — User registration, login, logout, bcrypt password hashing, JWT authentication, and editable user profiles (display name, role title, bio, avatar color).
- **Direct & Group Messaging** — One-to-one conversations (deduplicated automatically), group channels, real-time delivery via Socket.io, persistent MongoDB message history, pagination, timestamps, message editing, and soft deletion.
- **Real-Time Collaboration** — Live online/offline user presence across multiple browser tabs, typing indicators, delivery & read receipts, unread message counters, and persisted real-time notifications.
- **Group Management** — Create groups, edit group name and description (admins), add/remove members (admins), promote/demote admins, and leave groups.
- **Workspace Experience** — Search users and conversations, filter tabs (`All`, `Direct`, `Groups`, `Unread`), in-conversation message search, light and dark themes, and responsive desktop/mobile layout.
- **Security Safeguards** — Passwords never leave the database, JWT verification on all protected REST routes and Socket.io handshakes, Zod input validation, NoSQL operator protection, rate-limited auth endpoints, strict conversation membership authorization, and in-memory session tokens.

## Technology Stack

- **Frontend:** React 19, Vite, TypeScript, Tailwind CSS v4, Socket.io-client, Lucide Icons
- **Backend:** Node.js 22, Express 4, TypeScript, Socket.io, Zod, Helmet, CORS, express-rate-limit
- **Database:** MongoDB Atlas & Mongoose
- **Security:** bcryptjs, jsonwebtoken

## Quick Start (Local Development)

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
3. Configure your environment variables in `.env`:
   - `MONGODB_URI` — Your MongoDB Atlas connection string (optional in local dev: if omitted, SyncSpace automatically boots a local embedded MongoDB instance via `mongodb-memory-server` for quick testing).
   - `JWT_SECRET` — A strong random secret string (32+ characters).
4. Start the full-stack server (API + WebSocket + Vite):
   ```bash
   npm run dev
   ```
5. Open `http://localhost:3000`. Open a second browser window or incognito tab to register a second account and test real-time messaging, presence, typing indicators, and read receipts.

## Connecting MongoDB Atlas (Production Persistence)

1. Create a free M0 cluster at [mongodb.com/atlas](https://www.mongodb.com/atlas).
2. Under **Database Access**, create a database user with read/write access.
3. Under **Network Access**, allow access from your hosting provider (or `0.0.0.0/0` for dynamic cloud hosts).
4. Copy your **Drivers (Node.js)** connection string and set it as `MONGODB_URI`.

## Deploying for Free (Render Blueprint)

This repository includes a `render.yaml` blueprint for single-service hosting (serving the React frontend, Express API, and Socket.io WebSocket server from the same origin):

1. Push this repository to GitHub (never commit `.env`).
2. Sign in to [render.com](https://render.com) → **New** → **Blueprint** → select your `syncspace` repository.
3. Set `MONGODB_URI` (from MongoDB Atlas) and `APP_URL` (your assigned Render URL) in the Render dashboard.
4. `JWT_SECRET` is automatically generated securely by Render.
5. Deploy and verify `GET /api/health` returns `"status": "ok"` and `"database": "atlas"`.

## API Overview

| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/health` | Service and database health check |
| `POST` | `/api/auth/register` | Register a new user account |
| `POST` | `/api/auth/login` | Sign in and receive a JWT |
| `POST` | `/api/auth/logout` | Sign out and update last seen |
| `GET` | `/api/auth/me` | Get authenticated user profile |
| `PATCH` | `/api/auth/me` | Update authenticated user profile |
| `GET` | `/api/users?q=` | Search workspace members |
| `GET` | `/api/conversations` | List user's authorized conversations |
| `POST` | `/api/conversations/direct` | Start or retrieve a 1-to-1 chat |
| `POST` | `/api/conversations/group` | Create a new group channel |
| `PATCH` | `/api/conversations/:id` | Update group name/description (admin) |
| `POST` | `/api/conversations/:id/members` | Add group members (admin) |
| `DELETE` | `/api/conversations/:id/members/:memberId` | Remove member (admin) or leave group |
| `POST` | `/api/conversations/:id/members/:memberId/role` | Promote/demote admin (admin) |
| `GET` | `/api/conversations/:id/messages` | Load paginated chat history |
| `POST` | `/api/conversations/:id/messages` | Send a message |
| `PATCH` | `/api/conversations/:id/messages/:messageId` | Edit own message |
| `DELETE` | `/api/conversations/:id/messages/:messageId` | Soft-delete own message |
| `POST` | `/api/conversations/:id/read` | Mark conversation read |
| `GET` | `/api/notifications` | List notifications & unread count |
| `POST` | `/api/notifications/:id/read` | Mark one notification read |
| `POST` | `/api/notifications/read-all` | Mark all notifications read |
| `DELETE` | `/api/notifications` | Clear all notifications |

## Running Automated Integration Tests

```bash
npx tsx tests/integration.test.ts
```

The test suite spins up the real Express + Socket.io server backed by MongoDB and verifies registration, login, password safety, JWT WebSocket auth, direct & group messaging, persistence, typing indicators, delivery & read receipts, message editing/deletion, online/offline presence, notifications, and access control isolation.
