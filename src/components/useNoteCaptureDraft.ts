'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppRouter } from '@/components/AppNavigation';
import { deleteWorkingState, getNote, getWorkingState, saveWorkingState } from '@/lib/db';
import { captureNoteId, captureOriginal, captureOrigin, newCaptureDraft, type CaptureDraft } from '@/lib/noteCapture';
import { safeReturn, withReturn } from '@/lib/navigation';
import { todayLocal } from '@/lib/clock';
import { isCalendarDate } from '@/lib/noteViews';
import { journalSessionIsOpen } from '@/lib/journal-session';
import type { WorkingState } from '@/lib/types';

type BackHandler = (target?: string) => void;

function rememberDraft(draft: CaptureDraft) {
  if (!journalSessionIsOpen()) return;
  try { sessionStorage.setItem(draft.id, JSON.stringify(draft)); } catch { /* IndexedDB is the fallback. */ }
}

export function useNoteCaptureDraft(onBack: BackHandler) {
  const router = useAppRouter();
  const [draft, setDraft] = useState<CaptureDraft | null>(null);
  const [warning, setWarning] = useState('');
  const data = useRef<CaptureDraft | null>(null);
  const writes = useRef<Promise<void>>(Promise.resolve());
  const back = useRef(onBack);
  back.current = onBack;
  const leaving = useRef(false);
  const destination = useRef('');
  const navigate = useRef(router);
  navigate.current = router;
  const finishedChannel = useRef<BroadcastChannel | null>(null);

  const leave = useCallback((target: string) => {
    leaving.current = true;
    destination.current = target;
    if (data.current) { try { sessionStorage.removeItem(data.current.id); } catch { /* No session copy. */ } }
    if (history.state?.captureKey === data.current?.id && history.state?.captureMark === 'guard') history.back();
    else navigate.current.replace(target);
  }, []);

  const adoptCompleted = useCallback((stored: WorkingState | 'saved') => {
    const current = data.current;
    if (!current || leaving.current) return;
    if (stored === 'saved') {
      leave(withReturn('/notes/' + captureNoteId(current.id), current.entryContext));
    } else if (stored.id === current.id && stored.chatFinished && !current.chatFinished) {
      const completed = { ...stored, dirty: true };
      data.current = completed;
      setDraft(completed);
      rememberDraft(completed);
    }
  }, [leave]);

  const checkCompletion = useCallback(async (id: string) => {
    try {
      const stored = await getWorkingState(id);
      const alreadySaved = !stored && await getNote(captureNoteId(id));
      if (leaving.current || data.current?.id !== id) return true;
      if (alreadySaved) adoptCompleted('saved');
      else if (stored?.chatFinished) adoptCompleted(stored);
    } catch {
      setWarning('Local draft storage is unavailable. Keep this page open while editing.');
    }
    return leaving.current || data.current?.id !== id || !!data.current.chatFinished;
  }, [adoptCompleted]);

  useEffect(() => {
    let active = true;
    let draftId = '';
    const url = new URL(window.location.href);
    const key = url.searchParams.get('draft');
    const remember = (mark: 'base' | 'guard') => {
      const state = { ...history.state, captureKey: draftId, captureMark: mark };
      if (mark === 'guard') history.pushState(state, '', url);
      else history.replaceState(state, '', url);
    };
    async function load() {
      let restored: CaptureDraft | null = null;
      if (key && /^capture-[a-zA-Z0-9-]{8,80}$/.test(key)) {
        try { restored = JSON.parse(sessionStorage.getItem(key) || 'null'); } catch { /* IndexedDB is the fallback. */ }
        if (restored?.id !== key || typeof restored.originalText !== 'string') restored = null;
        try {
          const stored = await getWorkingState(key) as CaptureDraft | undefined;
          if (!stored && await getNote(captureNoteId(key))) {
            if (active) navigate.current.replace(withReturn('/notes/' + captureNoteId(key), safeReturn(restored?.entryContext ?? url.searchParams.get('from'), '/notes')));
            return;
          }
          if (stored?.id === key && typeof stored.originalText === 'string' &&
              (!restored || (stored.chatFinished && !restored.chatFinished))) restored = stored;
        } catch { if (active) setWarning('Local draft storage is unavailable. Keep this page open while editing.'); }
      }
      if (!active) return;
      const lessonId = url.searchParams.get('lessonId') || '';
      const from = url.searchParams.get('from');
      const fallback = captureOrigin(from, lessonId, url.searchParams.get('date'));
      draftId = restored?.id || 'capture-' + (window.crypto.randomUUID?.() ?? (Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)));
      const initial = restored || newCaptureDraft(draftId, lessonId, safeReturn(from, fallback));
      const entryDay = url.searchParams.get('date');
      if (!restored && entryDay && isCalendarDate(entryDay)) initial.selectedDay = entryDay;
      if (!initial.selectedDay && !initial.chosenLessonId) initial.selectedDay = todayLocal();
      initial.entryContext = safeReturn(initial.entryContext, '/notes');
      // Older voice drafts stored a second text field. Restore both in the current editor.
      if (initial.step === 'transcript' || (initial.step === 'capture' && initial.acceptedTranscript?.trim())) {
        initial.originalText = captureOriginal(initial);
        initial.acceptedTranscript = '';
        initial.step = 'capture';
      }
      if (initial.step === 'pick-lesson' || initial.step === 'chat') initial.step = 'capture';
      data.current = initial;
      url.searchParams.set('draft', draftId);
      if (history.state?.captureKey !== draftId || history.state?.captureMark !== 'guard') {
        remember('base');
        remember('guard');
      }
      setDraft(initial);
    }
    function pop(event: PopStateEvent) {
      if (!draftId || event.state?.captureKey !== draftId || event.state.captureMark !== 'base') return;
      event.stopImmediatePropagation();
      if (destination.current) { navigate.current.replace(destination.current); return; }
      remember('guard');
      back.current();
    }
    function links(event: MouseEvent) {
      if (!data.current || leaving.current || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === '_blank' || anchor.hasAttribute('download')) return;
      const target = new URL(anchor.href);
      if (target.origin !== location.origin || target.href === location.href) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      back.current(target.pathname + target.search + target.hash);
    }
    function unload(event: BeforeUnloadEvent) {
      if (data.current?.dirty && !leaving.current) { event.preventDefault(); event.returnValue = ''; }
    }
    window.addEventListener('popstate', pop, true);
    document.addEventListener('click', links, true);
    window.addEventListener('beforeunload', unload);
    if (typeof window.BroadcastChannel === 'function') {
      const channel = new BroadcastChannel('rallynote-finished-tutor');
      finishedChannel.current = channel;
      channel.onmessage = event => {
        const current = data.current;
        if (current && current.id === event.data && !current.chatFinished) {
          void checkCompletion(current.id);
        }
      };
    }
    void load();
    return () => {
      active = false;
      window.removeEventListener('popstate', pop, true);
      document.removeEventListener('click', links, true);
      window.removeEventListener('beforeunload', unload);
      finishedChannel.current?.close();
      finishedChannel.current = null;
    };
  }, [checkCompletion]);

  const update = useCallback((patch: Partial<CaptureDraft>, dirty = true) => {
    if (!data.current || leaving.current) return;
    const finishedNow = !!patch.chatFinished && !data.current.chatFinished;
    const next = { ...data.current, ...patch, dirty: data.current.dirty || dirty };
    data.current = next;
    setDraft(next);
    if (!next.dirty) return;
    rememberDraft(next);
    writes.current = writes.current.then(async () => {
      const completed = await saveWorkingState(next);
      if (completed) adoptCompleted(completed);
      else if (finishedNow) finishedChannel.current?.postMessage(next.id);
    }).catch(() => {
      setWarning('Your draft could not be backed up locally. Keep this page open and retry saving.');
    });
  }, [adoptCompleted]);

  const runChatFinish = useCallback(async (task: () => Promise<void>, signal?: AbortSignal) => {
    const current = data.current;
    if (!current || current.chatFinished || leaving.current || signal?.aborted) return;
    const finish = async () => {
      await writes.current;
      if (await checkCompletion(current.id) || signal?.aborted) return;
      await task();
      // Release the lock only after the generated text and completion flag have reached IndexedDB.
      await writes.current;
    };
    if (navigator.locks) await navigator.locks.request('rallynote-tutor:' + current.id, { signal }, finish);
    else await finish();
  }, [checkCompletion]);

  const discard = useCallback(async (target: string) => {
    const current = data.current;
    if (!current || leaving.current) return;
    await writes.current;
    if (current.dirty) await deleteWorkingState(current.id);
    leave(target);
  }, [leave]);

  return { draft, data, update, writes, discard, leave, warning, runChatFinish };
}
