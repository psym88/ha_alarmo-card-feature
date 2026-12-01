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

Everything the alarm needs is in `config/.storage/alarmo.storage`: the alarm panel
with its modes, the six test sensors, and the user `Test` whose code is `1234`.
Alarmo keeps that code as a bcrypt hash in base64, so writing a plain code there
makes disarming fail. The Home Assistant side is rebuilt by `setup.mjs`: the owner
account, the Lovelace resource, the `alarmo-test` dashboard, the Alarmo config
entry, the five areas and the mode timings.

Home Assistant rewrites that file as root while it runs, so after the first start
it belongs to root and cannot be edited by the regular user. Nothing about it has
to be: `setup.mjs` applies the mode timings through the API, and a demo that needs
another Alarmo setting sets it there rather than in the file.

Login: `test` / `alarmotest123`.

## Use it

Open `http://<host>:8123/alarmo-test` (login `test` / `alarmotest123`).

| Helper | What it does |
| --- | --- |
| `input_boolean.test_front_door` | Front door contact |
| `input_boolean.test_living_window` | Window contact, auto-bypass in `armed_home` and `armed_night` |
| `input_boolean.test_hall_motion` | Motion |
| `input_boolean.test_bedroom_motion` | Motion, armed in `armed_away` and `armed_vacation` only |
| `input_boolean.test_garage_smoke` | Smoke, always armed |
| `input_boolean.test_office_tamper` | Tamper, allowed to be open while arming |
| `input_button.test_trigger_all` | Fires all six at once |
| `input_button.test_reset_all` | Turns all of them off again |

Nothing clears itself: a switched sensor holds its state until it is switched
back, so a triggered alarm and a list of open sensors stay on screen.

The `binary_sensor.front_door`, `binary_sensor.living_room_window`,
`binary_sensor.hall_motion`, `binary_sensor.bedroom_motion`,
`binary_sensor.garage_smoke` and `binary_sensor.office_tamper` templates behind
those helpers are the entities Alarmo is configured with, so the card lists them
under **Triggered by** and **Bypassed sensors**. `setup.mjs` puts each of them in
a Home Assistant area — Hall, Living Room, Bedroom, Garage, Office — so the names
of a card that composes them from area and entity say which room a sensor is in.

Disarming asks for a code: **1234** (Alarmo user `Test`). `setup.mjs` clears the
exit and entry time of every mode, so arming takes effect at once and an open
sensor triggers straight away; both states are therefore one click away.

## The dashboard

`dashboard.json` is a sections view: a markdown card over the full width says
what the instance is for, and below it two columns, **Sensors and helpers** on
the left, **Card demos** on the right with the three ways the card is used — all
five modes at the bottom of a Tile Card, the same controls in the inline layout,
and the standalone card. The first of them composes its sensor rows from area and
entity, which is what `name` does: `name` is never the card's title, and a Tile
Card that carries its own `name` hides what the feature was given.

Two things about a sections view cost time when they are guessed:

- A card's width comes from `layout_options.grid_columns` (12 columns per
  section), not from `grid_options.columns`, which a sections view ignores.
- `show_header_toggle: false` on an entities card, or the card gets a header
  switch that toggles every entity in it, next to its title.

The two pictures at the top of `README.md` are this dashboard, cut to the cards
that carry the features, in the two states worth showing: armed home with one
sensor bypassed, and triggered with the front door open. `screenshot.mjs` takes
them, and puts the instance in the asked-for state first:

```bash
node test-ha/screenshot.mjs images/demo-armed.png --width=1400 --demo-cards \
  --arm=home --bypass=input_boolean.test_front_door
node test-ha/screenshot.mjs images/demo-triggered.png --width=1400 --demo-cards \
  --arm=away --open=input_boolean.test_front_door
```

`--bypass` switches a sensor on before the arming, which is what puts it on the
*Bypassed sensors* list, while `--open` switches one on afterwards, which sets the
alarm off. `--demo-cards` leaves the dashboard as it is and cuts the picture to the
cards that hold the features, so the helper switches stay out of it.

Playwright is no dependency of the card, and its browser needs libraries that a
lean machine may not carry. Where the browser will not start, the same script runs
in the playwright image of that version with the repository mounted:

```bash
docker run --rm --network host -v "$PWD":/work -w /work \
  mcr.microsoft.com/playwright:v1.65.1-noble \
  node test-ha/screenshot.mjs images/demo-armed.png --demo-cards --arm=home
```

What it needs is a `node_modules/playwright` the container can read, so a symlink
into a folder that is not mounted is not enough, and `--network host`, since the
instance answers on the machine the container shares with the daemon rather than on
this one.

## After changing the card

```bash
./test-ha/update-card.sh
```

Then reload the dashboard in the browser. The script also moves the `?v=` of the
Lovelace resource, which carries a hash of the bundle, so the reload cannot serve
a cached copy of the previous one.
