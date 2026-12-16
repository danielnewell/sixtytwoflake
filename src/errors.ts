// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

export class SixtytwoflakeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SixtytwoflakeError";
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class IdentifierValidationError extends SixtytwoflakeError {
  constructor(message: string) {
    super(message);
    this.name = "IdentifierValidationError";
  }
}

export class AbortError extends SixtytwoflakeError {
  constructor(message = "Identifier generation was aborted") {
    super(message);
    this.name = "AbortError";
  }
}

export class ClockRegressionError extends SixtytwoflakeError {
  readonly previousTimestampMs: number;
  readonly currentTimestampMs: number;

  constructor(previousTimestampMs: number, currentTimestampMs: number) {
    super(
      `Clock moved backwards from ${previousTimestampMs} to ${currentTimestampMs}; identifier generation refused`,
    );
    this.name = "ClockRegressionError";
    this.previousTimestampMs = previousTimestampMs;
    this.currentTimestampMs = currentTimestampMs;
  }
}

export class SequenceExhaustedError extends SixtytwoflakeError {
  readonly timestampMs: number;

  constructor(timestampMs: number) {
    super(
      `Sequence capacity exhausted for timestamp ${timestampMs}; clock must advance before generating another identifier`,
    );
    this.name = "SequenceExhaustedError";
    this.timestampMs = timestampMs;
  }
}

export class ClockStalledError extends SixtytwoflakeError {
  readonly lastTimestampMs: number;
  readonly maxWaitMs: number;

  constructor(lastTimestampMs: number, maxWaitMs: number) {
    super(
      `Clock did not advance within ${maxWaitMs} ms after sequence capacity was exhausted at timestamp ${lastTimestampMs}`,
    );
    this.name = "ClockStalledError";
    this.lastTimestampMs = lastTimestampMs;
    this.maxWaitMs = maxWaitMs;
  }
}
