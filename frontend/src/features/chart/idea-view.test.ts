import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChartState } from '../../shared/api/types';

const STATE: ChartState = {
  v: 1, symbol: 'BTCUSDT', interval: '4h', chartType: 'line',
  indicators: { ma: [{ period: 7, enabled: false }, { period: 50, enabled: true }, { period: 99, enabled: true }], rsi: true, macd: true, volume: false },
  range: { from: 1, to: 2 },
}; // prettier-ignore
const OWN = { ma: [{ period: 7, enabled: true }, { period: 25, enabled: true }, { period: 99, enabled: false }], rsi: false, macd: false, volume: true };

describe('chart of an idea', () => {
  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('crypto-alert.indicators', JSON.stringify(OWN));
    localStorage.setItem('crypto-alert.chart-type', 'bars');
    vi.resetModules();
  });
  const load = async () => {
    const [{ useIndicatorSettings }, { useChartType }, view] = await Promise.all([import('../indicators/useIndicatorSettings'), import('./chart-type.store'), import('./idea-view.store')]);
    return { indicators: () => useIndicatorSettings.getState(), type: () => useChartType.getState(), ...view };
  };

  it('shows the settings of the idea, saves nothing, and gives the own ones back', async () => {
    const before = JSON.stringify(localStorage);
    const s = await load();
    s.openIdeaView(5, STATE);
    expect(s.useIdeaView.getState().id).toBe(5);
    expect(s.indicators().settings).toEqual(STATE.indicators);
    expect(s.type().type).toBe('line');
    s.closeIdeaView();
    expect(s.useIdeaView.getState().id).toBeNull();
    expect(s.indicators().settings).toEqual(OWN);
    expect(s.type().type).toBe('bars');
    expect(JSON.stringify(localStorage)).toBe(before);
  });

  it('a change made while the idea is open is saved alone, without the other settings of the idea', async () => {
    const s = await load();
    s.openIdeaView(5, STATE);
    s.indicators().setRsi(false);
    s.indicators().setMaPeriod(2, 120);
    expect(s.indicators().settings).toEqual({ ...STATE.indicators, rsi: false, ma: [STATE.indicators.ma[0], STATE.indicators.ma[1], { period: 120, enabled: true }] });
    const saved = { ...OWN, ma: [OWN.ma[0], OWN.ma[1], { period: 120, enabled: false }] };
    expect(JSON.parse(localStorage.getItem('crypto-alert.indicators')!)).toEqual(saved);
    expect(localStorage.getItem('crypto-alert.chart-type')).toBe('bars');
    s.type().setType('area');
    s.closeIdeaView();
    expect(s.indicators().settings).toEqual(saved);
    expect(s.type().type).toBe('area');
  });
});
