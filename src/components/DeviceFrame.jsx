/**
 * DeviceFrame - iPhone 15 Pro 外壳 SVG 包装
 * 提供视觉上的设备边框，让用户直观看到移动端效果
 *
 * 手机屏幕尺寸：377 x 828 (刘海下方的实际显示区域)
 */
function DeviceFrame({ children }) {
  const scale = 0.55;
  const screenWidth = 377;
  const screenHeight = 828;

  return (
    <div
      className="relative"
      style={{
        width: screenWidth * scale,
        height: screenHeight * scale,
      }}
    >
      {/* 手机外壳 SVG */}
      <svg
        viewBox={`0 0 393 852`}
        className="absolute inset-0 w-full h-full pointer-events-none"
      >
        <defs>
          <clipPath id="screenClip">
            <rect x="8" y="12" width="377" height="828" rx="40" />
          </clipPath>
        </defs>

        {/* 手机外壳 */}
        <rect x="0" y="0" width="393" height="852" rx="50" fill="#1a1a1a" />

        {/* 屏幕 */}
        <rect x="8" y="12" width="377" height="828" rx="40" fill="white" />

        {/* 刘海 */}
        <rect x="129" y="12" width="135" height="34" rx="18" fill="#1a1a1a" clipPath="url(#screenClip)" />

        {/* 动态岛 */}
        <rect x="149" y="18" width="95" height="22" rx="11" fill="#000" />

        {/* 侧边框高光 */}
        <rect x="0" y="50" width="3" height="700" fill="#3a3a3a" rx="1.5" />
        <rect x="390" y="50" width="3" height="700" fill="#3a3a3a" rx="1.5" />
      </svg>

      {/* 渲染内容 - 缩放后放入屏幕区域 */}
      <div
        className="absolute overflow-hidden"
        style={{
          top: 12 * scale,
          left: 8 * scale,
          width: screenWidth,
          height: screenHeight,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          borderRadius: 40 * scale,
        }}
      >
        {children}
      </div>
    </div>
  );
}

export default DeviceFrame;
