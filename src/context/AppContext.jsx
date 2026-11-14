import { useCallback, useEffect, useRef, useState } from 'react';
import { AppContext } from './context';

async function requestJson(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error?.message || `请求失败：${response.status}`);
  }
  return payload;
}

function mergeSummary(sessions, session) {
  const next = sessions.filter((item) => item.id !== session.id);
  next.push({
    id: session.id,
    title: session.title,
    title_edited: session.title_edited,
    version: session.version,
    created_at: session.created_at,
    updated_at: session.updated_at,
    message_count: session.message_count,
    active_status: session.active_status,
  });
  return next.sort((a, b) => {
    const left = `${b.updated_at}-${b.id}`;
    const right = `${a.updated_at}-${a.id}`;
    return left.localeCompare(right);
  });
}

export function AppProvider({ children }) {
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [activeSession, setActiveSession] = useState(null);
  const [isSessionsLoading, setIsSessionsLoading] = useState(true);
  const [sessionError, setSessionError] = useState(null);
  const activationRequestRef = useRef(0);

  const refreshSession = useCallback(async (sessionId) => {
    const session = await requestJson(`/api/sessions/${sessionId}`);
    setSessions((current) => mergeSummary(current, session));
    setActiveSession((current) => (current?.id === sessionId ? session : current));
    return session;
  }, []);

  const activateSession = useCallback(async (sessionId) => {
    const requestNumber = activationRequestRef.current + 1;
    activationRequestRef.current = requestNumber;
    setSessionError(null);
    setActiveSessionId(sessionId);
    const session = await requestJson(`/api/sessions/${sessionId}`);
    if (activationRequestRef.current !== requestNumber) return session;
    setActiveSession(session);
    setSessions((current) => mergeSummary(current, session));
    return session;
  }, []);

  const createSession = useCallback(async (title) => {
    const session = await requestJson('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(title ? { title } : {}),
    });
    setSessions((current) => mergeSummary(current, session));
    setActiveSessionId(session.id);
    const detail = await requestJson(`/api/sessions/${session.id}`);
    setActiveSession(detail);
    return detail;
  }, []);

  const refreshSessions = useCallback(async () => {
    setIsSessionsLoading(true);
    setSessionError(null);
    try {
      const payload = await requestJson('/api/sessions?limit=100');
      let items = payload.items || [];
      if (items.length === 0) {
        const created = await requestJson('/api/sessions', {
          method: 'POST',
          body: JSON.stringify({}),
        });
        items = [created];
      }
      setSessions(items);
      const preferredId = activeSessionId && items.some((item) => item.id === activeSessionId)
        ? activeSessionId
        : items[0].id;
      setActiveSessionId(preferredId);
      const detail = await requestJson(`/api/sessions/${preferredId}`);
      setActiveSession(detail);
    } catch (error) {
      setSessionError(error.message);
    } finally {
      setIsSessionsLoading(false);
    }
  }, [activeSessionId]);

  useEffect(() => {
    refreshSessions();
  }, [refreshSessions]);

  const renameSession = useCallback(async (sessionId, title) => {
    const session = await requestJson(`/api/sessions/${sessionId}`, {
      method: 'PATCH',
      body: JSON.stringify({ title }),
    });
    setSessions((current) => mergeSummary(current, session));
    setActiveSession((current) => (current?.id === sessionId ? { ...current, ...session } : current));
    return session;
  }, []);

  const deleteSession = useCallback(async (sessionId) => {
    await requestJson(`/api/sessions/${sessionId}`, { method: 'DELETE' });
    const remaining = sessions.filter((item) => item.id !== sessionId);
    if (remaining.length === 0) {
      await createSession();
      return;
    }
    setSessions(remaining);
    if (activeSessionId === sessionId) {
      await activateSession(remaining[0].id);
    }
  }, [activateSession, activeSessionId, createSession, sessions]);

  const updateFromResult = useCallback((result) => {
    if (!result?.session) return;
    setSessions((current) => mergeSummary(current, result.session));
    setActiveSession((current) => (current?.id === result.session.id ? {
      ...current,
      ...result.session,
    } : current));
  }, []);

  const updateGeneratedTitle = useCallback((session) => {
    const applyTitle = (current) => current?.id === session.id && !current.title_edited
      ? { ...current, title: session.title }
      : current;
    setSessions((current) => current.map(applyTitle));
    setActiveSession(applyTitle);
  }, []);

  const restoreVersion = useCallback(async (messageId) => {
    if (!activeSession) throw new Error('尚未选择会话');
    const result = await requestJson(
      `/api/sessions/${activeSession.id}/versions/${messageId}/restore`,
      {
        method: 'POST',
        body: JSON.stringify({
          base_version: activeSession.version,
          request_id: crypto.randomUUID(),
        }),
      },
    );
    const detail = await requestJson(`/api/sessions/${activeSession.id}`);
    setActiveSession(detail);
    setSessions((current) => mergeSummary(current, detail));
    return result;
  }, [activeSession]);

  return (
    <AppContext.Provider value={{
      sessions,
      activeSessionId,
      activeSession,
      isSessionsLoading,
      sessionError,
      refreshSession,
      refreshSessions,
      activateSession,
      createSession,
      renameSession,
      deleteSession,
      updateFromResult,
      updateGeneratedTitle,
      restoreVersion,
    }}
    >
      {children}
    </AppContext.Provider>
  );
}
