import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, KeyRound, RotateCcw, Settings2, X } from 'lucide-react';

async function settingsRequest(options) {
  const response = await fetch('/api/settings', options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data?.error?.message || '无法保存设置，请检查输入后重试');
  return data;
}

export default function SettingsDialog({ onClose }) {
  const dialogRef = useRef(null);
  const [settings, setSettings] = useState(null);
  const [baseUrl, setBaseUrl] = useState('');
  const [model, setModel] = useState('');
  const [titleModel, setTitleModel] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [clearKey, setClearKey] = useState(false);
  const [showKey, setShowKey] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    let active = true;
    settingsRequest().then((data) => {
      if (!active) return;
      setSettings(data);
      setBaseUrl(data.base_url);
      setModel(data.model);
      setTitleModel(data.title_model);
    }).catch((caught) => {
      if (active) setError(caught.message);
    });
    return () => {
      active = false;
      dialog.close();
    };
  }, []);

  const handleSave = async (event) => {
    event.preventDefault();
    setError('');
    setIsSaving(true);
    try {
      const changes = {
        base_url: baseUrl.trim() || null,
        model: model.trim() || null,
        title_model: titleModel.trim() || null,
      };
      if (clearKey) changes.api_key = null;
      else if (apiKey.trim()) changes.api_key = apiKey.trim();
      await settingsRequest({
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(changes),
      });
      onClose();
    } catch (caught) {
      setError(caught.message);
    } finally {
      setIsSaving(false);
    }
  };

  const keyStatus = {
    settings: '已保存密钥',
    none: '尚未配置密钥',
  };

  return (
    <dialog ref={dialogRef} className="settings-dialog" onCancel={onClose} aria-labelledby="settings-title">
      <form onSubmit={handleSave}>
        <div className="settings-header">
          <div className="settings-title-group">
            <span className="settings-title-icon"><Settings2 size={19} /></span>
            <div>
              <h2 id="settings-title">模型设置</h2>
              <span>OpenAI 兼容接口</span>
            </div>
          </div>
          <button type="button" className="settings-close" onClick={onClose} aria-label="关闭设置" title="关闭设置">
            <X size={18} />
          </button>
        </div>

        <div className="settings-body">
          {settings ? (
            <>
              {!settings.configured && <div className="settings-error" role="status">请填写 Base URL、生成模型和 API Key 后开始生成。</div>}
              <div className="settings-field">
                <label htmlFor="settings-base-url">Base URL</label>
                <input
                  id="settings-base-url"
                  type="url"
                  value={baseUrl}
                  placeholder="https://api.example.com/v1"
                  onChange={(event) => setBaseUrl(event.target.value)}
                  autoComplete="off"
                />
              </div>
              <div className="settings-field">
                <label htmlFor="settings-model">生成模型</label>
                <input
                  id="settings-model"
                  value={model}
                  placeholder="输入生成模型名称"
                  onChange={(event) => setModel(event.target.value)}
                  autoComplete="off"
                />
              </div>
              <div className="settings-field">
                <label htmlFor="settings-title-model">取名模型（可选）</label>
                <input
                  id="settings-title-model"
                  value={titleModel}
                  placeholder="留空则不自动取名"
                  onChange={(event) => setTitleModel(event.target.value)}
                  autoComplete="off"
                />
                <span className="settings-hint">使用相同的 Base URL 和 API Key。</span>
              </div>
              <div className="settings-field">
                <div className="settings-label-row">
                  <label htmlFor="settings-api-key">API Key</label>
                  <span className={`settings-key-status ${settings.api_key_source === 'none' ? 'unconfigured' : ''}`}>
                    <KeyRound size={12} /> {clearKey ? '保存后清除密钥' : keyStatus[settings.api_key_source]}
                  </span>
                </div>
                <div className="settings-secret-input">
                  <input
                    id="settings-api-key"
                    type={showKey ? 'text' : 'password'}
                    value={apiKey}
                    placeholder="输入新密钥以替换"
                    onChange={(event) => { setApiKey(event.target.value); setClearKey(false); }}
                    autoComplete="new-password"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    aria-label={showKey ? '隐藏密钥' : '显示密钥'}
                    title={showKey ? '隐藏密钥' : '显示密钥'}
                    onClick={() => setShowKey((value) => !value)}
                  >
                    {showKey ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                {settings.api_key_source === 'settings' && (
                  <button
                    type="button"
                    className="settings-reset-key"
                    onClick={() => { setClearKey((value) => !value); setApiKey(''); }}
                  >
                    <RotateCcw size={12} /> {clearKey ? '撤销清除' : '清除已保存密钥'}
                  </button>
                )}
                <span className="settings-hint">密钥保存在本机数据库中，不会再次显示。</span>
              </div>
            </>
          ) : !error && <div className="settings-loading">正在加载设置...</div>}
          {error && <div className="settings-error" role="alert">{error}</div>}
        </div>

        <div className="settings-footer">
          <button type="button" className="settings-cancel" onClick={onClose}>取消</button>
          <button type="submit" className="settings-save" disabled={!settings || isSaving}>
            {isSaving ? '保存中...' : '保存设置'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
