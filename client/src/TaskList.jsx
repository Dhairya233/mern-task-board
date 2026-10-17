import { ACTIONS, LABELS, isOverdue } from './tasks.js';

export default function TaskList({ tasks, onAdvance, onDelete }) {
  if (tasks.length === 0) return <p className="empty">No tasks here yet.</p>;
  return (
    <ul className="tasks">
      {tasks.map((t) => (
        <li key={t.id} className={`task ${t.status}`}>
          <div>
            <strong>{t.title}</strong>
            <span className={`pill status-${t.status}`}>{LABELS[t.status]}</span>
            <span className={`pill ${t.priority}`}>{t.priority}</span>
            {isOverdue(t) && <span className="pill overdue">overdue</span>}
            {t.description && <p>{t.description}</p>}
          </div>
          <div className="actions">
            <button onClick={() => onAdvance(t)} aria-label={`${ACTIONS[t.status]} ${t.title}`}>
              {ACTIONS[t.status]}
            </button>
            <button className="danger" onClick={() => onDelete(t)} aria-label={`Delete ${t.title}`}>
              Delete
            </button>
          </div>
        </li>
      ))}
    </ul>
  );
}
