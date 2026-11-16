import { diaryRequest } from './jobs.mjs';

export const connectionMessage = '工作台连接中断，正在重新连接；文字和图片已保留。';
export const storageMessage = '工作台存储目录无法写入，请检查启动权限后重试；文字和图片已保留。';
export function sessionFailureMessage(error) {
  return error.code === 'DIARY_STORAGE_UNWRITABLE' ? storageMessage : connectionMessage;
}

export function createDiaryConnection(request = diaryRequest) {
  let token = '', pending;
  function connect() {
    if (!pending) pending = request('/api/diary/session').then(session => {
      token = session.token;
      return session;
    }).finally(() => { pending = undefined; });
    return pending;
  }
  async function write(url, body, onSession) {
    if (!token) onSession?.(await connect());
    const usedToken = token;
    try { return await request(url, usedToken, body); }
    catch (error) {
      // This rejection happens before any write. Never replay an ambiguous
      // transport failure or another forbidden request.
      const changed = error.status === 403 && (error.code === 'DIARY_SESSION_CHANGED' || error.message === '工作台连接已变化，请刷新后重试。');
      if (!changed) throw error;
      if (token === usedToken) onSession?.(await connect());
      return request(url, token, body);
    }
  }
  return { connect, write };
}

export function watchDiaryConnection(connection, { onSession, onError, onSettled, isBusy = () => false, setTimer = setTimeout, clearTimer = clearTimeout }) {
  let stopped = false, timer, pending;
  function reconnect() {
    if (stopped) return Promise.resolve(null);
    if (pending) return pending;
    clearTimer(timer);
    pending = (async () => {
      try {
        const session = await connection.connect();
        if (!stopped) onSession(session);
        return session;
      } catch (error) {
        if (!stopped) onError(error);
        return null;
      } finally {
        pending = undefined;
        if (!stopped) {
          onSettled();
          timer = setTimer(reconnect, isBusy() ? 1500 : 4000);
        }
      }
    })();
    return pending;
  }
  reconnect();
  return { reconnect, stop() { stopped = true; clearTimer(timer); } };
}

export function operationMessage(error, action = '提交') {
  if (error.code === 'DIARY_STORAGE_UNWRITABLE') return storageMessage;
  if (error instanceof TypeError || ['TimeoutError', 'AbortError'].includes(error.name)) return '工作台连接中断，请重试；文字和图片已保留。';
  if (error.code === 'DIARY_SESSION_CHANGED') return '工作台连接已变化，请重新连接后重试；草稿已保留。';
  if (/^本次资料超过256MB/.test(error.message)) return '本次资料超过256MB，请分日期提交；文字和原图已保留。';
  if (/原图片读取失败/.test(error.message)) return '有原图暂时无法读取，请重试；文字和图片已保留。';
  return `${action}未完成，请重试；文字和图片已保留。`;
}
