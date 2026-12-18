import {useState, useEffect} from 'react';
import {apiClient, clearAuthSession, normalizeApiError} from '../api/client';

function useAction(notify, fail) {
  const [busy,setBusy] = useState(false);
  async function run(fn) {
    setBusy(true);
    try { await fn(); }
    catch (err) {
      const e = normalizeApiError(err);
      if (e.status === 401) fail(e);
      else notify('Không thể thực hiện', e.message, 'error');
    } finally {setBusy(false)}
  }
  return [busy,run];
}

export function Profile({onUpdate,notify,fail}) {
  const [info,setInfo] = useState(null);
  const [busy,run] = useAction(notify,fail);
  useEffect(()=>{run(async()=>setInfo((await apiClient.get('/me/profile')).data))},[]);
  if(!info) return <p>{busy ? 'Đang tải hồ sơ…' : 'Không tải được hồ sơ. Hãy mở lại mục này.'}</p>;
  function save(e){
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    run(async()=>{
      const {data:user} = await apiClient.patch('/me/profile',{full_name:data.get('name').trim(),email:data.get('email').trim()||null});
      setInfo(user);onUpdate(user);notify('Hồ sơ','Đã lưu thay đổi.','success');
    });
  }
  function change(e){
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    if(data.get('next')!==data.get('repeat')) return notify('Kiểm tra lại','Mật khẩu xác nhận chưa khớp.','error');
    run(async()=>{
      await apiClient.post('/me/password',{current_password:data.get('old'),new_password:data.get('next')});
      clearAuthSession();window.alert('Đã đổi mật khẩu và đăng xuất mọi thiết bị. Vui lòng đăng nhập lại.');window.location.reload();
    });
  }
  return <div className="accounts grid md:grid-cols-2 gap-5">
    <form className="sheet" onSubmit={save}>
      <h2>Thông tin sinh viên</h2>
      <p>Tên đăng nhập · {info.username}</p>
      <label>Họ và tên<input name="name" required minLength={2} maxLength={100} defaultValue={info.full_name}/></label>
      <label>Email liên hệ<input name="email" type="email" maxLength={254} defaultValue={info.email||''}/></label>
      <button disabled={busy}>Lưu thông tin</button>
    </form>
    <form className="sheet" onSubmit={change}>
      <h2>Đổi mật khẩu</h2>
      <p>Sau khi đổi, bạn sẽ đăng xuất khỏi tất cả thiết bị.</p>
      <label>Mật khẩu hiện tại<input name="old" type="password" autoComplete="current-password" required/></label>
      <label>Mật khẩu mới (ít nhất 8 ký tự)<input type="password" name="next" autoComplete="new-password" required minLength={8} maxLength={128}/></label>
      <label>Nhập lại mật khẩu mới<input type="password" name="repeat" autoComplete="new-password" required/></label>
      <button disabled={busy}>Đổi mật khẩu</button>
    </form>
  </div>;
}

export function Accounts({notify,fail}) {
  const [rows,setRows] = useState([]);
  const [q,setQ] = useState('');
  const [user,setUser] = useState(null);
  const [busy,run] = useAction(notify,fail);
  const base = '/admin/students';
  const url = base + '/' + user?.id;
  const search = async()=>setRows((await apiClient.get(base,{params:{q}})).data.items);
  useEffect(()=>{run(search)},[]);
  function act(title,task){
    if(!window.confirm(title + ' — ' + user.username + '?'))return;
    run(async()=>{
      await task();
      notify('Đã thực hiện',title + ' · ' + user.username,'success');
      setUser((await apiClient.get(url)).data);
      await search();
    });
  }
  return <div className="accounts grid lg:grid-cols-[2fr_3fr] gap-5">
    <section className="sheet">
      <h2>Tài khoản sinh viên</h2>
      <form className="flex gap-2 items-center" onSubmit={e=>{e.preventDefault();setUser(null);run(search)}}>
        <input aria-label="Tìm sinh viên" placeholder="Tên đăng nhập hoặc họ tên" value={q} onChange={e=>setQ(e.target.value)}/>
        <button disabled={busy}>Tìm</button>
      </form>
      <div className="max-h-96 overflow-y-auto">
        {rows.map(u=><button key={u.id} disabled={busy} className="person" aria-pressed={u.id===user?.id}
          onClick={()=>run(async()=>{setUser((await apiClient.get(base+'/'+u.id)).data)})}>
          <strong>{u.username}</strong> · {u.full_name} {!u.is_active && ' · Đã khóa'}
        </button>)}
        {!busy && !rows.length && <p>Không có kết quả.</p>}
      </div>
      {rows.length===100 && <p>Đang hiển thị 100 kết quả đầu. Nhập thêm từ khóa để thu hẹp.</p>}
    </section>
    {!user ? <section className="sheet"><h2>Chi tiết tài khoản</h2><p>Chọn sinh viên để quản lý quyền truy cập và học phần.</p></section> :
    <section key={user.id} className="sheet">
      <h2>{user.full_name} · {user.username}</h2>
      <p>{user.email || 'Chưa có email'} · {user.is_active?'Đang hoạt động':'Đã khóa'}</p>
      <div className="flex flex-wrap gap-2">
        <button disabled={busy} onClick={()=>act('Thu hồi tất cả phiên',()=>apiClient.delete(url+'/sessions'))}>Thu hồi tất cả phiên</button>
        <button className="caution" disabled={busy} onClick={()=>act(user.is_active?'Khóa tài khoản và thu hồi mọi phiên':'Mở khóa tài khoản',()=>apiClient.patch(url,{is_active:!user.is_active}))}>{user.is_active?'Khóa tài khoản':'Mở khóa tài khoản'}</button>
      </div>
      <form key={user.username} onSubmit={e=>{
        e.preventDefault();
        const username=new FormData(e.currentTarget).get('username').trim().toLowerCase();
        if(username!==user.username)act('Đổi tên đăng nhập thành '+username+' và thu hồi mọi phiên',()=>apiClient.put(url+'/username',{username}));
      }}>
        <label>Tên đăng nhập<input name="username" defaultValue={user.username} required minLength={3} maxLength={50} pattern="[a-zA-Z0-9_.\-]+" /></label>
        <button disabled={busy}>Đổi tên đăng nhập</button>
      </form>
      <form onSubmit={e=>{
        e.preventDefault();const form=e.currentTarget;
        const new_password=new FormData(form).get('password');
        act('Đặt lại mật khẩu và thu hồi mọi phiên',async()=>{await apiClient.post(url+'/password',{new_password});form.reset()});
      }}>
        <label>Mật khẩu mới (ít nhất 8 ký tự)<input type="password" autoComplete="new-password" required name="password" minLength={8} maxLength={128}/></label>
        <button disabled={busy}>Đặt lại mật khẩu</button>
      </form>
      <h2>Học phần đã đăng ký</h2>
      {!user.registrations.length && <p>Chưa đăng ký học phần nào.</p>}
      {user.registrations.map(r=><div key={r.id} className="flex items-center gap-2 justify-between">
        <span>{r.code} · {r.name}</span>
        <button className="caution" disabled={busy} onClick={()=>act('Loại khỏi '+r.code+' và xét hàng đợi',()=>apiClient.delete(url+'/registrations/'+r.id))}>Loại khỏi lớp</button>
      </div>)}
    </section>}
  </div>
}
