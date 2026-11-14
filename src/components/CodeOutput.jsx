import { useState } from 'react';

/**
 * CodeOutput - 代码展示与一键复制
 * 显示清洗后的完整代码，支持复制到剪贴板
 */
function CodeOutput({ code }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    if (!code) return;

    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('复制失败:', err);
    }
  };

  if (!code) return null;

  return (
    <div className="h-full flex flex-col bg-white border-t border-gray-200">
      {/* 工具栏 */}
      <div className="px-4 py-2 border-b border-gray-100 flex items-center justify-between">
        <h3 className="text-sm font-medium text-gray-700">生成的代码</h3>
        <button
          onClick={handleCopy}
          className="px-3 py-1 text-xs bg-gray-100 hover:bg-gray-200
                     text-gray-700 rounded-md transition-colors flex items-center gap-1"
        >
          {copied ? (
            <>
              <span>✓</span> 已复制
            </>
          ) : (
            <>
              <span>📋</span> 复制代码
            </>
          )}
        </button>
      </div>

      {/* 代码展示 */}
      <pre className="flex-1 overflow-auto p-4 text-xs bg-gray-50">
        <code className="text-gray-700 whitespace-pre-wrap break-all">
          {code}
        </code>
      </pre>
    </div>
  );
}

export default CodeOutput;
