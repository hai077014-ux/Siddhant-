export type LampThemeVariant = 'off' | 'green' | 'orange';

export interface LampStateConfig {
  index: number;
  lamp: 'OFF' | 'ON';
  variant: LampThemeVariant;
  label: string;
  themeColor: string;
  themeGlowRGB: string;
  shadeColor: string;
  bulbColor: string;
  lightOpacity: number;
  btnBg: string;
  btnText: string;
  faceAwakeOpacity: number;
  faceSleepOpacity: number;
}

export const LAMP_STATES: readonly LampStateConfig[] = [
  {
    index: 0,
    lamp: 'OFF',
    variant: 'off',
    label: 'Lamp Off',
    themeColor: '#2a2c30',
    themeGlowRGB: '42, 44, 48',
    shadeColor: '#2c2c2c',
    bulbColor: '#1a1a1a',
    lightOpacity: 0,
    btnBg: '#2a2c30',
    btnText: '#c8cfd8',
    faceAwakeOpacity: 0,
    faceSleepOpacity: 1,
  },
  {
    index: 1,
    lamp: 'ON',
    variant: 'green',
    label: 'Emerald Glow',
    themeColor: '#22c55e',
    themeGlowRGB: '34, 197, 94',
    shadeColor: '#6c8c73',
    bulbColor: '#e6ffe6',
    lightOpacity: 0.16,
    btnBg: '#22c55e',
    btnText: '#ffffff',
    faceAwakeOpacity: 1,
    faceSleepOpacity: 0,
  },
  {
    index: 2,
    lamp: 'OFF',
    variant: 'off',
    label: 'Lamp Off',
    themeColor: '#2a2c30',
    themeGlowRGB: '42, 44, 48',
    shadeColor: '#2c2c2c',
    bulbColor: '#1a1a1a',
    lightOpacity: 0,
    btnBg: '#2a2c30',
    btnText: '#c8cfd8',
    faceAwakeOpacity: 0,
    faceSleepOpacity: 1,
  },
  {
    index: 3,
    lamp: 'ON',
    variant: 'orange',
    label: 'Warm Amber Glow',
    themeColor: '#f97316',
    themeGlowRGB: '249, 115, 22',
    shadeColor: '#947463',
    bulbColor: '#fff0e6',
    lightOpacity: 0.16,
    btnBg: '#f97316',
    btnText: '#ffffff',
    faceAwakeOpacity: 1,
    faceSleepOpacity: 0,
  },
] as const;

export const PULL_TRIGGER_THRESHOLD_PX = 16;

export function getNextLampStateIndex(currentIndex: number): number {
  const safeCurrent = Number.isInteger(currentIndex) && currentIndex >= 0 ? currentIndex : 0;
  return (safeCurrent + 1) % LAMP_STATES.length;
}

export function getLampState(index: number): LampStateConfig {
  const safeIndex =
    Number.isInteger(index) && index >= 0 ? index % LAMP_STATES.length : 0;
  return LAMP_STATES[safeIndex];
}

export function evaluatePullGesture(deltaY: number): {
  pullStage: 'idle' | 'tug' | 'pulled';
  shouldToggle: boolean;
} {
  if (!Number.isFinite(deltaY) || deltaY <= 4) {
    return { pullStage: 'idle', shouldToggle: false };
  }
  if (deltaY < PULL_TRIGGER_THRESHOLD_PX) {
    return { pullStage: 'tug', shouldToggle: false };
  }
  return { pullStage: 'pulled', shouldToggle: true };
}

export function isLampContentVisible(lampStateIndex: number): boolean {
  return getLampState(lampStateIndex).lamp === 'ON';
}

export function getLampPromptText(lampStateIndex: number): string {
  return isLampContentVisible(lampStateIndex)
    ? 'Pull string to turn lamp off'
    : 'Pull string to turn lamp on';
}
