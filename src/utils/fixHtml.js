/**
 * 补全缺失的闭合标签，修复截断的 HTML
 */
export function fixHtml(html) {
  // 基础 CSS Reset（确保组件样式不污染）
  const baseStyles = `
    <style data-quickwidget-reset>
      *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
      html { font-size: 16px; }
      body {
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto,
          "Helvetica Neue", Arial, sans-serif;
        -webkit-font-smoothing: antialiased;
        background: #f8fafc;
        min-height: 100vh;
      }
    </style>
  `;

  let result = html.trim();

  // 把基础样式放入 head，避免生成一个位于 body 之前的孤立 style 节点。
  if (!result.includes('data-quickwidget-reset')) {
    if (/<\/head>/i.test(result)) {
      result = result.replace(/<\/head>/i, `${baseStyles}</head>`);
    } else if (/<html\b/i.test(result) && /<body\b/i.test(result)) {
      result = result.replace(/<body\b/i, `<head>${baseStyles}</head><body`);
    } else {
      result = `${baseStyles}\n${result}`;
    }
  }

  // 尽量按文档顺序补全缺失的闭合标签。
  if (!/<\/body>/i.test(result)) {
    if (/<\/html>/i.test(result)) {
      result = result.replace(/<\/html>/i, '</body>\n</html>');
    } else {
      result += '\n</body>';
    }
  }

  if (!/<\/html>/i.test(result)) {
    result += '\n</html>';
  }

  return result;
}
