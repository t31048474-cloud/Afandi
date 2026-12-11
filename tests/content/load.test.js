import { test, expect } from 'vitest';
import { loadSubjects, loadSubjectIndex, loadTopic, loadAllContent } from '../../src/content/load.js';
import { validateContent } from '../../src/content/schema.js';

test('loadSubjects returns 14 subjects sorted by order and 4 stages', async () => {
  const { subjects, stages } = await loadSubjects();
  expect(subjects).toHaveLength(14);
  expect(subjects.map((s) => s.order)).toEqual([...subjects.map((s) => s.order)].sort((a, b) => a - b));
  expect(Object.keys(stages).sort()).toEqual(['maktab', 'respublika', 'tuman', 'viloyat']);
});

test('loadSubjectIndex lists the first mathematics topic', async () => {
  const index = await loadSubjectIndex('matematika');
  expect(index.subject).toBe('matematika');
  expect(index.topics.map((t) => t.id)).toContain('mat.alg.lin-eq');
});

test('loadTopic rejects for an unknown topic', async () => {
  await expect(loadTopic('matematika', 'nope')).rejects.toThrow('topic not found');
});

test('all shipped content is valid', async () => {
  const content = await loadAllContent();
  expect(validateContent(content).errors).toEqual([]);
});
