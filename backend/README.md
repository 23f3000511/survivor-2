# Safety Check-In Backend (Railway Ready)

Node.js + Express backend for sending emergency alerts.

## Endpoints

- `GET /health` - health check
- `POST /send-alert` - send emergency alert to contacts
- `POST /test-email` - send a test email to one recipient

## Request Example: /send-alert

```json
{
  "method": "gmail",
  "userName": "Alex",
  "contacts": [
    { "name": "John", "email": "john@example.com" },
    { "name": "Mary", "email": "mary@example.com" }
  ],
  "userEmail": "yourgmail@gmail.com",
  "userEmailPassword": "your16charapppassword"
}
```

## Environment Variables

Copy `.env.example` to `.env`:

```bash
PORT=3000
ALLOWED_ORIGINS=*
DEFAULT_FROM_EMAIL=
```

## Run Locally

```bash
npm install
npm start
```

Then open:

- `http://localhost:3000` for the frontend dashboard
- `http://localhost:3000/health` for API health

## 24-Hour Check-In Clock

- The clock starts automatically and persists in browser local storage.
- Click `I'm Safe - Reset 24h` any time before expiry to reset the deadline.
- If it reaches `00:00:00`, it auto-calls `POST /send-alert` using values from the `Emergency Alert` form.
- Use `Start 2-Min Demo` for quick local expiry testing.
- Fill in Emergency Alert form details first so auto-send has credentials and contacts.

Health check:

```bash
curl http://localhost:3000/health
```

## Deploy to Railway

1. Push this project to GitHub.
2. In Railway, create a new project from GitHub repo.
3. Set root directory to `backend`.
4. Railway will run `npm install` and `npm start`.
5. Add environment variables in Railway dashboard.
6. Confirm deployed URL by opening `/health`.

## Notes

- Uses `PORT` from environment for Railway compatibility.
- Supports `gmail` and `resend` methods.
- Includes rate limiting on email endpoints.
