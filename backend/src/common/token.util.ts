/** 粗略 token 估算：中文 ≈ 1 字/token，英文 ≈ 4 字符/token */
export function estimateTokens(text: string): number {
  let cjk = 0;
  for (const ch of text) {
    if (/[\u4e00-\u9fff\u3000-\u30ff]/.test(ch)) cjk++;
  }
  const ascii = text.length - cjk;
  return cjk + Math.ceil(ascii / 4);
}
