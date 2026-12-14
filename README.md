# WIMRAK Logistics

WIMRAK Logistics is a multi-page logistics and ride-hailing website.

## Pages

- Landing page: `index.html`
- Passenger login and registration: `login.html`, `register.html`
- Driver registration: `driver-register.html`
- Passenger, driver, and admin dashboards

## Deploying to Vercel

This repository can be deployed directly from its root directory. The static site is served from the HTML files, and `api/health.js` provides a serverless health-check endpoint at `/api/health`.

The current UI is a frontend demo: authentication, registrations, ride data, and database storage still need a complete backend and configured environment variables before they are production-ready.
