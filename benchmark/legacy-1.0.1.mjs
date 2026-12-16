// Benchmark-only reference for sixtytwoflake 1.0.1 behavior.
// This file is not part of the published package.
// The wrapper and Snowflake bit/sequence logic match version 1.0.1.
// Adapted from sixtytwoflake 1.0.1 (MPL-2.0) and snowflake-id 1.1.0
// (MIT, Dustin Rouillard). Decimal conversion uses BigInt for output
// equivalence with the legacy hex2dec helper.

const BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

export function legacyToBase62(value) {
  let num = BigInt(value);
  if (num === 0n) return "0";
  let out = "";
  while (num > 0n) {
    out = BASE62[Number(num % 62n)] + out;
    num /= 62n;
  }
  return out;
}

export function legacyEncodeIdentifier({ elapsedMs, machineId, sequence }) {
  const bTime = elapsedMs.toString(2);
  const bSeq = sequence.toString(2).padStart(12, "0");
  const bMid = machineId.toString(2).padStart(10, "0");
  const binary = bTime + bMid + bSeq;
  const decimal = BigInt(`0b${binary}`).toString();
  return legacyToBase62(decimal);
}

export class LegacySixtytwoflake {
  constructor({ mid = 1, offset = 0, clock = () => Date.now() } = {}) {
    this.mid = (mid || 1) % 1023;
    this.offset = offset || 0;
    this.clock = clock;
    this.seq = 0;
    this.lastTime = 0;
  }

  generate() {
    const time = this.clock();
    const bTime = (time - this.offset).toString(2);

    if (this.lastTime == time) {
      this.seq++;
      if (this.seq > 4095) {
        this.seq = 0;
        while (this.clock() <= time) continue;
      }
    } else {
      this.seq = 0;
    }

    this.lastTime = time;

    let bSeq = this.seq.toString(2);
    let bMid = this.mid.toString(2);
    while (bSeq.length < 12) bSeq = "0" + bSeq;
    while (bMid.length < 10) bMid = "0" + bMid;

    const binary = bTime + bMid + bSeq;
    const decimal = BigInt(`0b${binary}`).toString();
    return legacyToBase62(decimal);
  }
}
