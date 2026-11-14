/**
 * Match every edit against the same committed snapshot before changing anything.
 * This prevents a partial or ambiguous model response from changing the preview.
 */
export function applyCodeEdits(baseCode, rawOutput) {
  if (typeof baseCode !== 'string' || !baseCode) {
    throw new Error('缺少用于修改的当前代码');
  }

  const text = rawOutput.trim();
  const fence = text.match(/^```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*$/i);
  let patch;
  try {
    patch = JSON.parse(fence ? fence[1] : text);
  } catch {
    throw new Error('模型返回的修改补丁不是有效的 JSON，请重试');
  }

  if (!patch || !Array.isArray(patch.edits) || patch.edits.length === 0 || patch.edits.length > 100) {
    throw new Error('修改补丁必须包含 1 到 100 处修改，请重试');
  }

  const edits = patch.edits.map((edit, index) => {
    if (!edit || typeof edit.search !== 'string' || !edit.search || typeof edit.replace !== 'string') {
      throw new Error(`第 ${index + 1} 处修改缺少有效的原文或替换内容`);
    }
    const start = baseCode.indexOf(edit.search);
    if (start < 0) throw new Error(`第 ${index + 1} 处修改未匹配当前代码，请重试`);
    if (baseCode.indexOf(edit.search, start + 1) !== -1) {
      throw new Error(`第 ${index + 1} 处修改匹配多处代码，请重试`);
    }
    return { start, end: start + edit.search.length, replacement: edit.replace };
  }).sort((a, b) => a.start - b.start);

  for (let index = 1; index < edits.length; index += 1) {
    if (edits[index].start < edits[index - 1].end) {
      throw new Error('修改片段互相重叠，请重试');
    }
  }

  let result = baseCode;
  for (let index = edits.length - 1; index >= 0; index -= 1) {
    const edit = edits[index];
    result = result.slice(0, edit.start) + edit.replacement + result.slice(edit.end);
  }
  if (result === baseCode) throw new Error('修改补丁没有改变代码，请重试');
  return result;
}
