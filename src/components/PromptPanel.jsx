import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Clock3,
  LayoutPanelTop,
  MessageSquareText,
  Pencil,
  Plus,
  RotateCcw,
  ShoppingBag,
  Sparkles,
  Square,
  Star,
  Trash2,
} from 'lucide-react';
import { useAppContext } from '../hooks/useAppContext';

const TEMPLATES = [
  { id: 'settings', label: '设置页面', icon: LayoutPanelTop, prompt: '移动端设置页原型，有夜间模式开关、通知开关、清理缓存按钮（点一下要有按下的感觉）' },
  { id: 'countdown', label: '倒计时', icon: Clock3, prompt: '一个精美的倒计时组件，显示 天:时:分:秒，数字要有动效' },
  { id: 'rating', label: '评分组件', icon: Star, prompt: '五星评分组件，点击星星高亮，支持半星' },
  { id: 'card', label: '商品卡片', icon: ShoppingBag, prompt: '移动端商品卡片，包含图片、标题、价格、加入购物车按钮' },
];

function formatTime(value) {
  if (!value) return '';
  return new Date(value).toLocaleTimeString('zh-CN', {
    hour: '2-digit',
    minute: '2-digit',
  });
}

function PromptPanel({ onGenerate, isLoading, onCancel, onRetry }) {
  const [input, setInput] = useState('');
  const [selectedTemplate, setSelectedTemplate] = useState(null);
  const {
    sessions,
    activeSession,
    activeSessionId,
    isSessionsLoading,
    sessionError,
    activateSession,
    createSession,
    renameSession,
    deleteSession,
    restoreVersion,
  } = useAppContext();
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);

  const sessionBusy = isLoading || ['running', 'awaiting_commit'].includes(
    activeSession?.active_generation?.status,
  );

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [activeSession?.messages]);

  const handleTemplateClick = (template) => {
    setSelectedTemplate(template.id);
    setInput(template.prompt);
    textareaRef.current?.focus();
  };

  const handleSubmit = async (event) => {
    event?.preventDefault();
    if (!input.trim() || sessionBusy) return;
    const userMessage = input.trim();
    setInput('');
    setSelectedTemplate(null);
    const result = await onGenerate(userMessage);
    if (result?.needsSettings) setInput((current) => current || userMessage);
  };

  const handleKeyDown = (event) => {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      handleSubmit();
    }
  };

  const handleRename = async (event, session) => {
    event.stopPropagation();
    const title = window.prompt('给会话起个名字', session.title);
    if (title?.trim()) await renameSession(session.id, title.trim());
  };

  const handleDelete = async (event, session) => {
    event.stopPropagation();
    if (!window.confirm(`删除“${session.title}”及其全部记录？`)) return;
    try {
      await deleteSession(session.id);
    } catch (error) {
      window.alert(error.message);
    }
  };

  const handleRestore = async (message) => {
    if (!window.confirm('恢复这个版本？当前版本会保留在历史中。')) return;
    try {
      await restoreVersion(message.id);
    } catch (error) {
      window.alert(error.message);
    }
  };

  return (
    <div className="prompt-panel">
      <div className="session-section">
        <div className="section-label">
          <span>会话</span>
          <button
            type="button"
            className="icon-button session-add"
            title="新建会话"
            aria-label="新建会话"
            onClick={() => createSession()}
          >
            <Plus size={15} />
          </button>
        </div>
        <div className="session-list">
          {isSessionsLoading && <div className="session-placeholder">正在加载会话…</div>}
          {!isSessionsLoading && sessions.map((session) => (
            <button
              type="button"
              key={session.id}
              className={`session-item ${session.id === activeSessionId ? 'active' : ''}`}
              onClick={() => activateSession(session.id)}
            >
              <span className="session-item-main">
                <span className="session-item-title">{session.title}</span>
                <span className="session-item-meta">
                  {session.message_count || 0} 条记录 · {formatTime(session.updated_at)}
                </span>
              </span>
              <span className="session-item-actions">
                <span
                  role="button"
                  tabIndex={0}
                  className="icon-button"
                  title="重命名"
                  aria-label={`重命名 ${session.title}`}
                  onClick={(event) => handleRename(event, session)}
                  onKeyDown={(event) => event.key === 'Enter' && handleRename(event, session)}
                >
                  <Pencil size={13} />
                </span>
                <span
                  role="button"
                  tabIndex={0}
                  className="icon-button danger"
                  title="删除"
                  aria-label={`删除 ${session.title}`}
                  onClick={(event) => handleDelete(event, session)}
                  onKeyDown={(event) => event.key === 'Enter' && handleDelete(event, session)}
                >
                  <Trash2 size={13} />
                </span>
              </span>
            </button>
          ))}
        </div>
        {sessionError && <div className="session-error">{sessionError}</div>}
      </div>

      <div className="template-section">
        <div className="section-label"><span>试试这些灵感</span><span>EXPLORE</span></div>
        <div className="template-grid">
          {TEMPLATES.map((template) => (
            <button
              key={template.id}
              type="button"
              onClick={() => handleTemplateClick(template)}
              disabled={sessionBusy}
              className={`template-button ${selectedTemplate === template.id ? 'is-selected' : ''}`}
            >
              <span className={`template-icon template-${template.id}`}><template.icon size={16} /></span>
              <span>{template.label}</span>
              <span className="template-arrow">↗</span>
            </button>
          ))}
        </div>
      </div>

      <div className="conversation">
        <div className="section-label">
          <span>创作记录</span>
          <span>{String(activeSession?.messages?.length || 0).padStart(2, '0')}</span>
        </div>
        <div className="message-list">
          {!activeSession?.messages?.length ? (
            <div className="history-empty">
              <span className="history-empty-icon"><MessageSquareText size={17} /></span>
              <span>你的创作想法会出现在这里</span>
            </div>
          ) : activeSession.messages.map((message) => (
            <div className={`message message-${message.status}`} key={message.id}>
              <span className="message-avatar">
                {message.role === 'user' ? '你' : message.role === 'system' ? '↺' : 'Q'}
              </span>
              <div className="message-content">
                <div className="message-meta">
                  <span>{message.role === 'user' ? '你的描述' : message.role === 'system' ? '版本记录' : 'QuickWidget'}</span>
                  <span>{message.status === 'running' ? '生成中' : message.status === 'awaiting_commit' ? '待确认' : formatTime(message.created_at)}</span>
                </div>
                <p>{message.error_message || message.content}</p>
                {message.code && message.status === 'completed' && (
                  <div className="message-actions">
                    <span>版本 {message.base_version == null ? '当前' : message.base_version + 1}</span>
                    {message.id !== activeSession.current_message_id && (
                      <button type="button" className="message-action-button" onClick={() => handleRestore(message)}>
                        <RotateCcw size={12} /> 恢复
                      </button>
                    )}
                  </div>
                )}
                {['failed', 'cancelled', 'interrupted'].includes(message.status) && (
                  <button type="button" className="message-action-button" onClick={() => onRetry(message)} disabled={sessionBusy}>
                    <RotateCcw size={12} /> 重试
                  </button>
                )}
              </div>
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>
      </div>

      <form onSubmit={handleSubmit} className="composer-area">
        <label className="composer-label" htmlFor="prompt-input">描述你的想法 <span>YOUR PROMPT</span></label>
        <div className="composer">
          <textarea
            id="prompt-input"
            ref={textareaRef}
            value={input}
            onChange={(event) => { setInput(event.target.value); setSelectedTemplate(null); }}
            onKeyDown={handleKeyDown}
            placeholder="例如：一个简洁的番茄钟，带有开始和暂停按钮..."
            rows={4}
            disabled={sessionBusy}
          />
          <div className="composer-bottom">
            <span>{input.length} 字符 · v{activeSession?.version || 0}</span>
            {sessionBusy ? (
              <button className="generate-button cancel-button" type="button" onClick={onCancel}>
                <Square size={13} fill="currentColor" /> 停止生成
              </button>
            ) : (
              <button className="generate-button" type="submit" disabled={!input.trim() || !activeSession}>
                生成组件 <ArrowUp size={16} />
              </button>
            )}
          </div>
        </div>
        <div className="composer-note"><span>灵感不必完美，先试试看</span><Sparkles size={13} /></div>
      </form>
    </div>
  );
}

export default PromptPanel;
