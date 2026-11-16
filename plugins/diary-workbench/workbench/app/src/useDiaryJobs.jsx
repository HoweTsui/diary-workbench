import { useCallback, useEffect, useRef, useState } from 'react';
import { busyStates, dayInputKey, diaryRequest } from './jobs.mjs';
import { assertPhotosReady, saveDraft, serializeDay } from './storage.mjs';
import { unavailablePhotos, draftSaveMessage } from './photo-bytes.mjs';
import { sessionFailureMessage, createDiaryConnection, operationMessage, watchDiaryConnection } from './diary-connection.mjs';
import { prepareGenerationHandoff } from './generation-handoff.mjs';

export function useDiaryJobs(onError, onArchived) {
  const [session, setSession] = useState(null), [jobs, setJobs] = useState([]), [loading, setLoading] = useState(true), [submitting, setSubmitting] = useState(false), [error, setError] = useState('');
  const connection = useRef(null), watcher = useRef(null), mounted = useRef(false), busy = useRef(false), submittingNow = useRef(false);
  const [connectionError, setConnectionError] = useState('');
  if (!connection.current) connection.current = createDiaryConnection();
  busy.current = jobs.some(job => busyStates.has(job.status));
  const acceptSession = useCallback(value => {
    if (!mounted.current) return;
    setSession(value); setJobs(value.jobs); setConnectionError('');
  }, []);
  const update = useCallback(job => setJobs(previous => [job, ...previous.filter(j => j.id !== job.id)]), []);
  useEffect(() => {
    mounted.current = true;
    const current = watchDiaryConnection(connection.current, {
      onSession: acceptSession,
      onError: cause => { setSession(null); setConnectionError(sessionFailureMessage(cause)); },
      onSettled: () => setLoading(false),
      isBusy: () => busy.current,
    });
    watcher.current = current;
    return () => { mounted.current = false; current.stop(); };
  }, [acceptSession]);
  const reconnect = useCallback(() => {
    setLoading(true); setError('');
    return watcher.current?.reconnect();
  }, []);
  async function generate(draft, dates, force = false) {
    if (submittingNow.current) return { jobs: [] };
    submittingNow.current = true;
    setSubmitting(true); setError('');
    const submitted = [];
    try {
      assertPhotosReady(draft, dates);
      const snapshot = await saveDraft(draft).catch(cause => {
        throw Object.assign(Error(draftSaveMessage(cause)), { code: 'DIARY_DRAFT_SAVE_FAILED', cause });
      });
      const unavailable = unavailablePhotos(snapshot, dates);
      if (unavailable.length) throw Object.assign(Error(`有 ${unavailable.length} 张原图不可读取，请返回编辑并重新选择对应文件。正文已保存。`), { code: 'DIARY_PHOTOS_UNREADABLE' });
      for (const date of dates) {
        const inputKey = dayInputKey(draft, date);
        const existing = jobs.find(job => job.date === date && job.inputKey === inputKey && (busyStates.has(job.status) || ['ready', 'archived'].includes(job.status)));
        if (existing && !force) { submitted.push(existing); continue; }
        const day = await serializeDay(snapshot.draft, date);
        if (!day.events.length) continue;
        const job = await connection.current.write('/api/diary/jobs', { day, inputKey, force, executor: 'chat' }, acceptSession);
        update(job); submitted.push(job);
      }
      if (submitted.some(job => job.status === 'awaiting_chat') && typeof window.openai?.sendFollowUpMessage === 'function') {
        const { prompt } = await handoff(submitted);
        // Optional host extension only. Never post to a guessed parent window.
        await window.openai.sendFollowUpMessage({ prompt });
      }
      return { jobs: submitted };
    } catch(e) { const message = ['DIARY_PHOTOS_PROCESSING', 'DIARY_PHOTOS_UNREADABLE', 'DIARY_DRAFT_SAVE_FAILED'].includes(e.code) ? e.message : operationMessage(e); setError(message); onError(message); return { jobs: submitted, error: message }; }
    finally { submittingNow.current = false; setSubmitting(false); }
  }
  async function action(job, name, body = {}) {
    setError('');
    try {
      const next = await connection.current.write(`/api/diary/jobs/${job.id}/${name}`, body, acceptSession); update(next);
      if (next.status === 'archived') onArchived(next);
      return next;
    } catch(e) { const message = operationMessage(e, name === 'confirm' ? '保存' : '操作'); setError(message); onError(message); return null; }
  }
  async function handoff(jobOrJobs) {
    if (!Array.isArray(jobOrJobs)) return diaryRequest(`/api/diary/jobs/${jobOrJobs.id}/handoff`);
    return prepareGenerationHandoff(jobOrJobs, job => diaryRequest(`/api/diary/jobs/${job.id}/handoff`));
  }
  return { session, jobs, loading, submitting, error, connectionError, reconnect, generate, action, handoff };
}
