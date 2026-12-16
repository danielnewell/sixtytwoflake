// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import {
  MACHINE_ID_SHIFT,
  MAX_IDENTIFIER_VALUE,
  TIMESTAMP_SHIFT,
} from "./constants.js";
import { decodeBase62, encodeBase62 } from "./codec.js";
import { IdentifierValidationError } from "./errors.js";
import {
  validateElapsedMs,
  validateMachineId,
  validateSequence,
} from "./validation.js";

export interface IdentifierComponents {
  readonly elapsedMs: number;
  readonly machineId: number;
  readonly sequence: number;
}

export function composeIdentifier(components: IdentifierComponents): bigint {
  if (components === null || typeof components !== "object") {
    throw new IdentifierValidationError(
      "Identifier components must be an object",
    );
  }

  const { elapsedMs, machineId, sequence } = components;
  validateElapsedMs(elapsedMs);
  validateMachineId(machineId);
  validateSequence(sequence);

  return (
    (BigInt(elapsedMs) << BigInt(TIMESTAMP_SHIFT)) |
    (BigInt(machineId) << BigInt(MACHINE_ID_SHIFT)) |
    BigInt(sequence)
  );
}

export function encodeIdentifier(components: IdentifierComponents): string {
  return encodeBase62(composeIdentifier(components));
}

export function decomposeIdentifierValue(value: bigint): IdentifierComponents {
  if (typeof value !== "bigint") {
    throw new IdentifierValidationError("Identifier value must be a bigint");
  }
  if (value < 0n || value > MAX_IDENTIFIER_VALUE) {
    throw new IdentifierValidationError(
      `Identifier value must be from 0 to ${MAX_IDENTIFIER_VALUE}`,
    );
  }

  return {
    elapsedMs: Number(value >> BigInt(TIMESTAMP_SHIFT)),
    machineId: Number((value >> BigInt(MACHINE_ID_SHIFT)) & 0x3ffn),
    sequence: Number(value & 0xfffn),
  };
}

export function decodeIdentifier(identifier: string): IdentifierComponents {
  return decomposeIdentifierValue(decodeBase62(identifier));
}

export const decomposeIdentifier = decodeIdentifier;

export function parseIdentifier(identifier: string): bigint {
  return decodeBase62(identifier);
}

export function isValidIdentifier(identifier: string): boolean {
  try {
    decodeBase62(identifier);
    return true;
  } catch {
    return false;
  }
}
