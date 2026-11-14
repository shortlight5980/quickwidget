import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppContext } from './useAppContext';
import { extractCodeBlock, isTruncated } from '../utils/extractCode';
import { fixHtml } from '../utils/fixHtml';
import { sanitizeHtml } from '../utils/sanitizeHtml';
import { applyCodeEdits } from '../utils/applyCodeEdits';

function requestId() {
  return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

async function readJsonResponse(response) {
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload?.error?.message || `API 请求失败：${response.status}`);
    error.code = payload?.error?.code;
    throw error;
  }
  return payload;
}

/**
 * 管理单轮生成的 SSE、浏览器处理和最终 commit。
 * 数据库提交成功前，generatedCode 只代表临时预览，不会覆盖当前已提交版本。
 */
export function useCodeGen(onSettingsRequired) {
  const {
    activeSession,
    activeSessionId,
    refreshSession,
    updateFromResult,
    updateGeneratedTitle,
  } = useAppContext();
  const [generatedCode, setGeneratedCode] = useState('');
  const [rawOutput, setRawOutput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [status, setStatus] = useState('idle');
  const abortControllerRef = useRef(null);
  const assistantIdRef = useRef(null);
  const sessionIdRef = useRef(null);
  const activeSessionIdRef = useRef(activeSessionId);

  useEffect(() => {
    activeSessionIdRef.current = activeSessionId;
  }, [activeSessionId]);

  useEffect(() => {
    setGeneratedCode(activeSession?.current_code || '');
    setRawOutput('');
    setError(null);
    setStatus(activeSession?.active_generation ? 'streaming' : 'idle');
  }, [activeSession?.id, activeSession?.current_code, activeSession?.active_generation]);

  const isCurrentSession = (sessionId) => activeSessionIdRef.current === sessionId;

  const failAwaitingCommit = useCallback(async (sessionId, assistantId, message) => {
    await fetch(`/api/sessions/${sessionId}/generations/${assistantId}/fail`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        error_code: 'browser_processing_failed',
        error_message: message,
      }),
    }).catch(() => {});
  }, []);

  const startGeneration = useCallback(async ({ prompt, retryMessageId = null }) => {
    const session = activeSession;
    if (!session || !prompt.trim()) {
      return { ok: false, error: '尚未选择会话或输入为空' };
    }
    if (abortControllerRef.current) {
      await fetch(
        `/api/sessions/${session.id}/generations/${assistantIdRef.current}/cancel`,
        { method: 'POST' },
      ).catch(() => {});
      abortControllerRef.current.abort();
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;
    sessionIdRef.current = session.id;
    assistantIdRef.current = null;
    let fullText = '';
    let ready = false;
    let finalCode = '';

    setIsLoading(true);
    setError(null);
    setStatus('streaming');
    setRawOutput('');

    const applyStreamingPreview = () => {
      if (session.current_code) return;
      const extracted = extractCodeBlock(fullText);
      if (!extracted || !isCurrentSession(session.id)) return;
      const preview = sanitizeHtml(extracted);
      if (preview) setGeneratedCode(preview);
    };

    const processFinalCode = () => {
      if (session.current_code) {
        const updated = applyCodeEdits(session.current_code, fullText);
        if (isTruncated(updated) || !/<html\b/i.test(updated) || !/<body\b/i.test(updated)) {
          throw new Error('修改后的 HTML 文档不完整，请重试');
        }
        const processed = sanitizeHtml(updated);
        if (!processed || isTruncated(processed)) {
          throw new Error('修改后的代码无法安全预览，请重试');
        }
        return { code: processed, truncated: false };
      }
      const extracted = extractCodeBlock(fullText);
      if (!extracted) throw new Error('模型没有返回有效的 HTML 代码');
      const truncated = isTruncated(extracted);
      const processed = sanitizeHtml(truncated ? fixHtml(extracted) : extracted);
      if (!processed) throw new Error('生成结果经过安全清洗后为空');
      return { code: processed, truncated };
    };

    const endpoint = retryMessageId
      ? `/api/sessions/${session.id}/generations/${retryMessageId}/retry`
      : `/api/sessions/${session.id}/generations`;
    const body = retryMessageId
      ? { request_id: requestId(), base_version: session.version }
      : { request_id: requestId(), prompt, base_version: session.version };

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'text/event-stream' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      const contentType = response.headers.get('content-type') || '';
      if (contentType.includes('application/json')) {
        const payload = await readJsonResponse(response);
        if (payload.assistant_id) {
          assistantIdRef.current = payload.assistant_id;
          await refreshSession(session.id);
        }
        return { ok: payload.status === 'completed', payload };
      }
      if (!response.ok) {
        await readJsonResponse(response);
      }
      if (!response.body) throw new Error('API 没有返回可读取的流');

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      const handleEvent = async (data) => {
        if (data.type === 'started') {
          assistantIdRef.current = data.assistant_id;
          await refreshSession(session.id);
          return;
        }
        if (data.type === 'text') {
          fullText += data.content || '';
          if (isCurrentSession(session.id)) setRawOutput(fullText);
          applyStreamingPreview();
          return;
        }
        if (data.type === 'title') {
          updateGeneratedTitle(data.session);
          return;
        }
        if (data.type === 'ready') {
          ready = true;
          const processed = processFinalCode();
          finalCode = processed.code;
          const commitResponse = await fetch(
            `/api/sessions/${session.id}/generations/${data.assistant_id}/commit`,
            {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                base_version: session.version,
                code: finalCode,
                processing_version: '1',
              }),
            },
          );
          const result = await readJsonResponse(commitResponse);
          updateFromResult(result);
          const committedSession = await refreshSession(session.id);
          if (isCurrentSession(session.id)) {
            setGeneratedCode(committedSession.current_code || finalCode);
            setStatus(processed.truncated ? 'fixed' : 'done');
          }
          return;
        }
        if (data.type === 'error') {
          throw new Error(data.content || '模型服务返回错误');
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (payload) await handleEvent(JSON.parse(payload));
        }
      }
      buffer += decoder.decode();
      if (buffer.startsWith('data:')) await handleEvent(JSON.parse(buffer.slice(5).trim()));
      if (!ready) throw new Error('生成没有正常完成，请重试');
      return { ok: true, code: finalCode };
    } catch (caughtError) {
      if (caughtError.code === 'llm_not_configured') {
        onSettingsRequired();
        if (isCurrentSession(session.id)) setStatus('idle');
        return { ok: false, needsSettings: true };
      }
      if (caughtError.name === 'AbortError') {
        if (assistantIdRef.current) {
          await fetch(
            `/api/sessions/${session.id}/generations/${assistantIdRef.current}/cancel`,
            { method: 'POST' },
          ).catch(() => {});
        }
        if (isCurrentSession(session.id)) setStatus('cancelled');
        return { ok: false, cancelled: true };
      }
      if (ready && assistantIdRef.current) {
        await failAwaitingCommit(session.id, assistantIdRef.current, caughtError.message);
      }
      await refreshSession(session.id).catch(() => {});
      if (isCurrentSession(session.id)) {
        setError(caughtError.message);
        setStatus('error');
        setGeneratedCode(session.current_code || '');
      }
      return { ok: false, error: caughtError.message };
    } finally {
      if (abortControllerRef.current === controller) {
        setIsLoading(false);
        abortControllerRef.current = null;
        assistantIdRef.current = null;
        sessionIdRef.current = null;
      }
    }
  }, [activeSession, failAwaitingCommit, onSettingsRequired, refreshSession, updateFromResult, updateGeneratedTitle]);

  const generate = useCallback(
    (prompt) => startGeneration({ prompt }),
    [startGeneration],
  );

  const retry = useCallback(async (message) => {
    const parent = activeSession?.messages?.find(
      (item) => item.id === message.parent_user_message_id,
    );
    if (!parent) return { ok: false, error: '找不到原始用户要求' };
    return startGeneration({ prompt: parent.content, retryMessageId: message.id });
  }, [activeSession, startGeneration]);

  const cancel = useCallback(async () => {
    const sessionId = sessionIdRef.current;
    const assistantId = assistantIdRef.current;
    if (sessionId && assistantId) {
      await fetch(`/api/sessions/${sessionId}/generations/${assistantId}/cancel`, {
        method: 'POST',
      }).catch(() => {});
    }
    abortControllerRef.current?.abort();
    setIsLoading(false);
    setStatus('cancelled');
    if (sessionId) await refreshSession(sessionId).catch(() => {});
  }, [refreshSession]);

  return {
    generatedCode,
    rawOutput,
    isLoading,
    error,
    status,
    generate,
    retry,
    cancel,
  };
}
