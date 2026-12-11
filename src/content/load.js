// Lazy content loading. Each JSON file becomes its own chunk, cached after first load.
import { applyTranslation } from './translate.js';

const modules = import.meta.glob('../../content/**/*.json');
const cache = new Map();

function loadJson(relative) {
  const key = `../../content/${relative}`;
  const loader = modules[key];
  if (!loader) return null;
  if (!cache.has(key)) {
    const pending = loader()
      .then((m) => m.default)
      .catch((error) => {
        cache.delete(key); // let a retry reach the network again
        throw error;
      });
    cache.set(key, pending);
  }
  return cache.get(key);
}

export function loadRiddles() {
  return loadJson('riddles.json');
}

export async function loadPhotos() {
  return (await loadJson('photos.json')) ?? {};
}

export async function loadSubjects() {
  const { subjects, stages } = await loadJson('subjects.json');
  return { subjects: [...subjects].sort((a, b) => a.order - b.order), stages };
}

export async function loadSubjectIndex(subjectId) {
  const data = loadJson(`subjects/${subjectId}/index.json`);
  if (!data) throw new Error('subject not found');
  return data;
}

const TRANSLATED = new Set(['en', 'de']);
const merged = new Map();

export async function loadTopic(subjectId, topicId, lang) {
  const data = loadJson(`subjects/${subjectId}/${topicId}.json`);
  const topic = await data;
  if (topic?.id !== topicId) throw new Error('topic not found');
  if (!TRANSLATED.has(lang)) return topic;
  const key = `${topicId}.${lang}`;
  if (!merged.has(key)) {
    const translation = await loadJson(`tr/${key}.json`);
    merged.set(key, translation ? applyTranslation(topic, translation, lang) : topic);
  }
  return merged.get(key);
}

export async function loadAllContent() {
  const catalog = await loadSubjects();
  const indexes = {};
  const topics = {};
  for (const subject of catalog.subjects) {
    const index = await loadSubjectIndex(subject.id);
    indexes[subject.id] = index;
    for (const entry of index.topics) {
      if (!entry.available) continue;
      topics[entry.id] = await loadTopic(subject.id, entry.id);
    }
  }
  return { catalog, indexes, topics };
}
