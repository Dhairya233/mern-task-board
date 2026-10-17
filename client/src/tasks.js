export const STATUSES = ['todo', 'doing', 'done'];
export const LABELS = { todo: 'To do', doing: 'In progress', done: 'Done' };
// what the button on a task does, shown instead of the (confusing) current status
export const ACTIONS = { todo: 'Start', doing: 'Complete', done: 'Reopen' };

export function filterTasks(tasks, { status = 'all', search = '' } = {}) {
  const q = search.trim().toLowerCase();
  return tasks.filter((t) => (status === 'all' || t.status === status) && (!q || t.title.toLowerCase().includes(q)));
}

export function countByStatus(tasks) {
  const counts = { todo: 0, doing: 0, done: 0 };
  for (const t of tasks) if (t.status in counts) counts[t.status] += 1;
  return counts;
}

export const nextStatus = (s) => STATUSES[(STATUSES.indexOf(s) + 1) % STATUSES.length];

export function isOverdue(task, now = new Date()) {
  return Boolean(task.dueDate) && task.status !== 'done' && new Date(task.dueDate) < now;
}
