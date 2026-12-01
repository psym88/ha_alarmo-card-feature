# Home Assistant test instance for the card

Throw-away instance to click through the Alarmo tile feature. Nothing here is
published: `test-ha/` stays out of the copy on GitHub, because it is not in the
include list of `.forgejo/workflows/sync-github.yml`.

## Start it

```bash
./test-ha/start.sh
```

The script copies `dist/ha_alarmo-card-feature.js` into the config, fetches the
Alarmo release zip into `config/custom_components` when it is missing, starts the
container on `ghcr.io/home-assistant/home-assistant:stable`, waits for the
instance and then runs `setup.mjs`, which logs in, closes the onboarding dialogs,
registers the card as a Lovelace resource and writes the storage dashboard
`alarmo-test` from `dashboard.json`. Re-running it is harmless: it only does what
is missing, and `--port`, `--name`, `--image` and `--no-setup` are accepted.

Everything it needs is in `config/.storage/alarmo.storage`: the alarm panel with
exit and entry delays, the six test sensors, and the user `Test` whose code is
`1234`. Alarmo keeps that code as a bcrypt hash in base64, so writing a plain
code there makes disarming fail.

Login: `test` / `alarmotest123`.

## Use it

Open `http://<host>:8123/alarmo-test` (login `test` / `alarmotest123`).

| Helper | What it does |
| --- | --- |
| `input_boolean.test_front_door` | Front door contact, stays open until reset |
| `input_boolean.test_living_window` | Window contact, auto-bypass in `armed_home` and `armed_night` |
| `input_boolean.test_hall_motion` | Motion, clears itself after 8 s |
| `input_boolean.test_bedroom_motion` | Motion, armed in `armed_away` and `armed_vacation` only |
| `input_boolean.test_garage_smoke` | Smoke, always armed, clears after 20 s |
| `input_boolean.test_office_tamper` | Tamper, allowed to be open while arming |
| `input_button.test_trigger_all` | Fires all six at once |
| `input_button.test_reset_all` | Turns all of them off again |

The `binary_sensor.front_door`, `binary_sensor.living_room_window`,
`binary_sensor.hall_motion`, `binary_sensor.bedroom_motion`,
`binary_sensor.garage_smoke` and `binary_sensor.office_tamper` templates behind
those helpers are the entities Alarmo is configured with, so the card lists them
under **Triggered by** and **Bypassed sensors**.

Disarming asks for a code: **1234** (Alarmo user `Test`). Exit delay is 30 s and
entry delay 20 s, so the Activate, Trigger and Disarm countdown states are all
reachable by hand.

## The dashboard

`dashboard.json` is a sections view: a markdown card over the full width says
what the instance is for, and below it two columns, **Sensors and helpers** on
the left, **Card demos** on the right with the four ways to use the card — all
five modes at the bottom of a Tile Card, three modes with area names, the inline
layout, and the standalone card.

Two things about a sections view cost time when they are guessed:

- A card's width comes from `layout_options.grid_columns` (12 columns per
  section), not from `grid_options.columns`, which a sections view ignores.
- `show_header_toggle: false` on an entities card, or the card gets a header
  switch that toggles every entity in it, next to its title.

The picture at the top of `README.md` is this dashboard, shot from the content
area only, so no sidebar and no header bar.

## After changing the card

```bash
./test-ha/update-card.sh
```

Then reload the dashboard in the browser. The script also moves the `?v=` of the
Lovelace resource, which carries a hash of the bundle, so the reload cannot serve
a cached copy of the previous one.
