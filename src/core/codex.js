// 图鉴：记录发现了哪些动物。纯逻辑。

export function createCodex() {
  return { found: {} };
}

/** 记录一次发现。首次发现返回 true，重复返回 false。 */
export function discover(codex, id) {
  if (codex.found[id]) return false;
  codex.found[id] = true;
  return true;
}

export function count(codex) {
  return Object.keys(codex.found).length;
}

export function isComplete(codex, total) {
  return count(codex) >= total;
}

export function serialize(codex) {
  return JSON.stringify(codex.found);
}

/** 从存档字符串恢复；存档损坏或为空时返回一个空图鉴 */
export function deserialize(str) {
  try {
    const o = JSON.parse(str);
    if (o && typeof o === 'object' && !Array.isArray(o)) {
      const found = {};
      for (const [k, v] of Object.entries(o)) if (v === true) found[k] = true;
      return { found };
    }
  } catch { /* 存档坏了就当没有 */ }
  return createCodex();
}
