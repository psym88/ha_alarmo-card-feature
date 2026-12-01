import { css, html, LitElement, nothing, PropertyValues } from 'lit';
import {
  CardFeatureContext,
  EntityNameConfig,
  HomeAssistant,
  isAlarmModesSupported,
  isInlineFeature,
  registerCardFeature,
  sensorList,
  sensorListStyles,
  sensorSummary,
} from './alarmo-sensor-list';

export type AlarmoCardFeatureMessagesConfig = {
  type: 'custom:ha_alarmo-card-feature-messages';
  name?: EntityNameConfig;
};

export const ALARMO_CARD_FEATURE_MESSAGES_TYPE = 'custom:ha_alarmo-card-feature-messages';

export class AlarmoCardFeatureMessages extends LitElement {
  static properties = {
    hass: { attribute: false },
    context: { attribute: false },
    position: { attribute: false },
    _config: { state: true },
    _inline: { state: true },
  };

  public hass?: HomeAssistant;

  public context?: CardFeatureContext;

  public position?: 'bottom' | 'inline';

  private _config?: AlarmoCardFeatureMessagesConfig;

  private _inline = false;

  public static getStubConfig(): AlarmoCardFeatureMessagesConfig {
    return { type: ALARMO_CARD_FEATURE_MESSAGES_TYPE };
  }

  public setConfig(config: AlarmoCardFeatureMessagesConfig): void {
    if (!config || config.type !== ALARMO_CARD_FEATURE_MESSAGES_TYPE) {
      throw new Error('Invalid Alarmo messages card feature configuration');
    }
    this._config = config;
  }

  protected firstUpdated(): void {
    requestAnimationFrame(() => this._syncPosition());
  }

  protected willUpdate(): void {
    this._syncPosition();
  }

  protected updated(changedProps: PropertyValues): void {
    if (changedProps.has('position')) requestAnimationFrame(() => this._syncPosition());
  }

  private _syncPosition(): void {
    const inline = isInlineFeature(this, this.position);
    if (inline !== this._inline) this._inline = inline;
  }

  protected render() {
    if (!this.hass || !this.context || !isAlarmModesSupported(this.hass, this.context)) {
      return nothing;
    }
    const stateObj = this.hass.states[this.context.entity_id!];
    const sensors = {
      triggered: stateObj.state === 'triggered' ? Object.keys(stateObj.attributes.open_sensors || {}) : [],
      bypassed: stateObj.state.startsWith('armed_') ? stateObj.attributes.bypassed_sensors || [] : [],
    };
    const name = this._config?.name;
    // Next to the name there is one row of room, so the messages come as counts
    // there and as their rows everywhere else.
    if (this._inline) return sensorSummary(this.hass, sensors, name);
    return html`
      ${sensorList(this, this.hass, sensors.triggered, 'triggered', name)}
      ${sensorList(this, this.hass, sensors.bypassed, 'bypassed', name)}
    `;
  }

  static styles = [
    sensorListStyles,
    css`
      :host {
        display: block;
        width: 100%;
      }
    `,
  ];
}

declare global {
  interface HTMLElementTagNameMap {
    'ha_alarmo-card-feature-messages': AlarmoCardFeatureMessages;
  }
}

if (!customElements.get('ha_alarmo-card-feature-messages')) {
  customElements.define('ha_alarmo-card-feature-messages', AlarmoCardFeatureMessages);
}

registerCardFeature({
  type: 'ha_alarmo-card-feature-messages',
  name: 'Alarmo messages',
  // The only option is `name`, which the Home Assistant name configuration takes
  // as a list of parts, something no feature editor of Home Assistant offers.
  configurable: false,
  isSupported: isAlarmModesSupported,
});
