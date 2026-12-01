import { css, html, LitElement, nothing, PropertyValues } from 'lit';
import {
  AlarmoCardFeatureControl,
  ALARMO_CARD_FEATURE_CONTROL_TYPE,
} from './features/alarmo-card-feature-control';
import {
  AlarmoCardFeatureMessages,
  ALARMO_CARD_FEATURE_MESSAGES_TYPE,
} from './features/alarmo-card-feature-messages';
import { CardFeatureContext, EntityNameConfig, HomeAssistant } from './features/alarmo-sensor-list';

type AlarmMode = 'armed_home' | 'armed_away' | 'armed_night' | 'armed_vacation' | 'armed_custom_bypass' | 'disarmed';

type AlarmoTileCardConfig = {
  type: 'custom:ha_alarmo-tile-card';
  entity: string;
  modes?: AlarmMode[];
  name?: EntityNameConfig;
};

export class AlarmoTileCard extends LitElement {
  static properties = {
    hass: { attribute: false },
    _config: { state: true },
  };

  public hass?: HomeAssistant;

  private _config?: AlarmoTileCardConfig;

  private _context?: CardFeatureContext;

  public static getStubConfig(hass: HomeAssistant): AlarmoTileCardConfig {
    return {
      type: 'custom:ha_alarmo-tile-card',
      entity: Object.keys(hass.states).find((entityId) => entityId.startsWith('alarm_control_panel.')) || '',
    };
  }

  public setConfig(config: AlarmoTileCardConfig): void {
    if (!config?.entity?.startsWith('alarm_control_panel.')) {
      throw new Error('An alarm_control_panel entity is required');
    }
    this._config = config;
    this._context = { entity_id: config.entity };
  }

  public getCardSize(): number {
    return 1;
  }

  private _featureColor(): string {
    const state = this._config ? this.hass?.states[this._config.entity]?.state : undefined;
    if (!state || state === 'unavailable') return 'var(--state-unavailable-color)';
    if (state === 'disarmed') {
      return 'var(--state-alarm_control_panel-disarmed-color, var(--state-alarm_control_panel-inactive-color, var(--state-inactive-color)))';
    }
    return `var(--state-alarm_control_panel-${state}-color, var(--state-alarm_control_panel-active-color, var(--state-active-color)))`;
  }

  protected updated(changedProps: PropertyValues): void {
    if (!this._config) return;
    if (!changedProps.has('hass') && !changedProps.has('_config')) return;
    const control = this.renderRoot.querySelector('ha_alarmo-card-feature-control') as AlarmoCardFeatureControl | null;
    control?.setConfig({ type: ALARMO_CARD_FEATURE_CONTROL_TYPE, modes: this._config.modes });
    const messages = this.renderRoot.querySelector(
      'ha_alarmo-card-feature-messages'
    ) as AlarmoCardFeatureMessages | null;
    messages?.setConfig({ type: ALARMO_CARD_FEATURE_MESSAGES_TYPE, name: this._config.name });
  }

  /**
   * The two features of a Tile Card, here under one another: what carries the
   * controls and what carries the messages, the same pair a Tile Card with
   * `features_position: bottom` puts in its rows.
   */
  private _renderFeatures() {
    return html`
      <ha_alarmo-card-feature-control
        .hass=${this.hass}
        .context=${this._context}
        .position=${'bottom'}
      ></ha_alarmo-card-feature-control>
      <ha_alarmo-card-feature-messages
        .hass=${this.hass}
        .context=${this._context}
        .position=${'bottom'}
      ></ha_alarmo-card-feature-messages>
    `;
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;
    const style = `--feature-color: ${this._featureColor()}`;
    return html`<ha-card class="container" style=${style}>${this._renderFeatures()}</ha-card>`;
  }

  static styles = css`
    .container {
      --feature-border-radius: calc(var(--ha-card-border-radius, var(--ha-border-radius-xl, 12px)) - 6px);
      --feature-button-spacing: 2px;
      --control-select-button-spacing: var(--feature-button-spacing);
      --feature-height: 56px;
      padding: 4px;
    }
  `;
}

if (!customElements.get('ha_alarmo-tile-card')) {
  customElements.define('ha_alarmo-tile-card', AlarmoTileCard);
}

const customCards = ((window as any).customCards ||= []);
if (!customCards.some((card: { type?: string }) => card.type === 'ha_alarmo-tile-card')) {
  customCards.push({
    type: 'ha_alarmo-tile-card',
    name: 'HA Alarmo Tile Card',
    description: 'Standalone card containing the Alarmo tile feature controls and messages.',
  });
}

declare global {
  interface HTMLElementTagNameMap {
    'ha_alarmo-tile-card': AlarmoTileCard;
  }
}
