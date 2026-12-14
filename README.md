# Fuel Prices PT

Home Assistant dashboard cards with Portuguese fuel prices from DGEG, served by [API Aberta](https://apiaberta.pt).

- **National card** (`custom:fuel-pt-national-card`): national average per fuel, with min/max, station count and the change against N days ago (default 7).
- **Stations card** (`custom:fuel-pt-stations-card`): every station in a municipality you choose, grouped by fuel, cheapest in green. Prices older than 48 hours are marked as outdated.

Everything is set in the card's visual editor. No YAML needed.

## Install

1. In HACS (or the Marketplace on newer Home Assistant versions), add this repository as a custom repository, category **Dashboard**.
2. Install **Fuel Prices PT** and reload the browser (in the app: reset the frontend cache).
3. Edit a dashboard, add a card, and pick **Fuel Prices PT - National** or **Fuel Prices PT - Stations**.

HACS has no prompt at install time, so the municipality and API key are entered in the card editor when you add the card.

## Options

| Option | Cards | Default | Description |
|---|---|---|---|
| `title` | both | | Card title |
| `fuels` | both | 95, 95 especial, 98, gasóleo, gasóleo especial, GPL | List of fuel slugs, e.g. `gasoline_98`, `diesel`, `gpl_auto` |
| `municipality` | stations | | Municipality name as used by DGEG, e.g. `Mora` |
| `compare_days` | national | `7` | Compare with N days ago. `0` turns it off |
| `show_range` | national | `true` | Show min, max and number of stations |
| `stale_hours` | stations | `48` | Mark a station price as outdated after this many hours |
| `refresh_hours` | both | `6` | How often the card reloads (data is updated daily) |
| `api_key` | both | empty | Optional API Aberta key |

Example:

```yaml
type: custom:fuel-pt-stations-card
title: Postos em Mora
municipality: Mora
fuels:
  - gasoline_95
  - diesel
```

## About the API key

The endpoints used here (`/v1/fuel/prices` and `/v1/fuel/stations`) are public, so the key is optional. If you set one, the card sends it as an `X-API-Key` header.

- The request is made by your **browser**, not by Home Assistant, so the key is stored in the dashboard configuration and is visible to anyone who can open or edit that dashboard. Treat it as a low-value key.
- A custom header makes the browser send a CORS preflight request. If API Aberta does not allow that header from your Home Assistant origin, the card will show an error. In that case leave the key empty.

## Limits

- The municipality filter on `/v1/fuel/stations` works but is not in API Aberta's published parameter list, so it could change.
- The stations endpoint has no historical data, so the stations card has no week-ago comparison.
- Stations with no price for a fuel simply do not appear under it.

## Data

Prices come from DGEG (Direção-Geral de Energia e Geologia) through API Aberta. This project is independent and not affiliated with either.

## License

MIT
