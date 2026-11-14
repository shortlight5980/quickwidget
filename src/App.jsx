import { useCallback, useEffect, useState } from 'react';
import { Blocks, CircleHelp, Settings, ShieldCheck } from 'lucide-react';
import { AppProvider } from './context/AppContext';
import { useCodeGen } from './hooks/useCodeGen';
import PromptPanel from './components/PromptPanel';
import Viewport from './components/Viewport';
import SettingsDialog from './components/SettingsDialog';

function AppContent() {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const openSettings = useCallback(() => setSettingsOpen(true), []);
  useEffect(() => {
    let active = true;
    fetch('/api/settings')
      .then((response) => {
        if (!response.ok) throw new Error('无法读取设置');
        return response.json();
      })
      .then((settings) => {
        if (active && !settings.configured) setSettingsOpen(true);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);
  const {
    generatedCode,
    rawOutput,
    isLoading,
    error,
    status,
    generate,
    retry,
    cancel,
  } = useCodeGen(openSettings);

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="brand">
          <span className="brand-mark"><Blocks size={20} strokeWidth={2.2} /></span>
          <span className="brand-name">QuickWidget<span className="brand-dot">.</span></span>
          <span className="brand-divider" />
          <span className="brand-caption">组件创作工作台</span>
        </div>
        <div className="header-right">
          <span className="header-status"><span className="status-dot" />工作台</span>
          <span className="header-separator" />
          <span className="header-version">BETA 0.1</span>
          <button type="button" className="header-settings" aria-label="模型设置" title="模型设置" onClick={() => setSettingsOpen(true)}>
            <Settings size={18} />
          </button>
        </div>
      </header>
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}

      <main className="workspace">
        <aside className="prompt-column">
          <PromptPanel
            onGenerate={generate}
            onRetry={retry}
            isLoading={isLoading}
            onCancel={cancel}
          />
        </aside>
        <section className="preview-column" aria-label="组件工作区">
          <Viewport code={generatedCode} isLoading={isLoading} status={status} rawOutput={rawOutput} error={error} />
        </section>
      </main>

      <footer className="app-footer">
        <span><ShieldCheck size={14} /> 沙盒预览已开启</span>
        <span className="footer-right"><CircleHelp size={14} /> QuickWidget Studio</span>
      </footer>
    </div>
  );
}

function App() {
  return <AppProvider><AppContent /></AppProvider>;
}

export default App;
