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
    if (batch.length === 20 || size + text.length > 8000) {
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
    .filter((text) => typeof text === 'string' && text.trim() && text.length <= 4000))]);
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

    const translate = async () => {
      try {
        for (const batch of batches(missing)) {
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
        }
        setFeedback({ request, loading: false, error: '' });
      } catch (error) {
        if (controller.signal.aborted) return;
        setFeedback({ request, loading: false, error: error?.response?.data?.error || 'Could not translate task text.' });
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
    display: (text) => (enabled && cache.current.get(JSON.stringify([lang, text]))) || text,
  };
}
