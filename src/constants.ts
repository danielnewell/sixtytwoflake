// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

export const BASE62_ALPHABET =
  "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

export const TIMESTAMP_BITS = 41;
export const MACHINE_ID_BITS = 10;
export const SEQUENCE_BITS = 12;

export const SEQUENCE_SHIFT = 0;
export const MACHINE_ID_SHIFT = SEQUENCE_BITS;
export const TIMESTAMP_SHIFT = SEQUENCE_BITS + MACHINE_ID_BITS;

export const MAX_ELAPSED_MS = 2 ** TIMESTAMP_BITS - 1;
export const MAX_MACHINE_ID = 2 ** MACHINE_ID_BITS - 1;
export const MAX_SEQUENCE = 2 ** SEQUENCE_BITS - 1;

export const MAX_IDENTIFIER_VALUE = (1n << 63n) - 1n;
export const MAX_IDENTIFIER_LENGTH = 11;

export const DEFAULT_MACHINE_ID = 1;
export const DEFAULT_OFFSET_MS = 0;
export const DEFAULT_ASYNC_MAX_WAIT_MS = 1000;
