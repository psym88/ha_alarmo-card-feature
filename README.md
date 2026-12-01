# HA Alarmo Tile Feature

Two Home Assistant Tile Card features for the
[Alarmo integration](https://github.com/nielsfaber/alarmo) — one for the controls,
one for the sensor messages — plus a standalone card containing both.

The original Alarmo Card is not required. This frontend resource communicates
directly with the Alarmo integration and does not modify it.

![Armed home with the front door bypassed: five modes at the bottom of a Tile Card and the bypassed sensor under them, the same controls inline with the same sensor below, the controls alone, the messages put first as a count, and the standalone card. Every mode carries a green dot.](images/demo-armed.png)

![Triggered with the front door open: the Disarm button and the sensor that went off, named after the room it is in, under the controls, next to the name and in the standalone card](images/demo-triggered.png)

The dot beside a mode says what arming that mode would take: green while no
sensor is open, red while open sensors would be bypassed.

## Features

- `custom:ha_alarmo-card-feature-control` for the mode controls of a Tile Card
- `custom:ha_alarmo-card-feature-messages` for its triggered and bypassed sensors
- `custom:ha_alarmo-tile-card` as a standalone card with both of them
- Configurable alarm-mode selection and order
- Home Assistant-style mode controls and readiness badges
- PIN dialog using Home Assistant UI components
- Forced arming with bypassed-sensor information
- Triggered- and bypassed-sensor information with configurable Home Assistant entity names
- Filling countdown for exit and entry delays
- Separate `Activate`, `Trigger`, and `Disarm` countdown states with matching
  colors and icons
- Bottom and inline Tile feature layouts

## Requirements

- Home Assistant 2026.5.0 or newer
- Home Assistant 2026.9 or newer to put messages under an inline feature, which is
  when Home Assistant started showing the features after the first one below the
  name
- The [Alarmo integration](https://github.com/nielsfaber/alarmo)

The original Alarmo Card is not a dependency.

## HACS installation

[![Open your Home Assistant instance and open this repository in HACS](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=psym88&repository=ha_alarmo-card-feature&category=plugin)

1. Open HACS and select **Custom repositories** from the three-dot menu.
2. Add `https://github.com/psym88/ha_alarmo-card-feature` with the
   **Dashboard** category.
3. Install **HA Alarmo Tile Feature**.
4. Reload Home Assistant and clear the browser cache if necessary.

HACS normally registers this resource automatically:

```text
/hacsfiles/ha_alarmo-card-feature/ha_alarmo-card-feature.js?hacstag=…
```

## Tile Card features

The controls and the messages are two features of one Tile Card:

```yaml
type: tile
entity: alarm_control_panel.alarmo
features_position: bottom
features:
  - type: custom:ha_alarmo-card-feature-control
    modes:
      - disarmed
      - armed_away
      - armed_home
  - type: custom:ha_alarmo-card-feature-messages
```

The order of `modes` determines the button order. Supported values are:

- `disarmed`
- `armed_home`
- `armed_away`
- `armed_night`
- `armed_vacation`
- `armed_custom_bypass`

Each feature stands on its own: the controls show no sensors, and the sensors
carry no controls. Leave the messages feature out for a card that is only about
arming.

With `features_position: inline`, Home Assistant shows the first feature next to
the name and every feature after it below. The controls belong first: only their
icons fit next to the name, and the messages get the room underneath. A messages
feature that ends up first has no room for its rows there, so it counts instead —
`2 bypassed` — and names the sensors in its tooltip.

A card that fixes its own height with `grid_options: rows:` gets one row for the
features below its name, so a list that names several sensors asks for more rows
than that one.

## Sensor names

The official Home Assistant `name` configuration of the messages feature controls
how entity names are composed under **Triggered by** and **Bypassed sensors**.
Components are displayed in YAML order:

```yaml
features:
  - type: custom:ha_alarmo-card-feature-messages
    name:
      - type: area
      - type: entity
      - type: floor
      - type: device
```

Custom text can be combined with contextual names:

```yaml
name:
  - type: area
  - type: text
    text: Window
  - type: entity
```

Without `name`, the entity's friendly name is displayed.

## Standalone card

Both features can be used without a parent Tile Card, as one card:

```yaml
type: custom:ha_alarmo-tile-card
entity: alarm_control_panel.alarmo
modes:
  - disarmed
  - armed_away
  - armed_home
name:
  - type: area
  - type: entity
```

## Upgrading to 0.2.0

Until 0.1.x, one feature carried the controls and wrote the sensor messages under
them, and wrote nothing at all where the Tile Card showed its features inline. The
feature is two now, so the messages have a place of their own in both layouts.

Every card that lists `custom:ha_alarmo-card-feature` needs both names now:

```yaml
# until 0.1.x
features:
  - type: custom:ha_alarmo-card-feature

# from 0.2.0
features:
  - type: custom:ha_alarmo-card-feature-control
  - type: custom:ha_alarmo-card-feature-messages
```

The old name is not registered any more, so an untouched card says so instead of
quietly dropping its messages. The `name` option moved along with the messages.

## Configuration

| Option | Applies to | Required | Default | Description |
| --- | --- | --- | --- | --- |
| `entity` | Standalone card | Yes | — | Alarmo `alarm_control_panel` entity |
| `modes` | Controls, standalone card | No | Supported modes | Visible modes in display order |
| `name` | Messages, standalone card | No | Friendly name | Home Assistant name configuration for triggered and bypassed sensors |

Both Tile Card features receive their entity from the parent Tile Card and
therefore do not accept a separate `entity` option. The `name` option is set in
YAML: no Home Assistant feature editor composes entity names out of parts.

## Alarm states

- **Activate** (green): Alarmo is in the exit-delay `arming` state.
- **Trigger** (red): A sensor started the entry-delay `pending` state.
- **Disarm** (red): Alarmo is in the active `triggered` state.

The countdown button can be used to cancel or disarm these states. Arming calls
use Alarmo's `force` option, so required sensors can be bypassed. The messages
feature is what lists them.

## Manual installation

1. Download `ha_alarmo-card-feature.js` from the latest GitHub release.
2. Copy it to `/config/www/ha_alarmo-card-feature/ha_alarmo-card-feature.js`.
3. Register it as a JavaScript module:

```yaml
lovelace:
  resources:
    - url: /local/ha_alarmo-card-feature/ha_alarmo-card-feature.js
      type: module
```

## Development

```bash
npm install
npm run build
```

The minified bundle is written to `dist/ha_alarmo-card-feature.js`.

## License

[MIT](LICENSE)
