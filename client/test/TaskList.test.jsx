import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import TaskList from '../src/TaskList.jsx';

const tasks = [
  { id: '1', title: 'Write report', status: 'todo', priority: 'high', description: 'for Friday' },
  { id: '2', title: 'Old chore', status: 'todo', priority: 'low', dueDate: '2000-01-01' },
];

test('shows tasks, priorities and an overdue badge', () => {
  render(<TaskList tasks={tasks} onAdvance={() => {}} onDelete={() => {}} />);
  expect(screen.getByText('Write report')).toBeInTheDocument();
  expect(screen.getByText('for Friday')).toBeInTheDocument();
  expect(screen.getByText('high')).toBeInTheDocument();
  expect(screen.getAllByText('overdue')).toHaveLength(1);
});

test('buttons call the handlers with the right task', async () => {
  const onAdvance = vi.fn();
  const onDelete = vi.fn();
  render(<TaskList tasks={tasks} onAdvance={onAdvance} onDelete={onDelete} />);
  await userEvent.click(screen.getByRole('button', { name: /start write report/i }));
  await userEvent.click(screen.getByRole('button', { name: /delete old chore/i }));
  expect(onAdvance).toHaveBeenCalledWith(tasks[0]);
  expect(onDelete).toHaveBeenCalledWith(tasks[1]);
});

test('each task shows its status and the button says what it will do', () => {
  const all = [
    { id: 'a', title: 'A', status: 'todo', priority: 'low' },
    { id: 'b', title: 'B', status: 'doing', priority: 'low' },
    { id: 'c', title: 'C', status: 'done', priority: 'low' },
  ];
  render(<TaskList tasks={all} onAdvance={() => {}} onDelete={() => {}} />);
  expect(screen.getByRole('button', { name: 'Start A' })).toHaveTextContent('Start');
  expect(screen.getByRole('button', { name: 'Complete B' })).toHaveTextContent('Complete');
  expect(screen.getByRole('button', { name: 'Reopen C' })).toHaveTextContent('Reopen');
  expect(screen.getAllByText(/^(To do|In progress|Done)$/)).toHaveLength(3);
});

test('shows a friendly message when there is nothing to show', () => {
  render(<TaskList tasks={[]} onAdvance={() => {}} onDelete={() => {}} />);
  expect(screen.getByText(/no tasks here yet/i)).toBeInTheDocument();
});
