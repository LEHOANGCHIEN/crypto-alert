import { describe, expect, it } from 'vitest';
import { viewingSymbol } from './viewing';

describe('dock context', () => {
  it('is the pair of symbol and chart pages only', () => {
    expect(viewingSymbol('/symbols/BTCUSDT')).toBe('BTCUSDT');
    expect(viewingSymbol('/symbols/ethusdt/technicals')).toBe('ETHUSDT');
    expect(viewingSymbol('/chart/SOLUSDT')).toBe('SOLUSDT');
    expect(viewingSymbol('/')).toBeNull();
    expect(viewingSymbol('/screener')).toBeNull();
    expect(viewingSymbol('/symbolsX/BTC')).toBeNull();
  });
});
