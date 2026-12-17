# Moh Educational Consult - Website + Candidate Tracking Backend

## What it does
Every time a candidate clicks "Start the free trial", the site records their name, stream
and elective. When they finish (or time runs out) it records their score.
You view everything at  https://YOUR-SITE/admin  (needs your secret ADMIN_KEY).

Dashboard shows: total logins, unique candidates (distinct devices), logins today,
completed tests, average score, logins per stream, a full candidate list, and CSV download.

## Run on your computer (to test)
1. Install Node.js (v16 or newer) from nodejs.org
2. In this folder:
   - Windows (PowerShell):  $env:ADMIN_KEY="choose-a-strong-password"; node server.js
   - Mac/Linux:             ADMIN_KEY="choose-a-strong-password" node server.js
3. Open http://localhost:3000        (the website)
   Open http://localhost:3000/admin  (the dashboard)

## Put it online (Render.com example)
1. Upload this folder to a GitHub repository.
2. On render.com: New > Web Service > pick the repo.
   Build command: (leave empty)   Start command: node server.js
3. Environment variables:
   - ADMIN_KEY = your secret password  (REQUIRED)
   - DATA_DIR  = /var/data             (only if you add a Persistent Disk, see below)
4. IMPORTANT - keep your data: free hosting wipes files on every restart/redeploy.
   Add a Persistent Disk (mount path /var/data) and set DATA_DIR=/var/data,
   or use a host/VPS with permanent storage. Otherwise your counts will reset.

## Notes
- "Login" = starting a test. Your site has no passwords/accounts, so candidates are
  counted by test starts; "unique candidates" = distinct browsers/devices.
  Same person on a different phone counts as a new candidate.
- Data is stored in data/events.jsonl (one line per event). Back it up by copying that file.
- Keep ADMIN_KEY secret. Never put it inside index.html.
