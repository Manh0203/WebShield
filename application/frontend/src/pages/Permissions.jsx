import { useEffect, useState } from 'react';
import { KeyRound, UserPlus } from 'lucide-react';
import { apiClient, clearAuthSession, normalizeApiError } from '../api/client';

const roles = {
  student: ['Sinh viên', 'Chỉ sử dụng Student Portal.'],
  mod: ['Mod', 'Vận hành SOC và quản lý sinh viên. Không phân quyền hoặc đổi mật khẩu Mod và Admin.'],
  admin: ['Admin', 'Toàn quyền SOC, tạo tài khoản, cấp quyền và quản lý mật khẩu.'],
};

function RoleField({ role, setRole }) {
  return <div>
    <label>Vai trò
      <select value={role} onChange={e => setRole(e.target.value)}>
        {Object.entries(roles).map(([key, [label]]) => <option key={key} value={key}>{label}</option>)}
      </select>
    </label>
    <p>{roles[role][1]}</p>
  </div>;
}

function PasswordFields() {
  return <>
    <label>Mật khẩu mới
      <input type="password" name="password" required minLength={8} maxLength={128}
        autoComplete="new-password" placeholder="Ít nhất 8 ký tự"/>
    </label>
    <label>Nhập lại mật khẩu
      <input type="password" name="confirmation" required minLength={8} maxLength={128} autoComplete="new-password"/>
    </label>
  </>;
}

export default function Permissions({ currentUser, notify, fail }) {
  const [rows, setRows] = useState([]);
  const [selected, setSelected] = useState(null);
  const [mode, setMode] = useState('create');
  const [role, setRole] = useState('student');
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const base = '/admin/users';
  const promotion = mode === 'assign' && selected && role !== selected.role &&
    (role === 'admin' || (role === 'mod' && selected.role === 'student'));

  async function load(query) {
    const result = await apiClient.get(base, { params: { q: query } });
    setRows(result.data.items);
  }
  async function run(task) {
    setBusy(true);
    setError('');
    try { await task(); }
    catch (err) {
      const problem = normalizeApiError(err);
      if (problem.status === 401) fail(problem);
      else setError(problem.message);
    } finally { setBusy(false); }
  }
  useEffect(() => { run(() => load('')); }, []);

  function choose(next, user = null) {
    setSelected(user);
    setMode(next);
    setRole(user?.role || 'student');
    setError('');
  }

  function submit(e) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    const password = data.get('password');
    if (password !== data.get('confirmation')) {
      setError('Hai lần nhập mật khẩu chưa khớp.');
      return;
    }
    if (mode === 'assign' && !window.confirm('Đổi quyền của ' + selected.username + ' thành ' + roles[role][0] + ' và thu hồi mọi phiên?')) return;
    if (mode === 'reset' && !window.confirm('Đặt lại mật khẩu của ' + selected.username + ' và thu hồi mọi phiên?')) return;
    run(async () => {
      let user = selected;
      if (mode === 'self') {
        await apiClient.post('/me/password', {current_password: data.get('current'), new_password: password});
        clearAuthSession();
        window.alert('Mật khẩu đã đổi. Vui lòng đăng nhập lại.');
        window.location.reload();
        return;
      }
      if (mode === 'create') {
        const result = await apiClient.post(base, {
          username: data.get('username').trim(), full_name: data.get('full_name').trim(), password, role,
        });
        user = result.data;
      } else if (mode === 'assign') {
        const result = await apiClient.patch(base + '/' + user.id + '/role',
          {role, ...(promotion ? {new_password: password} : {})});
        user = result.data;
      } else {
        await apiClient.post(base + '/' + user.id + '/password', {new_password: password});
      }
      form.reset();
      notify(mode === 'create' ? 'Đã tạo tài khoản' : mode === 'assign' ? 'Đã cập nhật quyền' : 'Đã đặt lại mật khẩu',
        user.username + ' · ' + roles[user.role][0], 'success');
      choose('assign', user);
      setSearch(user.username);
      await load(user.username);
    });
  }

  return <div className="accounts permission-page grid gap-5 lg:grid-cols-2">
    <section className="sheet">
      <h2>Quản lý quyền truy cập</h2>
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} onClick={() => choose('create')}><UserPlus size={16}/>Tạo tài khoản</button>
        <button className="secondary" disabled={busy} onClick={() => choose('self', currentUser)}><KeyRound size={16}/>Mật khẩu của tôi</button>
      </div>
      <form className="flex items-center gap-2" onSubmit={e => {e.preventDefault();run(() => load(search));}}>
        <input type="search" aria-label="Tìm tài khoản" placeholder="Tên đăng nhập hoặc họ tên" value={search} onChange={e => setSearch(e.target.value)}/>
        <button disabled={busy}>Tìm</button>
      </form>
      <div className="max-h-96 overflow-auto">
        {rows.map(u => <button key={u.id} className="person" aria-pressed={u.id === selected?.id}
          disabled={busy} onClick={() => choose(u.id === currentUser.id ? 'self' : 'assign', u)}>
          <span className="float-right text-xs font-semibold">{roles[u.role][0]}</span>
          <strong>{u.username}</strong>{u.id === currentUser.id ? ' (bạn)' : ''}{!u.is_active ? ' · Đã khóa' : ''}
          <span className="block text-xs mt-1">{u.full_name}</span>
        </button>)}
        {!busy && !rows.length && <p>Không tìm thấy tài khoản.</p>}
        {rows.length === 100 && <p>Hiển thị 100 kết quả đầu tiên. Tìm theo tên để thu hẹp danh sách.</p>}
      </div>
    </section>
    <section className="sheet">
      <h2>{mode === 'create' ? 'Tạo tài khoản' : mode === 'self' ? 'Đổi mật khẩu của tôi' : selected.full_name}</h2>
      {selected && <p>{selected.username} · {roles[selected.role][0]}</p>}
      {selected && mode !== 'self' && <div className="flex flex-wrap gap-2">
        <button className={mode === 'assign' ? '' : 'secondary'} disabled={busy} onClick={() => choose('assign', selected)}>Đổi quyền</button>
        <button className={mode === 'reset' ? '' : 'secondary'} disabled={busy} onClick={() => choose('reset', selected)}>Đặt lại mật khẩu</button>
      </div>}
      <form key={mode + ':' + selected?.id} className="grid gap-3" onSubmit={submit}>
        {mode === 'create' && <>
          <label>Tên đăng nhập<input name="username" autoComplete="off" required minLength={3} maxLength={50} pattern="[a-zA-Z0-9_.\-]+" /></label>
          <label>Họ và tên<input name="full_name" required minLength={2} maxLength={100}/></label>
        </>}
        {(mode === 'create' || mode === 'assign') && <RoleField role={role} setRole={setRole}/>}
        {mode === 'self' && <label>Mật khẩu hiện tại<input name="current" type="password" required autoComplete="current-password"/></label>}
        {promotion && <p>Nâng quyền cần mật khẩu mới, khác mật khẩu hiện tại.</p>}
        {(mode !== 'assign' || promotion) && <PasswordFields/>}
        {mode !== 'create' && <p>Lưu thay đổi sẽ đăng xuất tài khoản này trên mọi thiết bị.</p>}
        {error && <div role="alert" style={{color:'var(--danger)'}}>{error}</div>}
        <button disabled={busy || (mode === 'assign' && role === selected.role)}>
          {{create:'Lưu tài khoản', assign:'Lưu quyền', self:'Đổi mật khẩu', reset:'Lưu mật khẩu'}[mode]}
        </button>
      </form>
    </section>
  </div>;
}
