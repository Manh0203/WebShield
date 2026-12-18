import { useEffect, useState } from 'react';
import {
  Database,
  Lock,
  Play,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Terminal,
  X,
  Zap,
} from 'lucide-react';
import { getActionMeta } from '../utils/formatters';

export function EventForensicDrawer({ theme, event, onClose, onBlockIp }) {
  const actionMeta = getActionMeta(event.action, theme);

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex justify-end">
      <div
        style={{ backgroundColor: theme.card, borderColor: theme.border }}
        className="w-full max-w-lg h-full border-l shadow-2xl flex flex-col justify-between overflow-y-auto"
      >
        <div className="p-6 space-y-5">
          <div
            style={{ borderColor: theme.border }}
            className="flex items-start justify-between gap-3 pb-4 border-b"
          >
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono font-bold" style={{ color: theme.primary }}>
                  EVENT #{event.id}
                </span>
                <span
                  style={actionMeta.style}
                  className="px-2 py-0.5 rounded text-[10px] font-mono font-bold border"
                >
                  {actionMeta.label}
                </span>
              </div>
              <h3 className="text-lg font-bold mt-1" style={{ color: theme.ink }}>
                Chi tiết sự kiện
              </h3>
              <p className="text-xs font-mono mt-0.5" style={{ color: theme.inkMuted }}>
                {event.type} · {event.source}
              </p>
            </div>
            <button onClick={onClose} style={{ color: theme.inkMuted }} className="p-1.5 rounded-lg">
              <X className="w-5 h-5" />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div
              style={{ backgroundColor: theme.recessed, borderColor: theme.border }}
              className="p-3 rounded-xl border"
            >
              <span style={{ color: theme.inkSubtle }} className="block">
                IP nguồn
              </span>
              <span className="font-mono font-bold text-sm mt-0.5 block" style={{ color: theme.ink }}>
                {event.ip}
              </span>
            </div>
            <div
              style={{ backgroundColor: theme.recessed, borderColor: theme.border }}
              className="p-3 rounded-xl border"
            >
              <span style={{ color: theme.inkSubtle }} className="block">
                Điểm rủi ro
              </span>
              <span className="font-mono font-bold text-sm mt-0.5 block" style={{ color: theme.vermilion }}>
                {event.risk_score} / 100
              </span>
            </div>
            <div
              style={{ backgroundColor: theme.recessed, borderColor: theme.border }}
              className="p-3 rounded-xl border"
            >
              <span style={{ color: theme.inkSubtle }} className="block">
                Nguồn ghi nhận
              </span>
              <span className="font-mono font-semibold mt-0.5 block uppercase" style={{ color: theme.ink }}>
                {event.source} ({event.rule_id || 'N/A'})
              </span>
            </div>
            <div
              style={{ backgroundColor: theme.recessed, borderColor: theme.border }}
              className="p-3 rounded-xl border"
            >
              <span style={{ color: theme.inkSubtle }} className="block">
                Tài khoản
              </span>
              <span className="font-mono font-semibold mt-0.5 block" style={{ color: theme.ink }}>
                {event.username || 'anonymous'}
              </span>
            </div>
          </div>

          <div
            style={{ backgroundColor: theme.terminalBg, color: theme.terminalText }}
            className="p-3.5 rounded-xl font-mono text-xs overflow-x-auto"
          >
            <span style={{ color: theme.forest }} className="font-bold mr-2">
              {event.method || 'GET'}
            </span>
            <span>{event.path}</span>
          </div>
          <section className="text-sm">
            <h4 className="font-semibold mb-2">Ngữ cảnh yêu cầu</h4>
            <dl className="grid grid-cols-[105px_1fr] gap-2 break-words">
              {[['Giao thức',event.protocol],['HTTP',event.status],['IP nguồn',event.ip],['Thời điểm',event.time && new Date(event.time).toLocaleString('vi-VN')],['Mã đối chiếu',event.request_id],['Mã luật',event.rule_id],['Tác nhân',event.user_agent],['Lý do',event.rule_msg || event.reasons?.map(r=>r.detail).join(' · ') || (event.action==='allowed'?'Yêu cầu được phép':'')]].map(([label,value])=>
                <div key={label} className="contents"><dt style={{color:theme.inkMuted}}>{label}</dt><dd className="min-w-0" style={{overflowWrap:'anywhere'}}>{value || 'Chưa ghi nhận'}</dd></div>)}
            </dl>
          </section>
          <div>
            <h4
              style={{ color: theme.inkSubtle }}
              className="text-xs font-bold uppercase tracking-wider mb-2.5"
            >
              Cách tính điểm rủi ro
            </h4>
            <div className="space-y-2.5">
              {(event.reasons || []).length === 0 ? (
                <div
                  style={{ backgroundColor: theme.recessed, borderColor: theme.border, color: theme.inkMuted }}
                  className="p-3 rounded-xl border text-xs"
                >
                  Không có điểm bất thường được ghi nhận cho sự kiện này.
                </div>
              ) : (
                (event.reasons || []).map((r, i) => (
                  <div
                    key={i}
                    style={{ backgroundColor: theme.recessed, borderColor: theme.border }}
                    className="p-3 rounded-xl border"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-mono font-bold" style={{ color: theme.ink }}>
                        {r.rule}
                      </span>
                      <span
                        style={{
                          backgroundColor: theme.vermilionSoft,
                          color: theme.vermilion,
                          borderColor: theme.vermilionBorder,
                        }}
                        className="px-2 py-0.5 rounded font-mono font-bold border"
                      >
                        +{r.points} pts
                      </span>
                    </div>
                    <p className="text-xs mt-1" style={{ color: theme.inkMuted }}>
                      {r.detail}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>

          <div
            style={{
              backgroundColor: theme.ochreSoft,
              borderColor: theme.ochreBorder,
              color: theme.ochre,
            }}
            className="p-4 rounded-xl border text-xs"
          >
            <p className="font-bold flex items-center gap-1.5">
              <ShieldAlert className="w-4 h-4" />
              Khuyến nghị xử lý
            </p>
            <p className="mt-1 leading-relaxed" style={{ color: theme.ink }}>
              {event.recommendation || 'Chặn IP nguồn tạm thời và giám sát các phiên liên quan.'}
            </p>
          </div>
        </div>

        <div
          style={{ borderColor: theme.border, backgroundColor: theme.recessed }}
          className="p-4 border-t flex items-center justify-between gap-3"
        >
          <button
            onClick={onClose}
            style={{ backgroundColor: theme.card, color: theme.ink, borderColor: theme.border }}
            className="px-4 py-2 rounded-xl text-xs font-semibold border"
          >
            Đóng
          </button>
          <button
            onClick={() =>
              onBlockIp(
                event.ip,
                `${(event.type || 'THREAT').toUpperCase()} (${event.rule_id || 'POLICY'}) trên ${event.path}`
              )
            }
            style={{ backgroundColor: theme.vermilion, color: '#FFFFFF' }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold"
          >
            <Lock className="w-3.5 h-3.5" />
            Chặn IP ({event.ip})
          </button>
        </div>
      </div>
    </div>
  );
}

export function LoginModal({ theme, onClose, onLogin, onSignup }) {
  const [mode, setMode] = useState('login');
  const [username, setUsername] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (mode === 'signup' && password !== confirmPassword) {
      setErrorMsg('Mật khẩu xác nhận chưa khớp.');
      return;
    }
    setSubmitting(true);
    setErrorMsg('');
    try {
      const res = mode === 'login'
        ? await onLogin(username, password)
        : await onSignup({ username, full_name: fullName, password });
      if (!res.ok && res.error) setErrorMsg(res.error);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        style={{ backgroundColor: theme.card, borderColor: theme.borderStrong }}
        className="rounded-2xl border max-w-md w-full p-6 shadow-xl"
      >
        <div
          style={{ borderColor: theme.border }}
          className="flex items-center justify-between pb-4 border-b"
        >
          <div className="flex items-center gap-2.5">
            <div
              style={{ backgroundColor: theme.primary, color: theme.primaryText }}
              className="w-8 h-8 rounded-lg flex items-center justify-center"
            >
              <Shield className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-base font-bold" style={{ color: theme.ink }}>
                {mode === 'login' ? 'Đăng nhập WebShield AI' : 'Tạo tài khoản sinh viên'}
              </h3>
              <p className="text-[11px] font-mono" style={{ color: theme.inkMuted }}>
                {mode === 'login' ? 'POST /api/auth/login' : 'POST /api/auth/register'}
              </p>
            </div>
          </div>
          <button onClick={onClose} style={{ color: theme.inkMuted }}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl mt-5" style={{ backgroundColor: theme.recessed }}>
          {[
            ['login', 'Đăng nhập'],
            ['signup', 'Tạo tài khoản'],
          ].map(([value, label]) => (
            <button key={value} type="button" onClick={() => { setMode(value); setErrorMsg(''); }}
              aria-pressed={mode === value}
              style={{ backgroundColor: mode === value ? theme.card : 'transparent', color: mode === value ? theme.ink : theme.inkMuted }}
              className="py-2 rounded-lg text-sm font-semibold">
              {label}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit} className="space-y-3 mt-4">
          {mode === 'signup' && (
            <div>
              <label htmlFor="signup-full-name" className="block text-xs font-semibold mb-1" style={{ color: theme.ink }}>Họ và tên</label>
              <input id="signup-full-name" autoComplete="name" required minLength={2} maxLength={100} value={fullName} onChange={(e) => setFullName(e.target.value)}
                style={{ backgroundColor: theme.recessed, borderColor: theme.border, color: theme.ink }}
                className="w-full px-3.5 py-2.5 text-sm border rounded-xl focus:outline-none focus:ring-2" />
            </div>
          )}
          <div>
            <label htmlFor="auth-username" className="block text-xs font-semibold mb-1" style={{ color: theme.ink }}>Tên đăng nhập</label>
            <input
              id="auth-username"
              type="text"
              autoComplete="username"
              required
              minLength={mode === 'signup' ? 3 : 1}
              maxLength={50}
              pattern={mode === 'signup' ? '[A-Za-z0-9_.-]+' : undefined}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              style={{
                backgroundColor: theme.recessed,
                borderColor: theme.border,
                color: theme.ink,
              }}
              className="w-full px-3.5 py-2.5 text-sm border rounded-xl focus:outline-none focus:ring-2"
            />
          </div>

          <div>
            <label htmlFor="auth-password" className="block text-xs font-semibold mb-1" style={{ color: theme.ink }}>Mật khẩu</label>
            <input
              id="auth-password"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              required
              minLength={mode === 'signup' ? 8 : 1}
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{
                backgroundColor: theme.recessed,
                borderColor: theme.border,
                color: theme.ink,
              }}
              className="w-full px-3.5 py-2.5 text-sm border rounded-xl focus:outline-none focus:ring-2"
            />
          </div>

          {mode === 'signup' && <div>
            <label htmlFor="auth-confirm-password" className="block text-xs font-semibold mb-1" style={{ color: theme.ink }}>Nhập lại mật khẩu</label>
            <input id="auth-confirm-password" type="password" autoComplete="new-password" required minLength={8} maxLength={128}
              value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)}
              style={{ backgroundColor: theme.recessed, borderColor: theme.border, color: theme.ink }}
              className="w-full px-3.5 py-2.5 text-sm border rounded-xl focus:outline-none focus:ring-2" />
          </div>}

          {errorMsg && (
            <div
              style={{
                backgroundColor: theme.vermilionSoft,
                borderColor: theme.vermilionBorder,
                color: theme.vermilion,
              }}
              className="p-3 rounded-xl border text-xs"
            >
              {errorMsg}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            style={{ backgroundColor: theme.primary, color: theme.primaryText }}
            className="w-full py-2.5 rounded-xl text-sm font-semibold hover:opacity-95 transition-opacity disabled:opacity-60"
          >
            {submitting ? 'Đang xử lý...' : mode === 'login' ? 'Đăng nhập' : 'Tạo tài khoản'}
          </button>
        </form>
        <p className="text-center text-xs mt-4" style={{ color: theme.inkMuted }}>
          {mode === 'signup' ? 'Đăng ký công khai chỉ tạo tài khoản sinh viên.' : 'Quản trị viên đăng nhập bằng tài khoản được cấp.'}
        </p>
      </div>
    </div>
  );
}

export function AttackSimulatorModal({ theme, onClose, onSimulate, mode, apiOnline }) {
  const [runningScenario, setRunningScenario] = useState(null);

  const scenarios = [
    {
      id: 'sqli',
      badge: 'Edge WAF · Rule 942100',
      badgeStyle: {
        backgroundColor: theme.vermilionSoft,
        color: theme.vermilion,
        borderColor: theme.vermilionBorder,
      },
      title: 'SQL Injection (Rule 942100)',
      endpoint: "GET /api/courses?q=' OR 1=1--",
      desc: 'Gửi truy vấn SQLi qua Gateway:8080. ModSecurity + OWASP CRS 4.31.0 sẽ chặn ngay lập tức và Log Adapter ghi nhận vào Admin Dashboard.',
    },
    {
      id: 'xss',
      badge: 'Edge WAF · Rule 941100',
      badgeStyle: {
        backgroundColor: theme.vermilionSoft,
        color: theme.vermilion,
        borderColor: theme.vermilionBorder,
      },
      title: 'XSS Attack (Rule 941100)',
      endpoint: 'GET /api/courses?q=<script>alert(1)</script>',
      desc: 'Kiểm thử bộ lọc OWASP CRS chống chèn mã độc JavaScript tại lớp Reverse Proxy.',
    },
    {
      id: 'bot',
      badge: 'Backend Risk Engine · Score 70–92',
      badgeStyle: {
        backgroundColor: theme.ochreSoft,
        color: theme.ochre,
        borderColor: theme.ochreBorder,
      },
      title: 'Course Registration Bot Burst',
      endpoint: 'POST /api/registrations (Burst)',
      desc: 'Gửi hàng loạt yêu cầu đăng ký học phần với khoảng cách đều. Backend Risk Engine sẽ kích hoạt thử thách 429 CHALLENGE_REQUIRED.',
    },
    {
      id: 'bruteforce',
      badge: 'Auth Protection · Rule AUTH-108',
      badgeStyle: {
        backgroundColor: theme.petrolSoft,
        color: theme.petrol,
        borderColor: theme.petrolBorder,
      },
      title: 'Login Brute-Force Attack',
      endpoint: 'POST /api/auth/login (sv001)',
      desc: 'Gửi 6 lần đăng nhập sai liên tiếp. Hệ thống trả về 429 TOO_MANY_REQUESTS và gửi cảnh báo tới Student Security Center.',
    },
  ];

  const handleRun = async (id) => {
    setRunningScenario(id);
    await onSimulate(id);
    setRunningScenario(null);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        style={{ backgroundColor: theme.card, borderColor: theme.borderStrong }}
        className="rounded-2xl border max-w-2xl w-full p-6 shadow-xl"
      >
        <div
          style={{ borderColor: theme.border }}
          className="flex items-start justify-between gap-3 pb-4 border-b"
        >
          <div>
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4" style={{ color: theme.vermilion }} />
              <h3 className="text-base font-bold" style={{ color: theme.ink }}>
                WebShield AI — Live Attack Simulator
              </h3>
            </div>
            <p className="text-xs mt-1" style={{ color: theme.inkMuted }}>
              {apiOnline
                ? 'Đang kết nối Live API: các kịch bản sẽ gửi HTTP request thật qua Gateway/Backend.'
                : 'Preview Mode: đang chạy mô phỏng cục bộ (chưa kết nối Backend).'}
            </p>
          </div>
          <button onClick={onClose} style={{ color: theme.inkMuted }}>
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-4">
          {scenarios.map((sc) => (
            <div
              key={sc.id}
              style={{ backgroundColor: theme.recessed, borderColor: theme.border }}
              className="p-4 rounded-xl border flex flex-col justify-between"
            >
              <div>
                <span
                  style={sc.badgeStyle}
                  className="inline-block px-2 py-0.5 rounded text-[10px] font-mono font-bold border"
                >
                  {sc.badge}
                </span>
                <h4 className="text-sm font-bold mt-2" style={{ color: theme.ink }}>
                  {sc.title}
                </h4>
                <code
                  style={{
                    backgroundColor: theme.card,
                    borderColor: theme.border,
                    color: theme.ink,
                  }}
                  className="block text-[11px] font-mono border px-2 py-1 rounded mt-1.5 truncate"
                >
                  {sc.endpoint}
                </code>
                <p className="text-xs mt-2 leading-relaxed" style={{ color: theme.inkMuted }}>
                  {sc.desc}
                </p>
              </div>

              <button
                onClick={() => handleRun(sc.id)}
                disabled={runningScenario !== null}
                style={{ backgroundColor: theme.primary, color: theme.primaryText }}
                className="mt-4 w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold hover:opacity-95 transition-opacity disabled:opacity-60"
              >
                <Play className="w-3.5 h-3.5" />
                {runningScenario === sc.id ? 'Đang thực thi...' : 'Chạy Kịch Bản Này'}
              </button>
            </div>
          ))}
        </div>

        <div
          style={{ borderColor: theme.border, color: theme.inkMuted }}
          className="mt-4 pt-3 border-t flex items-center justify-between text-[11px] font-mono"
        >
          <span>
            Active Policy Mode:{' '}
            <strong style={{ color: theme.ink }} className="uppercase">
              {mode}
            </strong>
          </span>
          <span>Mọi sự kiện đều được ghi vào /api/admin/events</span>
        </div>
      </div>
    </div>
  );
}

export function SecurityErrorModal({ theme, modal, onClose, onVerifyChallenge }) {
  const [selectedIcons, setSelectedIcons] = useState([]);
  const [challengeError, setChallengeError] = useState('');
  const [secondsLeft, setSecondsLeft] = useState(modal.retryAfter || 15);
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    if (modal.type !== 'TOO_MANY_REQUESTS') return;
    const timer = setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [modal.type]);

  const challengeGrid = [
    { id: 1, icon: Shield },
    { id: 2, icon: Database },
    { id: 3, icon: Terminal },
    { id: 4, icon: ShieldCheck },
  ];

  const toggleGridItem = (id) => {
    setChallengeError('');
    setSelectedIcons((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleVerify = async () => {
    const isCorrect =
      selectedIcons.length === 2 && selectedIcons.includes(1) && selectedIcons.includes(4);
    if (!isCorrect) {
      setChallengeError('Vui lòng chọn đúng 2 biểu tượng Chiếc Khiên (ô 1 và ô 4).');
      setSelectedIcons([]);
      return;
    }
    setVerifying(true);
    await onVerifyChallenge(selectedIcons);
    setVerifying(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
      <div
        style={{ backgroundColor: theme.card, borderColor: theme.borderStrong }}
        className="rounded-2xl border max-w-md w-full p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between">
          <span
            style={
              modal.type === 'BLOCKED' || modal.type === 'FORBIDDEN'
                ? {
                    backgroundColor: theme.vermilionSoft,
                    color: theme.vermilion,
                    borderColor: theme.vermilionBorder,
                  }
                : {
                    backgroundColor: theme.ochreSoft,
                    color: theme.ochre,
                    borderColor: theme.ochreBorder,
                  }
            }
            className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold border"
          >
            {modal.type}
          </span>
          <span className="text-[11px] font-mono" style={{ color: theme.inkSubtle }}>
            Rule: {modal.ruleId}
          </span>
        </div>

        <h3 className="text-base font-bold mt-3" style={{ color: theme.ink }}>
          {modal.title}
        </h3>
        <p className="text-xs mt-1.5 leading-relaxed" style={{ color: theme.inkMuted }}>
          {modal.message}
        </p>

        {modal.evidence && (
          <section
            aria-label="Simulation evidence"
            style={{ backgroundColor: theme.recessed, borderColor: theme.border }}
            className="mt-4 rounded-xl border p-3.5 space-y-2"
          >
            <div className="flex items-center justify-between gap-3">
              <strong className="text-xs" style={{ color: theme.ink }}>Đối chiếu request</strong>
              <span
                style={{
                  color: modal.evidence.mode === 'live' ? theme.forest : theme.ochre,
                  backgroundColor: modal.evidence.mode === 'live' ? theme.forestSoft : theme.ochreSoft,
                }}
                className="px-2 py-1 rounded-md text-[10px] font-mono font-bold"
              >
                {modal.evidence.mode === 'live' ? 'HTTP THẬT' : 'CHỈ MÔ PHỎNG'}
              </span>
            </div>
            {modal.evidence.mode === 'live' ? (
              <>
                <p className="text-[11px] leading-relaxed" style={{ color: theme.inkMuted }}>
                  Request đã được gửi qua Gateway đang chạy. Kết quả bên dưới lấy từ HTTP response thực tế.
                </p>
                <div className="text-[11px] font-mono break-all" style={{ color: theme.ink }}>
                  {modal.evidence.method} {modal.evidence.url}
                </div>
                <div className="grid grid-cols-2 gap-2 text-[11px]">
                  <div><span style={{ color: theme.inkSubtle }}>HTTP response</span><br /><strong style={{ color: theme.vermilion }}>{modal.evidence.status || 'Error'}</strong></div>
                  <div><span style={{ color: theme.inkSubtle }}>Lớp xử lý</span><br /><strong style={{ color: theme.ink }}>{modal.evidence.layer}</strong></div>
                  <div><span style={{ color: theme.inkSubtle }}>Backend nhận request</span><br /><strong style={{ color: theme.ink }}>{modal.evidence.backendReached ? 'Có' : 'Không — Gateway đã chặn'}</strong></div>
                  {modal.evidence.requestCount && <div><span style={{ color: theme.inkSubtle }}>Số request trước khi chặn</span><br /><strong style={{ color: theme.ink }}>{modal.evidence.requestCount}</strong></div>}
                  {modal.evidence.requestId && <div className="col-span-2"><span style={{ color: theme.inkSubtle }}>Request ID</span><br /><strong style={{ color: theme.ink }}>{modal.evidence.requestId}</strong></div>}
                </div>
              </>
            ) : (
              <p className="text-[11px] leading-relaxed" style={{ color: theme.inkMuted }}>
                Không gửi HTTP request. Kết quả này chỉ được tạo cục bộ vì backend đang ngoại tuyến.
              </p>
            )}
          </section>
        )}

        {modal.type === 'CHALLENGE_REQUIRED' && (
          <div
            style={{ backgroundColor: theme.recessed, borderColor: theme.border }}
            className="mt-4 p-4 rounded-xl border"
          >
            <p className="text-xs font-semibold mb-2.5" style={{ color: theme.ink }}>
              Xác minh bảo mật: Chọn{' '}
              <span style={{ color: theme.primary }} className="underline">
                2 biểu tượng Chiếc Khiên (Shield)
              </span>{' '}
              bên dưới
            </p>
            <div className="grid grid-cols-4 gap-2">
              {challengeGrid.map((item) => {
                const Icon = item.icon;
                const active = selectedIcons.includes(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => toggleGridItem(item.id)}
                    style={
                      active
                        ? {
                            backgroundColor: theme.primarySoft,
                            borderColor: theme.primary,
                            color: theme.primary,
                          }
                        : {
                            backgroundColor: theme.card,
                            borderColor: theme.border,
                            color: theme.inkMuted,
                          }
                    }
                    className="p-3 rounded-xl border-2 flex flex-col items-center justify-center gap-1 transition-all"
                  >
                    <Icon className="w-5 h-5" />
                  </button>
                );
              })}
            </div>

            {challengeError && (
              <p className="text-[11px] mt-2 font-medium" style={{ color: theme.vermilion }}>
                {challengeError}
              </p>
            )}

            <button
              onClick={handleVerify}
              disabled={verifying}
              style={{ backgroundColor: theme.primary, color: theme.primaryText }}
              className="mt-3 w-full py-2 rounded-xl text-xs font-semibold hover:opacity-95 transition-opacity disabled:opacity-60"
            >
              {verifying ? 'Đang xác minh...' : 'Xác Nhận Không Phải Bot'}
            </button>
          </div>
        )}

        {modal.type === 'TOO_MANY_REQUESTS' && (
          <div
            style={{
              backgroundColor: theme.ochreSoft,
              borderColor: theme.ochreBorder,
              color: theme.ochre,
            }}
            className="mt-4 p-4 rounded-xl border flex items-center justify-between"
          >
            <span className="text-xs font-semibold">Thời gian chờ (retry_after):</span>
            <span className="text-lg font-mono font-bold">{secondsLeft}s</span>
          </div>
        )}

        {(modal.type === 'BLOCKED' || modal.type === 'FORBIDDEN') && (
          <div
            style={{
              backgroundColor: theme.vermilionSoft,
              borderColor: theme.vermilionBorder,
              color: theme.vermilion,
            }}
            className="mt-4 p-3.5 rounded-xl border text-[11px] font-mono space-y-1"
          >
            <div>HTTP Status: 403 {modal.type}</div>
            {modal.requestId && <div>X-Request-ID: {modal.requestId}</div>}
            <div>Rule ID: {modal.ruleId}</div>
            <div>Timestamp: {modal.timestamp}</div>
          </div>
        )}

        <div className="mt-5 flex justify-end">
          <button
            onClick={onClose}
            style={{ backgroundColor: theme.recessed, color: theme.ink }}
            className="px-4 py-2 rounded-xl text-xs font-semibold hover:opacity-80 transition-opacity"
          >
            Đóng Thông Báo
          </button>
        </div>
      </div>
    </div>
  );
}
