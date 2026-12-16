// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import {
  BASE62_ALPHABET,
  MAX_IDENTIFIER_LENGTH,
  MAX_IDENTIFIER_VALUE,
} from "./constants.js";
import { IdentifierValidationError } from "./errors.js";

export function encodeBase62(value: bigint): string {
  if (typeof value !== "bigint") {
    throw new IdentifierValidationError("Base62 value must be a bigint");
  }
  if (value < 0n || value > MAX_IDENTIFIER_VALUE) {
    throw new IdentifierValidationError(
      `Base62 value must be from 0 to ${MAX_IDENTIFIER_VALUE}`,
    );
  }
  if (value === 0n) {
    return "0";
  }

  let current = value;
  let encoded = "";
  while (current > 0n) {
    const digit = Number(current % 62n);
    encoded = BASE62_ALPHABET[digit]! + encoded;
    current /= 62n;
  }
  return encoded;
}

export function decodeBase62(value: string): bigint {
  if (typeof value !== "string" || value.length === 0) {
    throw new IdentifierValidationError(
      "Encoded identifier must be a non-empty string",
    );
  }
  if (value.length > MAX_IDENTIFIER_LENGTH) {
    throw new IdentifierValidationError(
      `Encoded identifier must contain at most ${MAX_IDENTIFIER_LENGTH} characters`,
    );
  }
  if (value.length > 1 && value[0] === "0") {
    throw new IdentifierValidationError(
      "Encoded identifier must not contain leading zero characters",
    );
  }

  let decoded = 0n;
  for (const character of value) {
    const digit = BASE62_ALPHABET.indexOf(character);
    if (digit === -1) {
      throw new IdentifierValidationError(
        `Encoded identifier contains a non-base62 character: ${JSON.stringify(character)}`,
      );
    }
    decoded = decoded * 62n + BigInt(digit);
  }

  if (decoded > MAX_IDENTIFIER_VALUE) {
    throw new IdentifierValidationError(
      `Encoded identifier exceeds the maximum value ${MAX_IDENTIFIER_VALUE}`,
    );
  }
  return decoded;
}
