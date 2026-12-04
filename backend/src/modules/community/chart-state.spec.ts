import { chartState } from '../../../test/helpers/chart-state';
import { parseChartState } from './chart-state';

const parse = (raw: unknown) => parseChartState(raw, 'BTCUSDT', '4h');
const indicators = chartState().indicators;

describe('parseChartState', () => {
  it('returns a correct state, rebuilt without extra fields', () => {
    expect(parse(chartState())).toEqual(chartState());
    const noisy = { ...chartState(), extra: 'x', indicators: { ...indicators, note: '<b>', ma: indicators.ma.map((m) => ({ ...m, color: 'red' })) }, range: { ...chartState().range, more: 1 } };
    expect(parse(noisy)).toEqual(chartState());
  });

  it.each([
    ['nothing', null],
    ['a text', 'x'],
    ['a list', []],
    ['another version', { ...chartState(), v: 2 }],
    ['another pair than the idea', chartState({ symbol: 'ETHUSDT' })],
    ['another interval than the idea', chartState({ interval: '1h' })],
    ['an unknown chart type', { ...chartState(), chartType: 'renko' }],
    ['no indicators', { ...chartState(), indicators: null }],
    ['two averages', { ...chartState(), indicators: { ...indicators, ma: indicators.ma.slice(1) } }],
    ['a period of 1', { ...chartState(), indicators: { ...indicators, ma: [{ period: 1, enabled: true }, ...indicators.ma.slice(1)] } }],
    ['a period of 7.5', { ...chartState(), indicators: { ...indicators, ma: [{ period: 7.5, enabled: true }, ...indicators.ma.slice(1)] } }],
    ['a switch that is a number', { ...chartState(), indicators: { ...indicators, rsi: 1 } }],
    ['an empty range', chartState({ range: { from: 5, to: 5 } })],
    ['a reversed range', chartState({ range: { from: 6, to: 5 } })],
    ['milliseconds instead of seconds', chartState({ range: { from: 1_790_000_000_000, to: 1_791_000_000_000 } })],
    ['a range of texts', { ...chartState(), range: { from: '1', to: '2' } }],
  ])('refuses %s', (_name, raw) => expect(parse(raw)).toBeNull());
});
