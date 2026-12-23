# Backend Resume & Judging-Window Keep-Alive Guide

AWS Amplify Gen 3 Basic Free Tier managed PostgreSQL 17 backends **auto-pause after 7 days of inactivity**. Use this runbook to inspect, wake, or resume the backend so judges never hit a paused database during competition screening.

---

## 1. Check Backend Status

```bash
aws amplifygen3 app get
```

Look for the backend state (`READY`, `PAUSED`, or `RESUMING`).

---

## 2. Resume a Paused Backend

If the backend is in `PAUSED` state, resume it with:

```bash
aws amplifygen3 backend resume
```

> **Note:** `aws amplifygen3 backend resume` only succeeds when the backend is `PAUSED` (running it on an already-`READY` backend returns an error rather than a no-op). Resume runs asynchronously—re-run `aws amplifygen3 app get` until the backend reports `READY`.

---

## 3. Quick HTTP Keep-Alive Ping (Zero-Login Endpoint)

Hitting the public sandbox session endpoint wakes the serverless compute and resets the 7-day inactivity timer:

```bash
curl -sf https://samepage.amplify.app/api/sandbox/session > /dev/null && echo "SamePage production awake"
```

You can also simply open [https://samepage.amplify.app](https://samepage.amplify.app) in a browser and verify the split-screen sandbox loads cleanly.

---

## 4. Judging-Window Keep-Alive Schedule (Jan 15 – Feb 22, 2027)

Set a recurring calendar reminder **every 5 days** from submission through final judging so the backend never crosses the 7-day auto-pause threshold:

| Milestone | Date (2027) | Recommended Keep-Alive Ping |
| :--- | :--- | :--- |
| Submission Deadline | Jan 15 | Verify `https://samepage.amplify.app` in fresh Incognito |
| Gate 1 Screening (Top 100) | Jan 18 | Ping Jan 17 & Jan 22 |
| Gate 2 AWS Expert Review (Top 50) | Jan 25 | Ping Jan 24 & Jan 29 |
| Pre-Gate 3 Maintenance | Feb 3 | Ping Feb 3 |
| Gate 3 Final Judging | Feb 8 | Ping Feb 7, Feb 12, Feb 17, Feb 22 |
