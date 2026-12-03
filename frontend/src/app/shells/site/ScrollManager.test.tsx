import { act, fireEvent, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ScrollManager } from './ScrollManager';

/** The shell is the visible area 0–800 px; the `#target` top is whatever the test sets (late data moves it). */
let targetTop = 2000;
const rect = (top: number, height: number) => ({ top, bottom: top + height, left: 0, right: 100, width: 100, height, x: 0, y: top, toJSON: () => ({}) }) as DOMRect;

function Harness() {
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div ref={ref} data-testid="shell">
      <ScrollManager containerRef={ref} />
      <div id="target" />
    </div>
  );
}

const scrollIntoView = vi.fn();
const tick = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers();
  targetTop = 2000;
  scrollIntoView.mockClear();
  Element.prototype.scrollIntoView = scrollIntoView;
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return this.id === 'target' ? rect(targetTop, 50) : rect(0, 800);
  });
  render(
    <MemoryRouter initialEntries={['/markets/crypto#target']}>
      <Harness />
    </MemoryRouter>,
  );
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('ScrollManager #hash (7c4 review ruling 6)', () => {
  it('keeps bringing the target back for up to 3 s, only while its top is outside the visible area', () => {
    expect(scrollIntoView).toHaveBeenCalledTimes(1); // immediately
    tick(1000);
    expect(scrollIntoView).toHaveBeenCalledTimes(11); // out of view: every 100 ms
    targetTop = 0; // in view: no scrolling
    tick(1000);
    expect(scrollIntoView).toHaveBeenCalledTimes(11);
    targetTop = 300; // still inside the visible area
    tick(300);
    expect(scrollIntoView).toHaveBeenCalledTimes(11);
    targetTop = 1500; // late data above pushed it out at 2.3 s
    tick(100);
    expect(scrollIntoView).toHaveBeenCalledTimes(12);
    tick(700); // 3.1 s: the window is over
    const atEnd = scrollIntoView.mock.calls.length;
    tick(5000);
    expect(scrollIntoView).toHaveBeenCalledTimes(atEnd);
  });

  it.each([
    ['wheel', () => fireEvent.wheel(screen.getByTestId('shell'))],
    ['touchstart', () => fireEvent.touchStart(screen.getByTestId('shell'))],
    ['keydown', () => fireEvent.keyDown(window, { key: 'ArrowDown' })],
  ])('stops at the first %s of the user', (_name, gesture) => {
    tick(500);
    const before = scrollIntoView.mock.calls.length;
    gesture();
    tick(2500);
    expect(scrollIntoView).toHaveBeenCalledTimes(before);
  });
});
