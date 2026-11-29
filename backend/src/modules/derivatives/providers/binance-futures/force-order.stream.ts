import { Logger } from '@nestjs/common';
import WebSocket from 'ws';
import { backoffDelay, BACKOFF_HEALTHY_RESET_MS } from '../../../market/providers/binance/backoff';
import type { ForceOrder } from '../../derivatives.types';
import { parseForceOrder } from './binance-futures.parsers';

/** One WebSocket to `!forceOrder@arr` with the same reconnect backoff as the spot stream (ARCHITECTURE §4). */
export class ForceOrderStream {
  private readonly logger = new Logger('ForceOrders');
  private ws: WebSocket | null = null;
  private stopped = true;
  private attempt = 0;
  private timer: NodeJS.Timeout | null = null;
  private healthy: NodeJS.Timeout | null = null;

  constructor(
    private readonly wsBaseUrl: string,
    private readonly onOrder: (o: ForceOrder) => void,
  ) {}

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    for (const t of [this.timer, this.healthy]) if (t) clearTimeout(t);
    this.timer = this.healthy = null;
    this.ws?.removeAllListeners();
    this.ws?.close();
    this.ws = null;
  }

  private connect(): void {
    const ws = new WebSocket(`${this.wsBaseUrl.replace(/\/$/, '')}/ws/!forceOrder@arr`);
    this.ws = ws;
    ws.on('open', () => {
      this.healthy = setTimeout(() => (this.attempt = 0), BACKOFF_HEALTHY_RESET_MS);
      this.healthy.unref();
    });
    ws.on('message', (raw) => {
      try {
        const order = parseForceOrder(JSON.parse(raw.toString()));
        if (order) this.onOrder(order);
      } catch {
        /* ignore a malformed frame */
      }
    });
    ws.on('error', (e) => this.logger.warn(`force order stream error: ${e.message}`));
    ws.on('close', () => {
      if (this.healthy) clearTimeout(this.healthy);
      if (this.stopped) return;
      const delay = backoffDelay(this.attempt++);
      this.logger.warn(`force order stream closed, retry in ${delay} ms`);
      this.timer = setTimeout(() => this.connect(), delay);
      this.timer.unref();
    });
  }
}
