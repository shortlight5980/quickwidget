import { useState, useRef, useEffect } from 'react';
import { useAppContext } from '../hooks/useAppContext';

// 预设模板
const TEMPLATES = [
  { id: 'settings', label: '移动端设置页', prompt: '移动端设置页原型，有夜间模式开关、通知开关、清理缓存按钮（点一下要有按下的感觉）' },
  { id: 'countdown', label: '倒计时组件', prompt: '一个精美的倒计时组件，显示 天:时:分:秒，数字要有动效' },
  { id: 'rating', label: '评分组件', prompt: '五星评分组件，点击星星高亮，支持半星' },
  { id: 'card', label: '商品卡片', prompt: '移动端商品卡片，包含图片、标题、价格、加入购物车按钮' },
];

function PromptPanel({ onGenerate, isLoading }) {
  const [input, setInput] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const { messages, addUserMessage } = useAppContext();
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  // 自动滚动到底部
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleTemplateClick = (template) => {
    setSelectedTemplate(template.id);
    setInput(template.prompt);
  };

  const handleSubmit = async (e) => {
    e?.preventDefault();
    if (!input.trim() || isLoading) return;

    const userMessage = input.trim();
    addUserMessage(userMessage);
    setInput('');
    setSelectedTemplate(null);

    // 调用生成
    await onGenerate(userMessage);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="h-full flex flex-col bg-white border-r border-gray-200">
      {/* 标题栏 */}
      <div className="px-4 py-3 border-b border-gray-100 flex-shrink-0">
        <h2 className="font-semibold text-gray-800">Prompt Studio</h2>
        <p className="text-xs text-gray-500 mt-0.5">描述你想要的前端组件</p>
      </div>

      {/* 模板快捷选择 */}
      <div className="px-4 py-2 border-b border-gray-100 flex-shrink-0">
        <div className="flex flex-wrap gap-1.5">
          {TEMPLATES.map(t => (
            <button
              key={t.id}
              onClick={() => handleTemplateClick(t)}
              className={`px-2 py-1 text-xs rounded-full transition-colors ${
                selectedTemplate === t.id
                  ? 'bg-blue-500 text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* 对话消息区域 */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <div className="text-center text-gray-400 text-sm mt-20">
            <p className="mb-2">✨ 开始描述你想要的前端组件</p>
            <p className="text-xs">或点击上方快捷模板</p>
          </div>
        )}

        {messages.map((msg, idx) => (
          <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 ${
                msg.role === 'user'
                  ? 'bg-blue-500 text-white rounded-br-md'
                  : 'bg-gray-100 text-gray-800 rounded-bl-md'
              }`}
            >
              {msg.role === 'user' ? (
                <p className="text-sm whitespace-pre-wrap">{msg.content}</p>
              ) : (
                <div>
                  <p className="text-sm text-gray-600 mb-2">正在生成组件...</p>
                  {isLoading && msg === messages[messages.length - 1] ? (
                    <div className="flex items-center gap-1">
                      <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{animationDelay: '0ms'}} />
                      <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{animationDelay: '150ms'}} />
                      <span className="w-1.5 h-1.5 bg-gray-400 rounded-full animate-bounce" style={{animationDelay: '300ms'}} />
                    </div>
                  ) : msg.content ? (
                    <div className="border-t border-gray-200 pt-2 mt-2">
                      <p className="text-xs text-green-600">✓ 组件已生成，请在右侧预览</p>
                    </div>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* 输入区域 */}
      <form onSubmit={handleSubmit} className="p-4 border-t border-gray-100 flex-shrink-0">
        <div className="flex gap-2">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="描述你的组件需求... (Enter 发送，Shift+Enter 换行)"
            className="flex-1 p-3 text-sm border border-gray-200 rounded-xl resize-none
                       focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent
                       placeholder:text-gray-400"
            rows={2}
            disabled={isLoading}
          />
        </div>
        <div className="mt-2 flex items-center justify-between">
          <span className="text-xs text-gray-400">{input.length} 字符</span>
          <button
            type="submit"
            disabled={!input.trim() || isLoading}
            className="px-4 py-2 bg-blue-500 text-white text-sm font-medium rounded-lg
                       hover:bg-blue-600 disabled:bg-gray-300 disabled:cursor-not-allowed
                       transition-colors flex items-center gap-2"
          >
            {isLoading ? (
              <>
                <span className="animate-spin">⏳</span>
                生成中
              </>
            ) : (
              <>
                <span>🚀</span>
                生成
              </>
            )}
          </button>
        </div>
      </form>
    </div>
  );
}

export default PromptPanel;
