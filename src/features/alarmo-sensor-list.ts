import { css, html, nothing, TemplateResult } from 'lit';

export type HassEntity = {
  entity_id: string;
  state: string;
  attributes: Record<string, any> & {
    supported_features?: number;
    open_sensors?: Record<string, string> | null;
    bypassed_sensors?: string[];
    delay?: number;
    code_format?: string | null;
    friendly_name?: string;
  };
};

export type HomeAssistant = {
  language?: string;
  states: Record<string, HassEntity>;
  localize: (key: string, ...args: any[]) => string;
  callService: (domain: string, service: string, data?: Record<string, any>) => Promise<unknown>;
  callWS: <T>(message: Record<string, any>) => Promise<T>;
  formatEntityName?: (stateObj: HassEntity, name?: EntityNameConfig) => string | undefined;
  connection: {
    subscribeMessage: <T>(callback: (event: T) => void, message: Record<string, any>) => Promise<() => void>;
  };
};

export type EntityNameItem = string | { type: 'entity' | 'device' | 'area' | 'floor' } | { type: 'text'; text: string };

export type EntityNameConfig = string | EntityNameItem | EntityNameItem[];

export type CardFeatureContext = {
  entity_id?: string;
};

export type SensorListType = 'triggered' | 'bypassed';

export type CardFeatureRegistration = {
  type: string;
  name: string;
  configurable: boolean;
  isSupported: (hass: HomeAssistant, context: CardFeatureContext) => boolean;
};

/**
 * What a card feature is placed in by the card that shows it. Home Assistant
 * renders the first feature of an inline Tile Card next to the name and the rest
 * below, so a feature cannot tell where it ended up from `position` alone: the
 * Tile Card does not pass one at all, and only the Area Card does.
 */
export type CardFeatureSlot = 'inline' | 'below';

const isGerman = (hass: HomeAssistant): boolean => Boolean(hass.language?.startsWith('de'));

export const isAlarmModesSupported = (hass: HomeAssistant, context: CardFeatureContext): boolean =>
  Boolean(context.entity_id?.startsWith('alarm_control_panel.') && hass.states[context.entity_id]);

/**
 * Whether the feature sits next to the name of the card rather than in a row of
 * its own below it. The slot Home Assistant put the feature in is what decides;
 * the position it hands over is next, since only the Area Card hands one over. The
 * height of a feature row is the fallback for a card that gives neither, and an
 * inline row is 36px while a row below is 42px.
 */
export const isInlineFeature = (element: Element, position?: 'bottom' | 'inline'): boolean => {
  const slot = cardFeatureSlot(element);
  if (slot !== undefined) return slot === 'inline';
  if (position !== undefined) return position === 'inline';
  const featureHeight = Number.parseFloat(getComputedStyle(element).getPropertyValue('--feature-height'));
  return Number.isFinite(featureHeight) && featureHeight < 40;
};

/** Hands the feature to Home Assistant, so its feature picker offers it. */
export const registerCardFeature = (feature: CardFeatureRegistration): void => {
  const customCardFeatures = ((window as any).customCardFeatures ||= []);
  if (!customCardFeatures.some((registered: { type?: string }) => registered.type === feature.type)) {
    customCardFeatures.push(feature);
  }
};

/**
 * Walks out of every shadow root between the feature and the card around it and
 * returns the slot the feature ends up in.
 */
export const cardFeatureSlot = (element: Element): CardFeatureSlot | undefined => {
  for (let node: Element | null = element; node;) {
    const slot = node.getAttribute('slot');
    if (slot === 'features-inline') return 'inline';
    if (slot === 'features') return 'below';
    const root = node.getRootNode() as ShadowRoot | Document;
    node = node.parentElement ?? (root as ShadowRoot).host ?? null;
  }
  return undefined;
};

export const sensorName = (
  hass: HomeAssistant,
  stateObj: HassEntity | undefined,
  entityId: string,
  name?: EntityNameConfig
): string => {
  if (!stateObj) return entityId;
  if (name !== undefined && hass.formatEntityName) {
    return hass.formatEntityName(stateObj, name) || entityId;
  }
  return stateObj.attributes.friendly_name || entityId;
};

const heading = (hass: HomeAssistant, type: SensorListType): string =>
  type === 'triggered'
    ? isGerman(hass)
      ? 'Ausgelöst durch'
      : 'Triggered by'
    : isGerman(hass)
      ? 'Umgangene Sensoren'
      : 'Bypassed sensors';

const showSensor = (host: HTMLElement, entityId: string): void => {
  host.dispatchEvent(
    new CustomEvent('hass-more-info', {
      bubbles: true,
      composed: true,
      detail: { entityId },
    })
  );
};

/**
 * The rows of one kind of sensor, with a heading over them. Clicking a row opens
 * that sensor, so a long list stays readable.
 */
export const sensorList = (
  host: HTMLElement,
  hass: HomeAssistant,
  sensorIds: string[],
  type: SensorListType,
  name?: EntityNameConfig
): TemplateResult | typeof nothing => {
  if (!sensorIds.length) return nothing;
  const triggered = type === 'triggered';
  return html`
    <div class=${`sensor-list ${type}`}>
      <div class="sensor-heading">
        <ha-icon icon=${triggered ? 'mdi:alert' : 'mdi:shield-alert-outline'}></ha-icon>
        <span>${heading(hass, type)}</span>
      </div>
      ${sensorIds.map((entityId) => {
        const stateObj = hass.states[entityId];
        return html`
          <button class="sensor-row" @click=${() => showSensor(host, entityId)}>
            <ha-state-icon .hass=${hass} .stateObj=${stateObj}></ha-state-icon>
            <span>${sensorName(hass, stateObj, entityId, name)}</span>
          </button>
        `;
      })}
    </div>
  `;
};

/** The names of the sensors, one per line, for the title of a compact message. */
export const sensorNames = (hass: HomeAssistant, sensorIds: string[], name?: EntityNameConfig): string =>
  sensorIds.map((entityId) => sensorName(hass, hass.states[entityId], entityId, name)).join('\n');

const summaryLabel = (hass: HomeAssistant, type: SensorListType, count: number): string =>
  type === 'triggered'
    ? isGerman(hass)
      ? `${count} ausgelöst`
      : `${count} triggered`
    : isGerman(hass)
      ? `${count} umgangen`
      : `${count} bypassed`;

/**
 * What the messages become where a feature sits next to the name: one line with a
 * count per kind, since the rows themselves would have no room there.
 */
export const sensorSummary = (
  hass: HomeAssistant,
  sensorIds: Record<SensorListType, string[]>,
  name?: EntityNameConfig
): TemplateResult | typeof nothing => {
  const shown = (['triggered', 'bypassed'] as SensorListType[])
    .filter((type) => sensorIds[type].length)
    .map((type) => ({
      type,
      icon: type === 'triggered' ? 'mdi:alert' : 'mdi:shield-alert-outline',
      label: summaryLabel(hass, type, sensorIds[type].length),
      title: sensorNames(hass, sensorIds[type], name),
    }));
  if (!shown.length) return nothing;
  return html`
    <div class="sensor-summary">
      ${shown.map(
        (part) => html`
          <span class=${`summary-part ${part.type}`} title=${part.title}>
            <ha-icon icon=${part.icon}></ha-icon><span>${part.label}</span>
          </span>
        `
      )}
    </div>
  `;
};

export const sensorListStyles = css`
  .sensor-list {
    border-radius: var(--feature-border-radius);
    display: flex;
    flex-direction: column;
    gap: 6px;
    margin-top: 4px;
    padding: 10px;
  }
  .sensor-list.triggered {
    background: var(--ha-color-fill-danger-quiet, rgba(219, 68, 55, 0.08));
  }
  .sensor-list.bypassed {
    background: var(--ha-color-fill-warning-quiet, rgba(255, 152, 0, 0.1));
  }
  .sensor-heading {
    align-items: center;
    display: flex;
    font-weight: 500;
    gap: 8px;
  }
  .sensor-list.triggered .sensor-heading {
    color: var(--error-color, var(--red-color));
  }
  .sensor-list.bypassed .sensor-heading {
    color: var(--warning-color, var(--orange-color));
  }
  .sensor-list.bypassed .sensor-heading ha-icon,
  .sensor-list.bypassed .sensor-row ha-state-icon {
    color: var(--warning-color, var(--orange-color));
    --state-icon-color: var(--warning-color, var(--orange-color));
  }
  .sensor-row {
    align-items: center;
    background: transparent;
    border: 0;
    color: var(--primary-text-color);
    cursor: pointer;
    display: grid;
    font: inherit;
    gap: 10px;
    grid-template-columns: 28px 1fr;
    padding: 6px;
    padding-inline-start: 32px;
    text-align: start;
  }
  .sensor-summary {
    align-items: center;
    display: flex;
    flex-wrap: wrap;
    font-size: var(--ha-font-size-xs, 12px);
    gap: 2px 8px;
    line-height: 1.2;
  }
  .summary-part {
    align-items: center;
    display: inline-flex;
    gap: 4px;
    min-width: 0;
  }
  .summary-part.triggered {
    color: var(--error-color, var(--red-color));
  }
  .summary-part.bypassed {
    color: var(--warning-color, var(--orange-color));
  }
  .summary-part.bypassed ha-icon {
    --state-icon-color: var(--warning-color, var(--orange-color));
  }
`;
