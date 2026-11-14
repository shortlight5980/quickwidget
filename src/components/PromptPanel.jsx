import { useEffect, useRef, useState } from 'react';
import { ArrowUp, Clock3, LayoutPanelTop, MessageSquareText, ShoppingBag, Sparkles, Square, Star } from 'lucide-react';
import { useAppContext } from '../hooks/useAppContext';

const TEMPLATES = [
  { id: 'settings', label: '设置页面', icon: LayoutPanelTop, prompt: '移动端设置页原型，有夜间模式开关、通知开关、清理缓存按钮（点一下要有按下的感觉）' },
  { id: 'countdown', label: '倒计时', icon: Clock3, prompt: '一个精美的倒计时组件，显示 天:时:分:秒，数字要有动效' },
  { id: 'rating', label: '评分组件', icon: Star, prompt: '五星评分组件，点击星星高亮，支持半星' },
  { id: 'card', label: '商品卡片', icon: ShoppingBag, prompt: '移动端商品卡片，包含图片、标题、价格、加入购物车按钮' },
];

function PromptPanel({ onGenerate, isLoading, onCancel }) {
  const [input, setInput] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const { messages, addUserMessage } = useAppContext();
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages]);

  const handleTemplateClick = (template) => {
    setSelectedTemplate(template.id);
    setInput(template.prompt);
    textareaRef.current?.focus();
  };

  const handleSubmit = async (event) => {
    event?.preventDefault();
    if (!input.trim() || isLoading) return;
    const userMessage = input.trim();
    addUserMessage(userMessage);
    setInput('');
    setSelectedTemplate(null);
    await onGenerate(userMessage);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div className="prompt-panel">
      <div className="panel-heading">
        <div className="eyebrow"><Sparkles size={14} /> CREATE SOMETHING</div>
        <h1>从一个想法开始<span>.</span></h1>
        <p>描述你想要的组件，让想法快速成形。</p>
      </div>
      <div className="template-section">
        <div className="section-label"><span>试试这些灵感</span><span>EXPLORE</span></div>
        <div className="template-grid">
          {TEMPLATES.map((template) => (
            <button key={template.id} type="button" onClick={() => handleTemplateClick(template)} disabled={isLoading} className={`template-button ${selectedTemplate === template.id ? 'is-selected' : ''}`}>
              <span className={`template-icon template-${template.id}`}><template.icon size={16} /></span>
              <span>{template.label}</span>
              <span className="template-arrow">↗</span>
            </button>
          ))}
        </div>
      </div>
      <div className="conversation">
        <div className="section-label"><span>创作记录</span><span>{String(messages.length).padStart(2, '0')}</span></div>
        <div className="message-list">
          {messages.length === 0 ? (
            <div className="history-empty"><span className="history-empty-icon"><MessageSquareText size={17} /></span><span>你的创作想法会出现在这里</span></div>
          ) : messages.map((message, index) => (
            <div className="message" key={index}>
              <span className="message-avatar">{message.role === 'user' ? '你' : 'Q'}</span>
              <div className="message-content"><div className="message-meta">{message.role === 'user' ? '你的描述' : 'QuickWidget'}</div><p>{message.content}</p></div>
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>
      </div>
      <form onSubmit={handleSubmit} className="composer-area">
        <label className="composer-label" htmlFor="prompt-input">描述你的想法 <span>YOUR PROMPT</span></label>
        <div className="composer">
          <textarea id="prompt-input" ref={textareaRef} value={input} onChange={(event) => { setInput(event.target.value); setSelectedTemplate(null); }} onKeyDown={handleKeyDown} placeholder="例如：一个简洁的番茄钟，带有开始和暂停按钮..." rows={4} disabled={isLoading} />
          <div className="composer-bottom">
            <span>{input.length} 字符</span>
            {isLoading ? (
              <button className="generate-button cancel-button" type="button" onClick={onCancel}><Square size={13} fill="currentColor" /> 停止生成</button>
            ) : (
              <button className="generate-button" type="submit" disabled={!input.trim()}>生成组件 <ArrowUp size={16} /></button>
            )}
          </div>
        </div>
        <div className="composer-note"><span>灵感不必完美，先试试看</span><Sparkles size={13} /></div>
      </form>
    </div>
  );
}

export default PromptPanel;
