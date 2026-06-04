# Consent Location Share

A small local web app for requesting a person's location with explicit consent. Enter an international phone number with its country calling code, send the generated link by SMS or WhatsApp, and the recipient can approve location sharing in their browser. When shared, the app opens the coordinates in Google Maps.

This app cannot locate someone from a phone number alone. A country code only validates and formats the number. Accurate location requires the recipient to open the link and grant browser location permission.

## Run

```bash
npm start
```

Open:

```text
http://localhost:5173
```

## Deploy on Render

Use a Render Web Service because this app has a Node.js backend.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/Deep-nayak007/consent-location-share)

1. Open Render and choose **New > Web Service**.
2. Connect this GitHub repo: `Deep-nayak007/consent-location-share`.
3. Use these settings:

```text
Language: Node
Branch: main
Build Command: npm install
Start Command: npm start
Health Check Path: /healthz
```

4. Click **Create Web Service**.
5. When deployment finishes, open the `https://...onrender.com` URL.
6. Create a location request and send the generated consent link to your friend.

## Notes

- Phone numbers are normalized to E.164 format, such as `+15551234567` or `+919876543210`.
- After consent, the app provides both a Google Maps pin link and a satellite-view link.
- Browser geolocation works on `localhost`; sharing with another phone normally requires deploying the app to an HTTPS URL.
- Requests are saved locally in `data/requests.json`.
- On free hosting, saved requests can disappear after redeploys or restarts because the local filesystem is temporary.
- Google Maps links use the official Maps URLs format with `api=1`.
