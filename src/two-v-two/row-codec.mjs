export function encodeRows(rows, names) {
  const bytes = [];
  const put = (value) => {
    if (!Number.isInteger(value) || value < 0 || value > 0xffffffff)
      throw new Error("胜率表数值超出范围");
    while (value > 127) {
      bytes.push((value & 127) | 128);
      value >>>= 7;
    }
    bytes.push(value);
  };
  let previous = 0;
  for (const [order, odd, even, wins, total] of rows) {
    const key = (order * names + odd) * names + even;
    put(key - previous);
    put(wins);
    put(total - wins);
    previous = key;
  }
  return Uint8Array.from(bytes);
}

export function decodeRows(bytes, names, count) {
  let offset = 0;
  function read() {
    let value = 0;
    for (let shift = 0; shift <= 28; shift += 7) {
      const byte = bytes[offset++];
      if (byte === undefined || (shift === 28 && byte > 15))
        throw new Error("胜率表压缩数据损坏");
      value += (byte & 127) * 2 ** shift;
      if (byte < 128) return value;
    }
  }
  let key = 0;
  const rows = [];
  for (let row = 0; row < count; row++) {
    key += read();
    const wins = read();
    const total = wins + read();
    const pair = Math.floor(key / names);
    rows.push([Math.floor(pair / names), pair % names, key % names, wins, total]);
  }
  if (offset !== bytes.length) throw new Error("胜率表行数与压缩数据不符");
  return rows;
}
