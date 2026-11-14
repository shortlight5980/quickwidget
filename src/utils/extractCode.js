/**
 * 从模型输出中提取 ```html...``` 代码块
 * 支持流式输出时不完整的代码块
 */
export function extractCodeBlock(rawText) {
  if (!rawText) return '';

  // 匹配完整的 ```html ... ``` 或 ``` ... ``` 格式
  const completePatterns = [
    /```html\s*([\s\S]*?)```/i,
    /```\s*([\s\S]*?)```/i,
  ];

  for (const pattern of completePatterns) {
    const match = rawText.match(pattern);
    if (match && match[1]?.trim()) {
      return match[1].trim();
    }
  }

  // 流式输出时：提取 ```html 之后的所有内容（即使没闭合）
  const htmlBlockMatch = rawText.match(/```html\s*\n?([\s\S]*)$/i);
  if (htmlBlockMatch) {
    return htmlBlockMatch[1].trim();
  }

  // ``` 之后的所有内容
  const blockMatch = rawText.match(/^```\s*\n?([\s\S]*)$/i);
  if (blockMatch && !rawText.match(/^```html/i)) {
    return blockMatch[1].trim();
  }

  // 如果没有任何代码块标记，假设整个输出就是代码
  return rawText.trim();
}

/**
 * 检查代码是否被截断（缺少基础闭合标签）
 */
export function isTruncated(html) {
  if (!html) return true;
  const lowerHtml = html.toLowerCase();
  const hasBodyClose = lowerHtml.includes('</body>');
  const hasHtmlClose = lowerHtml.includes('</html>');
  return !hasBodyClose || !hasHtmlClose;
}
