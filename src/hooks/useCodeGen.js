import { useState, useCallback, useRef } from 'react';
import { extractCodeBlock, isTruncated } from '../utils/extractCode';
import { fixHtml } from '../utils/fixHtml';
import { sanitizeHtml } from '../utils/sanitizeHtml';

/**
 * useCodeGen Hook
 * 封装 LLM 调用、SSE 流式处理、代码提取与容错逻辑。
 */
export function useCodeGen() {
  const [generatedCode, setGeneratedCode] = useState('');
  const [rawOutput, setRawOutput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState('idle');
  const abortControllerRef = useRef(null);

  const generate = useCallback(async (prompt) => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    let fullText = '';
    let finalCode = '';
    let completed = false;

    setIsLoading(true);
    setError(null);
    setStatus('streaming');
    setRawOutput('');

    const finalize = () => {
      const extracted = extractCodeBlock(fullText);
      if (!extracted) {
        throw new Error('模型没有返回有效的 HTML 代码');
      }

      const truncated = isTruncated(extracted);
      finalCode = sanitizeHtml(truncated ? fixHtml(extracted) : extracted);
      if (!finalCode) {
        throw new Error('生成结果经过安全清洗后为空');
      }

      setGeneratedCode(finalCode);
      setStatus(truncated ? 'fixed' : 'done');
      return finalCode;
    };

    const handleEvent = (data) => {
      if (data.type === 'text') {
        fullText += data.content || '';
        setRawOutput(fullText);

        // 生成过程中尽早展示可解析的 HTML，降低等待感。
        const extracted = extractCodeBlock(fullText);
        if (extracted) {
          const preview = sanitizeHtml(extracted);
          if (preview) setGeneratedCode(preview);
        }
        return;
      }

      if (data.type === 'done') {
        completed = true;
        finalize();
        return;
      }

      if (data.type === 'error') {
        throw new Error(data.content || '模型服务返回错误');
      }
    };

    try {
      const response = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, history: [] }),
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new Error(`API 请求失败: ${response.status}`);
      }
      if (!response.body) {
        throw new Error('API 没有返回可读取的流');
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';

        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload) continue;
          handleEvent(JSON.parse(payload));
        }
      }

      buffer += decoder.decode();
      if (buffer.startsWith('data:')) {
        handleEvent(JSON.parse(buffer.slice(5).trim()));
      }

      if (!completed) {
        finalize();
      }

      return { ok: true, code: finalCode };
    } catch (err) {
      if (err.name === 'AbortError') {
        setStatus('idle');
        return { ok: false, cancelled: true };
      }

      setError(err.message);
      setStatus('error');
      return { ok: false, error: err.message };
    } finally {
      setIsLoading(false);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  }, []);

  const cancel = useCallback(() => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setIsLoading(false);
      setStatus('idle');
    }
  }, []);

  return {
    generatedCode,
    rawOutput,
    isLoading,
    error,
    status,
    generate,
    cancel,
  };
}
