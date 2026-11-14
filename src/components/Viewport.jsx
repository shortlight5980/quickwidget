import { useState } from 'react';
import DeviceFrame from './DeviceFrame';

/**
 * Viewport - 安全渲染容器
 * 支持 PC/手机切换，支持流式生成预览
 */
function Viewport({ code, isLoading, status, rawOutput, error }) {
  const [deviceMode, setDeviceMode] = useState('desktop');

  const renderStatus = () => {
    if (status === 'fixed') {
      return (
        <div className="absolute bottom-2 left-2 right-2 px-3 py-2 bg-amber-50 border border-amber-200
                        rounded-lg text-xs text-amber-700 z-20">
          ⚠️ 代码已被截断，已自动修复缺失的闭合标签
        </div>
      );
    }
    if (status === 'error') {
      return (
        <div className="absolute bottom-2 left-2 right-2 px-3 py-2 bg-red-50 border border-red-200
                        rounded-lg text-xs text-red-700 z-20">
          ❌ {error || '生成失败，请检查 API 配置或重试'}
        </div>
      );
    }
    return null;
  };

  const renderStreamingPreview = () => {
    if (!isLoading || !rawOutput) return null;

    const textContent = rawOutput
      .replace(/```html\n?/g, '')
      .replace(/```\n?/g, '')
      .slice(-800);

    return (
      <div className="absolute inset-0 bg-white z-30 flex flex-col opacity-95">
        <div className="flex-1 p-4 overflow-auto">
          <pre className="text-xs text-gray-600 whitespace-pre-wrap font-mono leading-relaxed">
            {textContent}
            <span className="animate-pulse text-blue-500">▍</span>
          </pre>
        </div>
        <div className="px-4 py-2 bg-blue-50 border-t border-blue-100 text-xs text-blue-600 flex items-center gap-2">
          <span className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></span>
          正在生成 HTML 代码，请稍候...
        </div>
      </div>
    );
  };

  return (
    <div className="h-full flex flex-col bg-gray-50">
      <div className="px-4 py-3 bg-white border-b border-gray-200 flex items-center justify-between flex-shrink-0">
        <div className="flex items-center gap-2">
          <h2 className="font-semibold text-gray-800">预览</h2>
          {isLoading && (
            <span className="flex items-center gap-1 text-xs text-blue-500">
              <span className="w-2 h-2 bg-blue-500 rounded-full animate-pulse"></span>
              生成中
            </span>
          )}
        </div>
        <div className="flex bg-gray-100 rounded-lg p-0.5">
          <button
            onClick={() => setDeviceMode('desktop')}
            className={`px-3 py-1 text-xs rounded-md transition-colors ${
              deviceMode === 'desktop'
                ? 'bg-white text-gray-800 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            🖥️ PC
          </button>
          <button
            onClick={() => setDeviceMode('mobile')}
            className={`px-3 py-1 text-xs rounded-md transition-colors ${
              deviceMode === 'mobile'
                ? 'bg-white text-gray-800 shadow-sm'
                : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            📱 手机
          </button>
        </div>
      </div>

      <div className="flex-1 relative overflow-hidden">
        <div className={`absolute inset-0 p-6 transition-opacity ${deviceMode === 'desktop' ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
          <div className="w-full h-full bg-white rounded-lg shadow-lg overflow-hidden">
            <iframe
              srcDoc={code || undefined}
              sandbox="allow-scripts allow-modals"
              title="PC 预览"
              className="w-full h-full border-none"
            />
          </div>
        </div>

        <div className={`absolute inset-0 p-6 flex items-start justify-center transition-opacity ${deviceMode === 'mobile' ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}>
          <DeviceFrame>
            <iframe
              srcDoc={code || undefined}
              sandbox="allow-scripts allow-modals"
              title="手机预览"
              className="border-none"
              style={{ width: '377px', height: '828px' }}
            />
          </DeviceFrame>
        </div>

        {renderStreamingPreview()}
      </div>

      {renderStatus()}
    </div>
  );
}

export default Viewport;
