# Phase 1 Architecture: AI Based Personalized Learning Path System

## System Topology

```
Student Web / Admin Web (React 19 + TypeScript + Vite)
        |  REST over HTTP (JSON + HttpOnly JWT Cookie / Bearer)
        v
Python Flask REST API (/api/v1)
        |  PyMongo Driver + Connection Pool
        v
MongoDB Database (ai_based_learning_path_system)
```

## Authentication & RBAC Flow

1. Passwords are salted and hashed with `bcrypt` (cost factor 12).
2. Registration (`POST /api/v1/auth/register`) creates a `student` user document in `users`, initializes an empty `portfolios` document and welcome `notifications` record, logs an `audit_logs` entry, and issues a signed HS256 JWT.
3. Login (`POST /api/v1/auth/login` and `POST /api/v1/auth/admin/login`) enforces portal separation:
   - Student login accepts `student` accounts only.
   - Admin login accepts `admin` and `super_admin` accounts only.
4. Protected routes validate the JWT via `HttpOnly` cookie (`access_token`) or `Authorization: Bearer <token>` header, re-checking `users.is_active` in MongoDB on every request.
5. Role guards (`admin`, `super_admin`, `student`) log unauthorized access attempts to `audit_logs` and respond with `403 Forbidden`.
