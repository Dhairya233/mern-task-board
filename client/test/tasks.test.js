import { countByStatus, filterTasks, isOverdue, nextStatus } from '../src/tasks.js';

const tasks = [
  { id: '1', title: 'Write report', status: 'todo' },
  { id: '2', title: 'Buy milk', status: 'doing' },
  { id: '3', title: 'Write tests', status: 'done' },
];

test('filters by status and by search text, case-insensitively', () => {
  expect(filterTasks(tasks, { status: 'done' }).map((t) => t.id)).toEqual(['3']);
  expect(filterTasks(tasks, { search: 'WRITE' }).map((t) => t.id)).toEqual(['1', '3']);
  expect(filterTasks(tasks, { status: 'todo', search: 'write' }).map((t) => t.id)).toEqual(['1']);
  expect(filterTasks(tasks)).toHaveLength(3);
});

test('counts tasks per status', () => {
  expect(countByStatus(tasks)).toEqual({ todo: 1, doing: 1, done: 1 });
});

test('status cycles todo -> doing -> done -> todo', () => {
  expect(nextStatus('todo')).toBe('doing');
  expect(nextStatus('doing')).toBe('done');
  expect(nextStatus('done')).toBe('todo');
});

test('only unfinished tasks past their due date are overdue', () => {
  const now = new Date('2026-06-10');
  expect(isOverdue({ status: 'todo', dueDate: '2026-06-01' }, now)).toBe(true);
  expect(isOverdue({ status: 'done', dueDate: '2026-06-01' }, now)).toBe(false);
  expect(isOverdue({ status: 'todo', dueDate: '2026-07-01' }, now)).toBe(false);
  expect(isOverdue({ status: 'todo', dueDate: null }, now)).toBe(false);
});
