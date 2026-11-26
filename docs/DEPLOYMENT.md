# ZestMart Production Deployment Guide

## 1. Infrastructure Components

- **Frontend (`apps/web`)**: Deploy to **Vercel** (set Root Directory to `apps/web`, Build Command `cd ../.. && npm run build --workspace=packages/shared && npm run build --workspace=apps/web`).
- **Backend API (`apps/api`)**: Deploy to **AWS ECS / EC2 / Railway** with Node.js 22+ and sticky sessions or Redis adapter for Socket.IO.
- **Database**: **AWS RDS PostgreSQL 15+** or **Neon**. Run `npx prisma migrate deploy` during CI/CD before starting the API.
- **Redis**: **Upstash Redis** or **AWS ElastiCache** for OTP rate limiting, caching, and BullMQ queues.

## 2. Required Environment Variables

| Variable | Purpose |
| --- | --- |
| `NODE_ENV=production` | Disables dev OTP hints and seed script |
| `DATABASE_URL` | PostgreSQL connection string |
| `REDIS_URL` | Redis connection string |
| `JWT_SECRET` / `SESSION_SECRET` | Strong 32+ char random secrets |
| `RAZORPAY_KEY_ID` / `RAZORPAY_KEY_SECRET` | Razorpay order creation & signature verification |
| `RAZORPAY_WEBHOOK_SECRET` | Verifies `x-razorpay-signature` on `/api/payments/webhook` |
| `GOOGLE_MAPS_API_KEY` | Address autocomplete & geocoding |
| `CLOUDINARY_*` | Product image uploads |
| `SMS_API_KEY` / `EMAIL_API_KEY` | MSG91 OTP SMS & Resend transactional emails |
| `SENTRY_DSN` | Production error monitoring |

## 3. Security Checklist

- Serve both `web` and `api` behind HTTPS (Cloudflare / ALB).
- Ensure `NODE_ENV=production` so `DEV_OTP_FIXED_CODE` is ignored.
- Configure Razorpay Webhook URL to `https://api.yourdomain.com/api/payments/webhook`.
- Enable automated daily PostgreSQL backups on RDS / Neon.
