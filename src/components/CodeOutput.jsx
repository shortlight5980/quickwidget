import { useState } from 'react';
import { Check, Copy, FileCode2 } from 'lucide-react';

function CodeOutput({ code }) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);

  const handleCopy = async () => {
    if (!code) return;
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setCopyError(false);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopyError(true);
    }
  };

  return (
    <div className="code-panel">
      <div className="code-toolbar">
        <span><FileCode2 size={15} /> index.html</span>
        <button className="secondary-button" onClick={handleCopy} disabled={!code}>
          {copied ? <Check size={14} /> : <Copy size={14} />}
          {copied ? '已复制' : copyError ? '复制失败' : '复制代码'}
        </button>
      </div>
      {code ? <pre><code>{code}</code></pre> : (
        <div className="code-empty"><FileCode2 size={24} /><span>生成后可在这里查看代码</span></div>
      )}
    </div>
  );
}

export default CodeOutput;
