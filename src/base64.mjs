// Standard Base64, padded or unpadded. Never call a Window method via a
// userscript proxy. Check the alphabet before decoding signed update data.
export function base64Bytes(text) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let end = text.length;
  while (end && text[end - 1] === "=") end--;
  const padding = text.length - end;
  if (end % 4 === 1 || padding > 2 || (padding && text.length % 4))
    throw new Error("Base64 长度无效");
  const result = new Uint8Array(Math.floor(end * 3 / 4));
  let bits = 0, value = 0, offset = 0;
  for (let i = 0; i < end; i++) {
    const digit = alphabet.indexOf(text[i]);
    if (digit < 0) throw new Error("Base64 字符无效");
    value = (value << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      result[offset++] = value >>> bits;
    }
  }
  return result;
}
