import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowDownRight, Braces, Check, Code2, Copy, Eye, Maximize2, Minimize2, Monitor, Smartphone, Sparkles } from 'lucide-react';
import CodeOutput from './CodeOutput';

const MOBILE_WIDTH = 390;
const MOBILE_HEIGHT = 844;

function Viewport({ code, isLoading, status, rawOutput, error }) {
  const [deviceMode, setDeviceMode] = useState('desktop');
  const [activeTab, setActiveTab] = useState('preview');
  const [isExpanded, setIsExpanded] = useState(false);
  const [mobileScale, setMobileScale] = useState(1);
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const canvasContentRef = useRef(null);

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

  useEffect(() => {
    const container = canvasContentRef.current;
    if (!container || deviceMode !== 'mobile' || activeTab !== 'preview') return;

    const updateScale = () => {
      const style = getComputedStyle(container);
      const width = container.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const height = container.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      setMobileScale(Math.max(0.01, Math.min(1, (width - 16) / MOBILE_WIDTH, (height - 16) / MOBILE_HEIGHT)));
    };
    const observer = new ResizeObserver(updateScale);
    observer.observe(container);
    updateScale();
    return () => observer.disconnect();
  }, [deviceMode, activeTab]);

  useEffect(() => {
    if (!isExpanded) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event) => {
      if (event.key === 'Escape') setIsExpanded(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isExpanded]);

  return (
    <div className={`viewport ${isExpanded ? 'viewport-expanded' : ''}`}>
      <div className="preview-toolbar">
        <div className="view-tabs" role="tablist" aria-label="工作区视图">
          <button role="tab" aria-selected={activeTab === 'preview'} className={activeTab === 'preview' ? 'active' : ''} onClick={() => setActiveTab('preview')}><Eye size={16} /> 预览</button>
          <button role="tab" aria-selected={activeTab === 'code'} className={activeTab === 'code' ? 'active' : ''} onClick={() => setActiveTab('code')}><Code2 size={16} /> 代码</button>
        </div>
        <div className="preview-actions">
          {activeTab === 'preview' && (
            <div className="device-controls" aria-label="预览设备">
              <button type="button" className={deviceMode === 'desktop' ? 'active' : ''} aria-label="桌面预览" title="桌面预览" aria-pressed={deviceMode === 'desktop'} onClick={() => setDeviceMode('desktop')}><Monitor size={16} /></button>
              <button type="button" className={deviceMode === 'mobile' ? 'active' : ''} aria-label="手机预览" title="手机预览（390 × 844）" aria-pressed={deviceMode === 'mobile'} onClick={() => setDeviceMode('mobile')}><Smartphone size={16} /></button>
            </div>
          )}
          {activeTab === 'code' && (
            <button type="button" className="secondary-button" onClick={handleCopy} disabled={!code}>
              {copied ? <Check size={14} /> : <Copy size={14} />}
              {copied ? '已复制' : copyError ? '复制失败' : '复制代码'}
            </button>
          )}
          <button type="button" className="expand-button" aria-label={isExpanded ? '退出全屏预览' : '全屏预览'} title={isExpanded ? '退出全屏预览' : '全屏预览'} onClick={() => setIsExpanded((value) => !value)}>
            {isExpanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
      </div>
      {activeTab === 'code' && <CodeOutput code={code} />}
        <div className="canvas" hidden={activeTab !== 'preview'}>
          <div className={`canvas-content ${deviceMode === 'mobile' ? 'mobile-content' : ''}`} ref={canvasContentRef}>
            {code ? (
              <div
                className={`preview-frame ${deviceMode === 'mobile' ? 'mobile-frame' : ''}`}
                style={deviceMode === 'mobile' ? {
                  width: MOBILE_WIDTH * mobileScale,
                  height: MOBILE_HEIGHT * mobileScale,
                  '--mobile-scale': mobileScale,
                } : undefined}
              >
                <iframe srcDoc={code} sandbox="allow-scripts allow-modals" title={deviceMode === 'desktop' ? '桌面预览' : '手机预览'} />
              </div>
            ) : (
              <div className="canvas-empty">
                <div className="empty-art" aria-hidden="true">
                  <div className="art-window">
                    <div className="art-window-head"><span /><span /><span /></div>
                    <div className="art-window-body">
                      <div className="art-sidebar"><i /><i /><i /></div>
                      <div className="art-content"><div className="art-content-top"><span /><span /></div><div className="art-blocks"><i /><i /><i /></div><div className="art-line" /><div className="art-line short" /></div>
                    </div>
                  </div>
                  <span className="art-float art-float-code"><Braces size={19} /></span>
                  <span className="art-float art-float-spark"><Sparkles size={18} /></span>
                </div>
                <div className="empty-title">好想法，马上看见 <span>✳</span></div>
                <p>从左侧输入你的创意，开始创作第一个组件。</p>
                <div className="empty-hint"><ArrowDownRight size={15} /> 从灵感到界面，只差一句话</div>
              </div>
            )}
          </div>
          {isLoading && rawOutput && <div className="streaming-indicator"><span className="status-dot pulsing" /> 正在构建你的组件</div>}
          {(status === 'fixed' || status === 'error') && (
            <div className={`canvas-alert ${status === 'error' ? 'error' : ''}`}>
              {status === 'error' ? <AlertCircle size={15} /> : <Check size={15} />}
              {status === 'error' ? error || '生成失败，请检查 API 配置或重试' : '代码已被截断，已自动补全闭合标签'}
            </div>
          )}
        </div>
    </div>
  );
}

export default Viewport;
