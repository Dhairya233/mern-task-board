import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../src/App.jsx';
import { setToken } from '../src/api.js';

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const task = (over = {}) => ({ id: '1', title: 'Write report', status: 'todo', priority: 'medium', ...over });

beforeEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});

function mockApi(handler) {
  const fetchMock = vi.fn(async (url, init = {}) => handler(url.replace('/api', ''), init.method ?? 'GET', init));
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

test('shows the login form when there is no saved session', () => {
  mockApi(() => json(500, null));
  render(<App />);
  expect(screen.getByRole('button', { name: /log in/i })).toBeInTheDocument();
});

test('logging in stores the token, loads the tasks and shows them', async () => {
  const fetchMock = mockApi((path, method) => {
    if (path === '/auth/login') return json(200, { token: 'tok', user: { id: 'u' } });
    if (path === '/tasks' && method === 'GET') return json(200, [task()]);
    return json(404, null);
  });
  render(<App />);
  await userEvent.type(screen.getByLabelText(/email/i), 'ana@example.com');
  await userEvent.type(screen.getByLabelText(/password/i), 'correct horse');
  await userEvent.click(screen.getByRole('button', { name: /log in/i }));
  expect(await screen.findByText('Write report')).toBeInTheDocument();
  expect(sessionStorage.getItem('taskboard.token')).toBe('tok');
  const authed = fetchMock.mock.calls.find(([url]) => url === '/api/tasks');
  expect(authed[1].headers.Authorization).toBe('Bearer tok');
});

test('a wrong password shows a friendly message and does not log in', async () => {
  mockApi(() => json(401, { error: 'invalid_credentials' }));
  render(<App />);
  await userEvent.type(screen.getByLabelText(/email/i), 'ana@example.com');
  await userEvent.type(screen.getByLabelText(/password/i), 'wrong password');
  await userEvent.click(screen.getByRole('button', { name: /log in/i }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/wrong email or password/i);
  expect(sessionStorage.getItem('taskboard.token')).toBeNull();
});

test('adding a task puts it at the top of the list', async () => {
  setToken('tok');
  mockApi((path, method, init) => {
    if (path === '/tasks' && method === 'GET') return json(200, [task()]);
    if (path === '/tasks' && method === 'POST') return json(201, task({ id: '2', title: JSON.parse(init.body).title }));
    return json(404, null);
  });
  render(<App />);
  await screen.findByText('Write report');
  await userEvent.type(screen.getByLabelText(/new task title/i), 'Buy milk');
  await userEvent.click(screen.getByRole('button', { name: 'Add' }));
  const items = await screen.findAllByRole('listitem');
  expect(items[0]).toHaveTextContent('Buy milk');
});

test('a failed update shows an error instead of failing silently', async () => {
  setToken('tok');
  mockApi((path, method) => (method === 'GET' ? json(200, [task()]) : json(500, { error: 'server_error' })));
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: /start write report/i }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/could not update/i);
  expect(screen.getByText('Write report')).toBeInTheDocument();
});

test('an expired session (401) sends the user back to the login form', async () => {
  setToken('stale');
  mockApi((path, method) => (method === 'GET' ? json(200, [task()]) : json(401, { error: 'invalid_token' })));
  render(<App />);
  await userEvent.click(await screen.findByRole('button', { name: /delete write report/i }));
  await waitFor(() => expect(screen.getByRole('button', { name: /log in/i })).toBeInTheDocument());
  expect(sessionStorage.getItem('taskboard.token')).toBeNull();
});

test('logging out clears the token and the tasks from the screen', async () => {
  setToken('tok');
  mockApi(() => json(200, [task()]));
  render(<App />);
  await screen.findByText('Write report');
  await userEvent.click(screen.getByRole('button', { name: /log out/i }));
  expect(screen.queryByText('Write report')).not.toBeInTheDocument();
  expect(sessionStorage.getItem('taskboard.token')).toBeNull();
});
