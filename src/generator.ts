// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import {
  DEFAULT_ASYNC_MAX_WAIT_MS,
  DEFAULT_MACHINE_ID,
  DEFAULT_OFFSET_MS,
  MAX_SEQUENCE,
} from "./constants.js";
import {
  AbortError,
  ClockRegressionError,
  ClockStalledError,
  IdentifierValidationError,
  SequenceExhaustedError,
  SixtytwoflakeError,
} from "./errors.js";
import { encodeIdentifier } from "./identifier.js";
import {
  timestampToElapsedMs,
  validateMachineId,
  validateOffsetMs,
  validateTimestampMs,
} from "./validation.js";

export interface SixtytwoflakeOptions {
  /** Machine identifier from 0 to 1023. Defaults to 1. */
  mid?: number;
  /** Epoch offset in milliseconds. Defaults to 0. */
  offset?: number;
  /** Clock function returning Unix time in milliseconds. Defaults to Date.now. */
  clock?: () => number;
}

export interface GenerateAsyncOptions {
  /** Cancels the wait for the clock to advance. */
  signal?: AbortSignal;
  /**
   * Maximum real time to wait, in milliseconds. Defaults to
   * DEFAULT_ASYNC_MAX_WAIT_MS. Use Infinity to wait indefinitely.
   */
  maxWaitMs?: number;
}

const CLOCK_POLL_MS = 1;

function createAbortError(): AbortError {
  return new AbortError();
}

function monotonicNowMs(): number {
  if (
    typeof performance !== "undefined" &&
    typeof performance.now === "function"
  ) {
    return performance.now();
  }
  return Date.now();
}

function validateAbortSignal(signal: AbortSignal): void {
  const candidate = signal as unknown;
  if (
    typeof candidate !== "object" ||
    candidate === null ||
    typeof (candidate as AbortSignal).aborted !== "boolean" ||
    typeof (candidate as AbortSignal).addEventListener !== "function" ||
    typeof (candidate as AbortSignal).removeEventListener !== "function"
  ) {
    throw new IdentifierValidationError(
      "The signal option must be an AbortSignal",
    );
  }
}

function throwIfAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

function waitForTimer(
  ms: number,
  signal: AbortSignal | undefined,
): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError());
      return;
    }

    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let onAbort: (() => void) | undefined;

    const cleanup = (): void => {
      if (timer !== undefined) {
        clearTimeout(timer);
        timer = undefined;
      }
      if (onAbort !== undefined) {
        signal?.removeEventListener("abort", onAbort);
        onAbort = undefined;
      }
    };

    const finish = (error?: Error): void => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      if (error === undefined) {
        resolve();
      } else {
        reject(error);
      }
    };

    onAbort = (): void => {
      finish(createAbortError());
    };

    timer = setTimeout(
      () => {
        finish();
      },
      Math.max(0, ms),
    );
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export class Sixtytwoflake {
  private readonly machineId: number;
  private readonly offsetMs: number;
  private readonly clock: () => number;
  private lastTimestampMs: number | undefined;
  private lastSequence = 0;

  constructor(options: SixtytwoflakeOptions = {}) {
    if (options === null || typeof options !== "object") {
      throw new IdentifierValidationError("Options must be an object");
    }

    const machineId =
      options.mid === undefined ? DEFAULT_MACHINE_ID : options.mid;
    const offsetMs =
      options.offset === undefined ? DEFAULT_OFFSET_MS : options.offset;
    const clock =
      options.clock === undefined ? () => Date.now() : options.clock;

    validateMachineId(machineId);
    validateOffsetMs(offsetMs);
    if (typeof clock !== "function") {
      throw new IdentifierValidationError(
        "The clock option must be a function",
      );
    }

    this.machineId = machineId;
    this.offsetMs = offsetMs;
    this.clock = clock;
  }

  private readTimestamp(): number {
    const timestampMs = this.clock();
    validateTimestampMs(timestampMs, this.offsetMs);
    return timestampMs;
  }

  private nextIdentifier(timestampMs: number): string {
    const elapsedMs = timestampToElapsedMs(timestampMs, this.offsetMs);

    if (this.lastTimestampMs !== undefined) {
      if (timestampMs < this.lastTimestampMs) {
        throw new ClockRegressionError(this.lastTimestampMs, timestampMs);
      }
      if (timestampMs === this.lastTimestampMs) {
        if (this.lastSequence >= MAX_SEQUENCE) {
          throw new SequenceExhaustedError(timestampMs);
        }
        const sequence = this.lastSequence + 1;
        const identifier = encodeIdentifier({
          elapsedMs,
          machineId: this.machineId,
          sequence,
        });
        this.lastSequence = sequence;
        return identifier;
      }
    }

    const identifier = encodeIdentifier({
      elapsedMs,
      machineId: this.machineId,
      sequence: 0,
    });
    this.lastTimestampMs = timestampMs;
    this.lastSequence = 0;
    return identifier;
  }

  generate(): string {
    return this.nextIdentifier(this.readTimestamp());
  }

  async generateAsync(options: GenerateAsyncOptions = {}): Promise<string> {
    if (options === null || typeof options !== "object") {
      throw new IdentifierValidationError("Async options must be an object");
    }

    const { signal, maxWaitMs } = options;
    if (signal !== undefined) {
      validateAbortSignal(signal);
    }

    const effectiveMaxWaitMs =
      maxWaitMs === undefined ? DEFAULT_ASYNC_MAX_WAIT_MS : maxWaitMs;
    if (
      effectiveMaxWaitMs !== Infinity &&
      (typeof effectiveMaxWaitMs !== "number" ||
        !Number.isFinite(effectiveMaxWaitMs) ||
        effectiveMaxWaitMs < 0)
    ) {
      throw new IdentifierValidationError(
        "maxWaitMs must be a non-negative finite number or Infinity",
      );
    }
    throwIfAborted(signal);

    try {
      return this.generate();
    } catch (error) {
      if (!(error instanceof SequenceExhaustedError)) {
        throw error;
      }
    }

    const startedAtMs = monotonicNowMs();
    for (;;) {
      throwIfAborted(signal);
      const lastTimestampMs = this.lastTimestampMs;
      if (lastTimestampMs === undefined) {
        throw new SixtytwoflakeError(
          "Cannot wait for clock advancement before any identifier was generated",
        );
      }

      let waitMs = CLOCK_POLL_MS;
      if (effectiveMaxWaitMs !== Infinity) {
        const elapsedWaitMs = monotonicNowMs() - startedAtMs;
        const remainingMs = effectiveMaxWaitMs - elapsedWaitMs;
        if (remainingMs <= 0) {
          throw new ClockStalledError(lastTimestampMs, effectiveMaxWaitMs);
        }
        waitMs = Math.min(waitMs, remainingMs);
      }

      await waitForTimer(waitMs, signal);
      try {
        return this.generate();
      } catch (error) {
        if (error instanceof SequenceExhaustedError) {
          continue;
        }
        throw error;
      }
    }
  }
}
