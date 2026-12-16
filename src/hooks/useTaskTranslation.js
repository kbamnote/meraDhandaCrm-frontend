import { useEffect, useRef, useState } from 'react';
import { dailyTasksApi } from '../services/api';
import { useLang } from '../i18n/LanguageContext';

function taskText(task) {
  const subtasks = Array.isArray(task.subtasks) ? task.subtasks : [];
  return [task.title, task.description, task.reason, task.remarks, task.listTitle, task.managementFeedback,
    ...subtasks.map((item) => item?.title)];
}

function batches(texts) {
  const groups = [];
  let batch = [];
  let size = 0;
  for (const text of texts) {
    if (batch.length === 12 || size + text.length > 5000) {
      groups.push(batch);
      batch = [];
      size = 0;
    }
    batch.push(text);
    size += text.length;
  }
  if (batch.length) groups.push(batch);
  return groups;
}

function textParts(text) {
  const parts = [];
  let rest = text;
  while (rest.length > 3000) {
    const boundary = Math.max(rest.lastIndexOf(' ', 3000), rest.lastIndexOf('\n', 3000));
    const cut = boundary > 1500 ? boundary : 3000;
    parts.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  if (rest.trim()) parts.push(rest);
  return parts;
}

export default function useTaskTranslation(tasks, visible) {
  const { lang } = useLang();
  const [preference, setPreference] = useState(null);
  const [retryCount, setRetryCount] = useState(0);
  const [feedback, setFeedback] = useState({ request: '', loading: false, error: '' });
  const cache = useRef(new Map());
  const enabled = preference?.lang === lang
    ? preference.enabled
    : ['hi', 'gu', 'mr', 'mwr'].includes(lang);
  // A realtime refresh can replace task objects without changing any text.
  const strings = JSON.stringify([...new Set(tasks.flatMap(taskText)
    .filter((text) => typeof text === 'string' && text.trim())
    .flatMap(textParts))]);
  const request = JSON.stringify([lang, strings, retryCount]);

  useEffect(() => {
    if (!visible || !enabled) return;
    const controller = new AbortController();
    const keyFor = (text) => JSON.stringify([lang, text]);
    const missing = JSON.parse(strings).filter((text) => !cache.current.has(keyFor(text)));
    if (!missing.length) {
      setFeedback({ request, loading: false, error: '' });
      return;
    }
    setFeedback({ request, loading: true, error: '' });

    const translateBatch = async (batch, canSplit = true) => {
      try {
        const { translations } = await dailyTasksApi.translate(lang, batch, controller.signal);
        if (controller.signal.aborted) return;
        if (!Array.isArray(translations) || translations.length !== batch.length
            || translations.some((value) => typeof value !== 'string' || !value.trim())) {
          throw new Error('Incomplete translation');
        }
        batch.forEach((text, index) => {
          if (cache.current.size >= 2000) cache.current.delete(cache.current.keys().next().value);
          cache.current.set(keyFor(text), translations[index]);
        });
        setFeedback({ request, loading: true, error: '' });
      } catch (error) {
        if (controller.signal.aborted) return;
        const status = error?.response?.status;
        if (canSplit && batch.length > 1 && (status === 502 || status === 504 || !status)) {
          const middle = Math.ceil(batch.length / 2);
          let failure;
          for (const half of [batch.slice(0, middle), batch.slice(middle)]) {
            if (controller.signal.aborted) return;
            try { await translateBatch(half, false); }
            catch (error) {
              if ([401, 403, 429, 503].includes(error?.response?.status)) throw error;
              failure = error;
            }
          }
          if (failure) throw failure;
          return;
        }
        throw error;
      }
    };

    const translate = async () => {
      let failure;
      for (const batch of batches(missing)) {
        if (controller.signal.aborted) return;
        try { await translateBatch(batch); }
        catch (error) {
          failure = error;
          if ([401, 403, 429, 503].includes(error?.response?.status)) break;
        }
      }
      if (!controller.signal.aborted) {
        setFeedback({ request, loading: false, error: failure
          ? failure?.response?.data?.error || 'Could not translate task text.' : '' });
      }
    };
    translate();
    return () => controller.abort();
  }, [lang, strings, request, visible, enabled]);

  return {
    enabled,
    loading: enabled && visible && feedback.request === request && feedback.loading,
    error: enabled && visible && feedback.request === request ? feedback.error : '',
    toggle: () => setPreference({ lang, enabled: !enabled }),
    retry: () => setRetryCount((n) => n + 1),
    display: (text) => {
      if (!enabled || typeof text !== 'string' || !text.trim()) return text;
      const parts = textParts(text);
      const translated = parts.map((part) => cache.current.get(JSON.stringify([lang, part])));
      return translated.every(Boolean) ? translated.join(' ') : text;
    },
  };
}
