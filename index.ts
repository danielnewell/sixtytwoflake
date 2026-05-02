import pkg from "snowflake-id";

const Snowflake = (pkg as any).default || pkg;

export interface SixtytwoflakeOptions {
  mid?: number;
  offset?: number;
}

const BASE62 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";

function toBase62(value: string): string {
  let num = BigInt(value);

  if (num === 0n) return "0";

  let out = "";
  while (num > 0n) {
    out = BASE62[Number(num % 62n)] + out;
    num /= 62n;
  }
  return out;
}

export class Sixtytwoflake {
  private snowflake: any;

  constructor(options: SixtytwoflakeOptions = {}) {
    this.snowflake = new Snowflake({
      mid: options.mid ?? 1,
      offset: options.offset ?? 0,
    });
  }

  generate(): string {
    const id: string = this.snowflake.generate();
    return toBase62(id);
  }
}