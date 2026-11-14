import { FileCode2 } from 'lucide-react';

function CodeOutput({ code }) {
  return (
    <div className="code-panel">
      {code ? <pre><code>{code}</code></pre> : (
        <div className="code-empty"><FileCode2 size={24} /><span>生成后可在这里查看代码</span></div>
      )}
    </div>
  );
}

export default CodeOutput;
