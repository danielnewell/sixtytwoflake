// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

export {
  BASE62_ALPHABET,
  DEFAULT_ASYNC_MAX_WAIT_MS,
  DEFAULT_MACHINE_ID,
  DEFAULT_OFFSET_MS,
  MACHINE_ID_BITS,
  MACHINE_ID_SHIFT,
  MAX_ELAPSED_MS,
  MAX_IDENTIFIER_LENGTH,
  MAX_IDENTIFIER_VALUE,
  MAX_MACHINE_ID,
  MAX_SEQUENCE,
  SEQUENCE_BITS,
  SEQUENCE_SHIFT,
  TIMESTAMP_BITS,
  TIMESTAMP_SHIFT,
} from "./constants.js";

export {
  AbortError,
  ClockRegressionError,
  ClockStalledError,
  IdentifierValidationError,
  SequenceExhaustedError,
  SixtytwoflakeError,
} from "./errors.js";

export {
  elapsedMsToTimestamp,
  timestampToElapsedMs,
  validateElapsedMs,
  validateMachineId,
  validateOffsetMs,
  validateSequence,
  validateTimestampMs,
} from "./validation.js";

export { decodeBase62, encodeBase62 } from "./codec.js";

export {
  composeIdentifier,
  decodeIdentifier,
  decomposeIdentifier,
  decomposeIdentifierValue,
  encodeIdentifier,
  isValidIdentifier,
  parseIdentifier,
} from "./identifier.js";
export type { IdentifierComponents } from "./identifier.js";

export { Sixtytwoflake } from "./generator.js";
export type {
  GenerateAsyncOptions,
  SixtytwoflakeOptions,
} from "./generator.js";
