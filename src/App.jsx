import { useState } from 'react';
import { AppProvider } from './context/AppContext';
import { useCodeGen } from './hooks/useCodeGen';
import PromptPanel from './components/PromptPanel';
import Viewport from './components/Viewport';
import CodeOutput from './components/CodeOutput';

function AppContent() {
  const [showCode, setShowCode] = useState(false);
  const { generatedCode, rawOutput, isLoading, error, status, generate, cancel } = useCodeGen();

  const handleGenerate = async (prompt) => {
    await generate(prompt);
  };

  return (
    <div className="h-screen flex flex-col bg-gray-50">
      {/* 顶部导航 */}
      <header className="h-14 px-4 flex items-center justify-between bg-white border-b border-gray-200 flex-shrink-0">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-gradient-to-br from-blue-500 to-purple-600 rounded-lg flex items-center justify-center">
            <span className="text-white font-bold text-sm">Q</span>
          </div>
          <div>
            <h1 className="font-semibold text-gray-900">QuickWidget</h1>
            <p className="text-xs text-gray-500">AI 即时组件生成器</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowCode(!showCode)}
            className={`px-3 py-1.5 text-xs rounded-md transition-colors ${
              showCode
                ? 'bg-blue-100 text-blue-700'
                : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
            }`}
          >
            {showCode ? '隐藏代码' : '查看代码'}
          </button>
        </div>
      </header>

      {/* 主内容区 */}
      <div className="flex-1 flex overflow-hidden">
        {/* 左侧：Prompt 输入 */}
        <div className="w-96 flex-shrink-0">
          <PromptPanel
            onGenerate={handleGenerate}
            isLoading={isLoading}
          />
        </div>

        {/* 中间：渲染预览 */}
        <div className="flex-1">
          <Viewport
            code={generatedCode}
            isLoading={isLoading}
            status={status}
            rawOutput={rawOutput}
            error={error}
          />
        </div>

        {/* 右侧：代码展示（可折叠） */}
        {showCode && (
          <div className="w-[500px] flex-shrink-0">
            <CodeOutput code={generatedCode} />
          </div>
        )}
      </div>

      {/* 底部状态栏 */}
      <footer className="h-8 px-4 flex items-center justify-between bg-white border-t border-gray-200 text-xs text-gray-500 flex-shrink-0">
        <div className="flex items-center gap-4">
          <span>🔒 沙盒渲染中</span>
          <span>🛡️ DOMPurify 清洗</span>
        </div>
        <div>
          {isLoading ? (
            <button
              onClick={cancel}
              className="text-red-500 hover:text-red-600"
            >
              取消生成
            </button>
          ) : (
            <span>v0.1 MVP</span>
          )}
        </div>
      </footer>
    </div>
  );
}

function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}

export default App;
