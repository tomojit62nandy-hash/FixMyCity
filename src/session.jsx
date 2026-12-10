import { createContext, useContext, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { api } from './api.js';

const Session = createContext(null);

export function SessionProvider({ children }) {
  const [user, setUser] = useState(null);
  const [sessionState, setSessionState] = useState('loading');
  const [version, setVersion] = useState(0);
  const [inboxVersion, setInboxVersion] = useState(0);
  const [connection, setConnection] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    api('/auth/me', { signal: controller.signal })
      .then(({ user }) => { setUser(user); setSessionState('ready'); })
      .catch((error) => {
        if (!controller.signal.aborted) setSessionState(error.status === 401 ? 'ready' : 'error');
      });
    return () => controller.abort();
  }, []);

  const userId = user?.id;
  useEffect(() => {
    if (!userId) return undefined;
    let active = true;
    const socket = io({ autoConnect: false });
    function refreshComplaints() { setVersion((current) => current + 1); }
    function refreshInbox() { setInboxVersion((current) => current + 1); }
    function connected() { setConnection(true); refreshComplaints(); refreshInbox(); }
    function disconnected() { setConnection(false); }
    function refreshAccount() {
      api('/auth/me')
        .then(({ user }) => { if (active) setUser(user); })
        .catch((error) => { if (active && error.status === 401) setUser(null); });
    }
    socket.on('connect', connected);
    socket.on('disconnect', disconnected);
    socket.on('complaint:changed', refreshComplaints);
    socket.on('notifications:changed', refreshInbox);
    socket.on('account:changed', refreshAccount);
    socket.connect();
    window.addEventListener('focus', refreshAccount);
    window.addEventListener('fmc:inbox-read', refreshInbox);
    return () => {
      active = false;
      socket.off();
      socket.disconnect();
      setConnection(false);
      window.removeEventListener('focus', refreshAccount);
      window.removeEventListener('fmc:inbox-read', refreshInbox);
    };
  }, [userId]);

  async function signIn(input, register = false) {
    const result = await api('/auth/' + (register ? 'register' : 'login'), { method: 'POST', body: input });
    setUser(result.user);
  }

  async function signOut() {
    await api('/auth/logout', { method: 'POST' });
    setUser(null);
  }

  return <Session.Provider value={{ user, sessionState, signIn, signOut, version, inboxVersion, connection }}>
    {children}
  </Session.Provider>;
}

export function useSession() {
  return useContext(Session);
}
