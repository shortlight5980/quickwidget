import DOMPurify from 'dompurify';

/**
 * 对模型返回的 HTML 做纵深防御清洗。
 *
 * MVP 需要保留组件内部 JavaScript，因此只在沙盒 iframe 内允许
 * script 标签；事件属性、嵌套 iframe、插件对象等高风险入口仍由
 * DOMPurify 移除。iframe 本身不授予 allow-same-origin，不能访问主窗口。
 */
export function sanitizeHtml(dirty) {
  if (!dirty) return '';

  if (!dirty.includes('<') || !dirty.includes('>')) {
    return '';
  }

  return DOMPurify.sanitize(dirty, {
    ADD_TAGS: ['script'],
    FORBID_TAGS: ['iframe', 'object', 'embed', 'base'],
    FORBID_ATTR: [
      'srcdoc',
      'onerror',
      'onload',
      'onclick',
      'onauxclick',
      'onbeforeinput',
      'onbeforetoggle',
      'onblur',
      'onchange',
      'oncontextmenu',
      'onfocus',
      'oninput',
      'onkeydown',
      'onkeypress',
      'onkeyup',
      'onmousedown',
      'onmouseenter',
      'onmouseleave',
      'onmousemove',
      'onmouseout',
      'onmouseover',
      'onmouseup',
      'onsubmit',
    ],
    ALLOW_UNKNOWN_PROTOCOLS: false,
  });
}
