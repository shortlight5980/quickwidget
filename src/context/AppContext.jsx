import { useState } from 'react';
import { AppContext } from './context';

/**
 * AppProvider - 全局状态管理
 * 管理对话消息和设备类型
 */
export function AppProvider({ children }) {
  // 对话消息：[{role: 'user' | 'assistant', content: string, code?: string}]
  const [messages, setMessages] = useState([]);

  // 添加用户消息
  const addUserMessage = (content) => {
    setMessages(prev => [...prev, { role: 'user', content }]);
  };

  // 添加助手消息（初始）
  const addAssistantMessage = (content) => {
    return setMessages(prev => [...prev, { role: 'assistant', content, code: '' }]);
  };

  // 更新最后一条助手消息的内容
  const updateAssistantMessage = (content, code) => {
    setMessages(prev => {
      const newMessages = [...prev];
      const lastIdx = newMessages.length - 1;
      if (lastIdx >= 0 && newMessages[lastIdx].role === 'assistant') {
        newMessages[lastIdx] = { ...newMessages[lastIdx], content, code };
      }
      return newMessages;
    });
  };

  // 清空消息
  const clearMessages = () => {
    setMessages([]);
  };

  return (
    <AppContext.Provider value={{
      messages,
      addUserMessage,
      addAssistantMessage,
      updateAssistantMessage,
      clearMessages,
    }}>
      {children}
    </AppContext.Provider>
  );
}

