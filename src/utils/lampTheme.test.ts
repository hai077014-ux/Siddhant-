import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  evaluatePullGesture,
  getLampPromptText,
  getLampState,
  getNextLampStateIndex,
  isLampContentVisible,
  LAMP_STATES,
  PULL_TRIGGER_THRESHOLD_PX,
} from './lampTheme.ts';

describe('Cute Lamp interactive state machine', () => {
  it('cycles through OFF -> Green ON -> OFF -> Orange ON -> OFF cleanly', () => {
    let idx = 0;
    assert.equal(getLampState(idx).lamp, 'OFF');
    assert.equal(getLampState(idx).variant, 'off');
    assert.equal(getLampState(idx).faceSleepOpacity, 1);
    assert.equal(getLampState(idx).faceAwakeOpacity, 0);
    assert.equal(isLampContentVisible(idx), false);
    assert.equal(getLampPromptText(idx), 'Pull string to turn lamp on');

    idx = getNextLampStateIndex(idx);
    assert.equal(idx, 1);
    assert.equal(getLampState(idx).lamp, 'ON');
    assert.equal(getLampState(idx).variant, 'green');
    assert.equal(getLampState(idx).themeColor, '#22c55e');
    assert.equal(getLampState(idx).faceAwakeOpacity, 1);
    assert.equal(getLampState(idx).faceSleepOpacity, 0);
    assert.equal(isLampContentVisible(idx), true);
    assert.equal(getLampPromptText(idx), 'Pull string to turn lamp off');

    idx = getNextLampStateIndex(idx);
    assert.equal(idx, 2);
    assert.equal(getLampState(idx).lamp, 'OFF');
    assert.equal(getLampState(idx).variant, 'off');
    assert.equal(isLampContentVisible(idx), false);
    assert.equal(getLampPromptText(idx), 'Pull string to turn lamp on');

    idx = getNextLampStateIndex(idx);
    assert.equal(idx, 3);
    assert.equal(getLampState(idx).lamp, 'ON');
    assert.equal(getLampState(idx).variant, 'orange');
    assert.equal(getLampState(idx).themeColor, '#f97316');
    assert.equal(isLampContentVisible(idx), true);
    assert.equal(getLampPromptText(idx), 'Pull string to turn lamp off');

    idx = getNextLampStateIndex(idx);
    assert.equal(idx, 0);
    assert.equal(getLampState(idx).lamp, 'OFF');
    assert.equal(isLampContentVisible(idx), false);
    assert.equal(LAMP_STATES.length, 4);
  });

  it('handles out-of-bounds or negative state indices safely', () => {
    assert.equal(getLampState(-5).variant, 'off');
    assert.equal(getLampState(5).variant, 'green');
    assert.equal(getNextLampStateIndex(-1), 1);
    assert.equal(isLampContentVisible(-5), false);
    assert.equal(isLampContentVisible(5), true);
  });

  it('evaluates pull-string drag distance thresholds accurately', () => {
    assert.deepEqual(evaluatePullGesture(0), { pullStage: 'idle', shouldToggle: false });
    assert.deepEqual(evaluatePullGesture(-10), { pullStage: 'idle', shouldToggle: false });
    assert.deepEqual(evaluatePullGesture(10), { pullStage: 'tug', shouldToggle: false });
    assert.deepEqual(evaluatePullGesture(PULL_TRIGGER_THRESHOLD_PX), {
      pullStage: 'pulled',
      shouldToggle: true,
    });
    assert.deepEqual(evaluatePullGesture(40), { pullStage: 'pulled', shouldToggle: true });
  });
});
