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

## Notes

- Phone numbers are normalized to E.164 format, such as `+15551234567` or `+919876543210`.
- After consent, the app provides both a Google Maps pin link and a satellite-view link.
- Browser geolocation works on `localhost`; sharing with another phone normally requires deploying the app to an HTTPS URL.
- Requests are saved locally in `data/requests.json`.
- Google Maps links use the official Maps URLs format with `api=1`.
