// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { MAX_ELAPSED_MS, MAX_MACHINE_ID, MAX_SEQUENCE } from "./constants.js";
import { IdentifierValidationError } from "./errors.js";

export function validateMachineId(machineId: number): void {
  if (
    typeof machineId !== "number" ||
    !Number.isInteger(machineId) ||
    machineId < 0 ||
    machineId > MAX_MACHINE_ID
  ) {
    throw new IdentifierValidationError(
      `Machine identifier must be an integer from 0 to ${MAX_MACHINE_ID}`,
    );
  }
}

export function validateSequence(sequence: number): void {
  if (
    typeof sequence !== "number" ||
    !Number.isInteger(sequence) ||
    sequence < 0 ||
    sequence > MAX_SEQUENCE
  ) {
    throw new IdentifierValidationError(
      `Sequence must be an integer from 0 to ${MAX_SEQUENCE}`,
    );
  }
}

export function validateElapsedMs(elapsedMs: number): void {
  if (
    typeof elapsedMs !== "number" ||
    !Number.isSafeInteger(elapsedMs) ||
    elapsedMs < 0 ||
    elapsedMs > MAX_ELAPSED_MS
  ) {
    throw new IdentifierValidationError(
      `Elapsed milliseconds must be an integer from 0 to ${MAX_ELAPSED_MS}`,
    );
  }
}

export function validateOffsetMs(offsetMs: number): void {
  if (typeof offsetMs !== "number" || !Number.isSafeInteger(offsetMs)) {
    throw new IdentifierValidationError(
      "Epoch offset must be a safe integer in milliseconds",
    );
  }
}

export function timestampToElapsedMs(
  timestampMs: number,
  offsetMs = 0,
): number {
  validateOffsetMs(offsetMs);
  if (typeof timestampMs !== "number" || !Number.isSafeInteger(timestampMs)) {
    throw new IdentifierValidationError(
      "Timestamp must be a safe integer in milliseconds",
    );
  }

  const elapsedMs = timestampMs - offsetMs;
  if (!Number.isSafeInteger(elapsedMs)) {
    throw new IdentifierValidationError(
      "Timestamp minus epoch offset is outside the safe integer range",
    );
  }
  validateElapsedMs(elapsedMs);
  return elapsedMs;
}

export function validateTimestampMs(timestampMs: number, offsetMs = 0): void {
  timestampToElapsedMs(timestampMs, offsetMs);
}

export function elapsedMsToTimestamp(elapsedMs: number, offsetMs = 0): number {
  validateOffsetMs(offsetMs);
  validateElapsedMs(elapsedMs);

  const timestampMs = elapsedMs + offsetMs;
  if (!Number.isSafeInteger(timestampMs)) {
    throw new IdentifierValidationError(
      "Elapsed milliseconds plus epoch offset is outside the safe integer range",
    );
  }
  return timestampMs;
}
