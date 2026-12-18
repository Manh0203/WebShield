import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  LogIn,
  LogOut,
  Moon,
  Shield,
  Sun,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  apiClient,
  checkBackendHealth,
  clearAuthSession,
  getStoredToken,
  getStoredUser,
  normalizeApiError,
  saveAuthSession,
} from './api/client';
import {
  AttackSimulatorModal,
  EventForensicDrawer,
  LoginModal,
  SecurityErrorModal,
} from './components/Modals';
import {
  INITIAL_ALERTS,
  INITIAL_BLOCKED,
  INITIAL_COURSES,
  INITIAL_EVENTS,
  INITIAL_LOGIN_HISTORY,
  INITIAL_REGISTRATIONS,
  INITIAL_SESSIONS,
} from './data/mockData';
import AdminDashboard from './pages/AdminDashboard';
import LandingPage from './pages/LandingPage';
import StudentWorkspace from './pages/StudentWorkspace';
import { THEMES } from './theme/themes';

export default function App() {
  const [themeKey, setThemeKey] = useState('stone');
  const theme = THEMES[themeKey];

  const [apiOnline, setApiOnline] = useState(false);
  const [view, setView] = useState('landing');
  const [currentUser, setCurrentUser] = useState(null);
  const [loginModalOpen, setLoginModalOpen] = useState(false);

  // Fallback / Preview State (hydrated from live API whenever apiOnline === true)
  const [courses, setCourses] = useState(INITIAL_COURSES);
  const [registrations, setRegistrations] = useState(INITIAL_REGISTRATIONS);
  const [sessions, setSessions] = useState(INITIAL_SESSIONS);
  const [loginHistory, setLoginHistory] = useState(INITIAL_LOGIN_HISTORY);
  const [alerts, setAlerts] = useState(INITIAL_ALERTS);
  const [events, setEvents] = useState(INITIAL_EVENTS);
  const [blockedList, setBlockedList] = useState(INITIAL_BLOCKED);
  const [settings, setSettings] = useState({
    rate_limit_per_minute: 30,
    risk_threshold_delay: 50,
    risk_threshold_challenge: 70,
    risk_threshold_block: 85,
    mode: 'blocking',
  });

  const [simulatorOpen, setSimulatorOpen] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [securityModal, setSecurityModal] = useState(null);
  const [toasts, setToasts] = useState([]);
  const toastSeqRef = useRef(1);

  const addToast = useCallback((title, message, variant = 'info') => {
    const id = toastSeqRef.current++;
    setToasts([{ id, title, message, variant }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  // Probe /api/health and restore existing JWT session if valid
  useEffect(() => {
    let active = true;
    (async () => {
      const online = await checkBackendHealth();
      if (!active) return;
      setApiOnline(online);
      if (online) {
        setCourses([]); setRegistrations([]); setSessions([]); setLoginHistory([]);
        setAlerts([]); setEvents([]); setBlockedList([]);
      }

      if (online && getStoredToken()) {
        try {
          const res = await apiClient.get('/auth/me');
          if (!active) return;
          setCurrentUser(res.data);
          setView(res.data.role === 'student' ? 'student' : 'admin');
        } catch {
          clearAuthSession();
        }
      } else if (!online && getStoredUser()) {
        clearAuthSession();
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const handleApiFailure = useCallback(
    (apiErr, evidence = null) => {
      if (apiErr.status === 401) {
        clearAuthSession();
        setCurrentUser(null);
        setSessions([]); setLoginHistory([]); setAlerts([]); setRegistrations([]);
        setView('landing');
        setLoginModalOpen(true);
        addToast('401 UNAUTHORIZED', apiErr.message, 'warning');
        return;
      }
      if (apiErr.error === 'BLOCKED' || apiErr.error === 'FORBIDDEN') {
        setSecurityModal({
          type: apiErr.error,
          title: `${apiErr.status} ${apiErr.error} — Truy cập bị chặn`,
          message: apiErr.message,
          ruleId: apiErr.ruleId || 'SEC-POLICY',
          requestId: apiErr.requestId,
          timestamp: new Date().toISOString(),
          evidence: evidence ? { ...evidence, status: apiErr.status, requestId: apiErr.requestId || null } : null,
        });
        return;
      }
      if (apiErr.error === 'CHALLENGE_REQUIRED' || apiErr.error === 'TOO_MANY_REQUESTS') {
        setSecurityModal({
          type: apiErr.error,
          title:
            apiErr.error === 'CHALLENGE_REQUIRED'
              ? '429 CHALLENGE_REQUIRED — Xác minh hành vi Bot'
              : '429 TOO_MANY_REQUESTS — Giới hạn tốc độ',
          message: apiErr.message,
          ruleId: apiErr.ruleId || 'BOT-042',
          retryAfter: apiErr.retryAfter || 15,
          requestId: apiErr.requestId,
          timestamp: new Date().toISOString(),
          evidence: evidence ? { ...evidence, status: apiErr.status, requestId: apiErr.requestId || null } : null,
        });
        return;
      }
      addToast(apiErr.error || 'Lỗi API', apiErr.message, 'error');
    },
    [addToast]
  );

  const handleLogin = async (username, password) => {
    const cleanUser = username.trim().toLowerCase();

    if (apiOnline) {
      try {
        const res = await apiClient.post('/auth/login', { username: cleanUser, password });
        const { access_token, user } = res.data;
        saveAuthSession(access_token, user);
        setCurrentUser(user);
        setLoginModalOpen(false);
        setView(user.role === 'student' ? 'student' : 'admin');
        addToast('Đăng nhập thành công', `Xin chào ${user.full_name} (${user.username}).`, 'success');
        return { ok: true };
      } catch (err) {
        const apiErr = normalizeApiError(err);
        if (apiErr.status === 403 || apiErr.status === 429) {
          setLoginModalOpen(false);
          handleApiFailure(apiErr);
          return { ok: false };
        }
        return { ok: false, error: apiErr.message };
      }
    }

    return { ok: false, error: 'Máy chủ xác thực đang ngoại tuyến. Hãy thử lại khi API hoạt động.' };
  };

  const handleSignup = async ({ username, full_name, password }) => {
    if (!apiOnline) return { ok: false, error: 'Đăng ký cần kết nối máy chủ. Hãy thử lại sau.' };
    try {
      const res = await apiClient.post('/auth/register', { username, full_name, password });
      saveAuthSession(res.data.access_token, res.data.user);
      setCurrentUser(res.data.user);
      setLoginModalOpen(false);
      setView('student');
      addToast('Tạo tài khoản thành công', `Chào mừng ${res.data.user.full_name}.`, 'success');
      return { ok: true };
    } catch (err) {
      return { ok: false, error: normalizeApiError(err).message };
    }
  };

  const handleLogout = async () => {
    if (apiOnline && getStoredToken()) {
      try {
        await apiClient.post('/auth/logout');
      } catch {
        // Always clear local session even if token already expired
      }
      clearAuthSession();
    }
    setCurrentUser(null);
    setSessions([]); setLoginHistory([]); setAlerts([]); setRegistrations([]);
    setEvents([]); setBlockedList([]); setSelectedEvent(null);
    setView('landing');
    addToast('Đã đăng xuất', 'Bạn đã rời phiên làm việc trên thiết bị này.', 'info');
  };

  const triggerAttackSimulation = async (scenario) => {
    const now = new Date().toISOString();
    if (apiOnline) return;
    const reqId = `req_sim_${Date.now().toString(36)}`;
    if (scenario === 'sqli') {
      const newEvent = {
        id: Math.floor(906 + events.length),
        time: now,
        ip: '192.168.1.88',
        username: currentUser?.username || 'anonymous',
        type: 'sqli',
        path: "/api/courses?q=' OR 1=1--",
        method: 'GET',
        risk_score: 94,
        severity: 'high',
        action: settings.mode === 'blocking' ? 'blocked' : 'detected',
        source: 'gateway',
        rule_id: '942100',
        rule_msg: 'SQL Injection Attack Detected via libinjection (OWASP CRS 4.31.0)',
        reasons: [
          { rule: 'owasp_crs_942100', points: 74, detail: "Phát hiện cú pháp SQL tautology (' OR 1=1--) tại tham số q" },
          { rule: 'edge_waf_anomaly_score', points: 20, detail: 'Anomaly Score vượt ngưỡng Inbound Blocking (5/5)' },
        ],
        recommendation: 'Chặn IP nguồn 192.168.1.88 tại Nginx Gateway và kiểm tra log audit.',
      };
      setEvents((prev) => [newEvent, ...prev]);
      setSimulatorOpen(false);
      if (settings.mode === 'blocking') {
        setSecurityModal({
          type: 'BLOCKED',
          title: '403 BLOCKED — ModSecurity WAF (Rule 942100)',
          message:
            "Yêu cầu chứa chuỗi tấn công SQL Injection (' OR 1=1--) đã bị chặn ngay tại Security Gateway (Nginx + OWASP CRS 4.31.0).",
          ruleId: '942100',
          requestId: reqId,
          timestamp: now,
          evidence: { mode: 'preview', method: 'GET', url: '/api/courses?q=%27%20OR%201%3D1--', status: 403, layer: 'Local preview simulation', backendReached: false },
        });
      } else {
        addToast('Detection Mode: SQLi Logged', 'Sự kiện 942100 đã ghi nhận vào Admin Dashboard.', 'warning');
      }
    }

    if (scenario === 'xss') {
      const newEvent = {
        id: Math.floor(906 + events.length),
        time: now,
        ip: '203.113.22.19',
        username: currentUser?.username || 'sv001',
        type: 'xss',
        path: '/api/courses?q=<script>alert(1)</script>',
        method: 'GET',
        risk_score: 88,
        severity: 'high',
        action: settings.mode === 'blocking' ? 'blocked' : 'detected',
        source: 'gateway',
        rule_id: '941100',
        rule_msg: 'Cross-Site Scripting (XSS) Attack Detected (OWASP CRS 941100)',
        reasons: [
          { rule: 'owasp_crs_941100', points: 68, detail: 'Phát hiện thẻ thực thi JavaScript <script> trong URI query' },
          { rule: 'html_injection_vector', points: 20, detail: 'Payload chứa vector đánh cắp session token' },
        ],
        recommendation: 'Chặn yêu cầu tại Gateway và giữ nguyên cơ chế Bearer token.',
      };
      setEvents((prev) => [newEvent, ...prev]);
      setSimulatorOpen(false);
      if (settings.mode === 'blocking') {
        setSecurityModal({
          type: 'BLOCKED',
          title: '403 BLOCKED — ModSecurity WAF (Rule 941100)',
          message:
            'Payload Cross-Site Scripting (<script>alert(1)</script>) đã bị lớp bảo vệ OWASP CRS 4.31.0 ngăn chặn.',
          ruleId: '941100',
          requestId: reqId,
          timestamp: now,
          evidence: { mode: 'preview', method: 'GET', url: '/api/courses?q=%3Cscript%3Ealert(1)%3C%2Fscript%3E', status: 403, layer: 'Local preview simulation', backendReached: false },
        });
      } else {
        addToast('Detection Mode: XSS Logged', 'Sự kiện 941100 đã ghi nhận vào Admin Dashboard.', 'warning');
      }
    }

    if (scenario === 'bot') {
      const newEvent = {
        id: Math.floor(906 + events.length),
        time: now,
        ip: '10.0.0.5',
        username: currentUser?.username || 'sv001',
        type: 'bot',
        path: '/api/registrations',
        method: 'POST',
        risk_score: 92,
        severity: 'high',
        action: 'challenged',
        source: 'backend',
        rule_id: 'BOT-042',
        rule_msg: 'Tần suất 40 yêu cầu/10 giây trên endpoint đăng ký học phần',
        reasons: [
          { rule: 'high_request_rate', points: 45, detail: '40 yêu cầu POST /api/registrations trong 10 giây' },
          { rule: 'regular_interval', points: 32, detail: 'Độ lệch chuẩn khoảng cách 5ms (Auto-registration bot)' },
          {
            rule: 'session_velocity',
            points: 15,
            detail: `Vượt ngưỡng risk_threshold_challenge (${settings.risk_threshold_challenge})`,
          },
        ],
        recommendation: 'Kích hoạt thử thách xác minh người dùng (429 CHALLENGE_REQUIRED).',
      };
      setEvents((prev) => [newEvent, ...prev]);
      setSimulatorOpen(false);
      setSecurityModal({
        type: 'CHALLENGE_REQUIRED',
        title: '429 CHALLENGE_REQUIRED — Xác minh hành vi Bot',
        message:
          'Hệ thống phát hiện tốc độ gửi yêu cầu đăng ký học phần bất thường (Risk Score: 92/100). Vui lòng hoàn tất xác minh để tiếp tục.',
        ruleId: 'BOT-042',
        requestId: reqId,
        timestamp: now,
        evidence: { mode: 'preview', method: 'POST', url: '/api/registrations', status: 429, layer: 'Local preview simulation', backendReached: false },
      });
    }

    if (scenario === 'bruteforce') {
      const newEvent = {
        id: Math.floor(906 + events.length),
        time: now,
        ip: '45.77.12.104',
        username: 'sv001',
        type: 'brute_force',
        path: '/api/auth/login',
        method: 'POST',
        risk_score: 82,
        severity: 'high',
        action: 'blocked',
        source: 'backend',
        rule_id: 'AUTH-108',
        rule_msg: 'Phát hiện tấn công dò mật khẩu (Brute-Force) vào tài khoản sv001',
        reasons: [
          { rule: 'credential_stuffing_velocity', points: 52, detail: '12 lần thử đăng nhập thất bại trong 15 giây' },
          { rule: 'foreign_asn_ip', points: 30, detail: 'IP 45.77.12.104 không thuộc dải mạng khuôn viên trường' },
        ],
        recommendation: 'Khóa tạm thời IP nguồn 15 phút và gửi cảnh báo bảo mật tới sinh viên sv001.',
      };
      setEvents((prev) => [newEvent, ...prev]);
      setAlerts((prev) => [
        {
          id: Date.now(),
          time: now,
          severity: 'high',
          title: 'Phát hiện tấn công dò mật khẩu (Brute-Force)',
          detail: 'Hệ thống vừa chặn 12 lượt đăng nhập trái phép vào tài khoản sv001 từ IP 45.77.12.104.',
          recommendation: 'Kiểm tra lịch sử đăng nhập và đổi mật khẩu nếu phát hiện truy cập lạ.',
          is_read: false,
        },
        ...prev,
      ]);
      setSimulatorOpen(false);
      setSecurityModal({
        type: 'TOO_MANY_REQUESTS',
        title: '429 TOO_MANY_REQUESTS — Giới hạn tốc độ đăng nhập',
        message:
          'Phát hiện quá nhiều lần thử đăng nhập thất bại từ IP 45.77.12.104. Một cảnh báo bảo mật mới đã được gửi tới Student Security Center của sv001.',
        ruleId: 'AUTH-108',
        requestId: reqId,
        retryAfter: 15,
        timestamp: now,
        evidence: { mode: 'preview', method: 'POST', url: '/api/auth/login', status: 429, layer: 'Local preview simulation', backendReached: false },
      });
    }
  };

  const handleVerifyChallenge = async (selectedIds) => {
    if (apiOnline) {
      try {
        await apiClient.post('/challenge/verify', { selected_ids: selectedIds });
      } catch (err) {
        handleApiFailure(normalizeApiError(err));
        return;
      }
    }
    setSecurityModal(null);
    addToast('Xác minh thành công', 'Phiên làm việc hợp lệ đã được khôi phục.', 'success');
  };

  if (!(import.meta.env.VITE_DEMO !== 'false') && !apiOnline) return <main style={{padding:40}}>Đang kết nối WebShield… <button onClick={() => location.reload()}>Thử lại</button></main>;
  return (
    <div
      style={{ backgroundColor: theme.canvas, color: theme.ink, '--paper':theme.card, '--line':theme.border,'--accent':theme.primary,'--muted':theme.inkMuted,'--soft':theme.primarySoft,'--contrast':theme.primaryText,'--danger':theme.vermilion }}
      className="min-h-screen font-sans antialiased transition-colors duration-300"
    >
      <header
        style={{
          backgroundColor: theme.isDark ? 'rgba(18, 22, 29, 0.92)' : 'rgba(253, 252, 250, 0.92)',
          borderColor: theme.border,
        }}
        className="sticky top-0 z-40 backdrop-blur-md border-b transition-colors duration-300"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 min-h-16 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setView('landing')}
              className="flex items-center gap-3 text-left group focus:outline-none"
            >
              <div
                style={{ backgroundColor: theme.primary, color: theme.primaryText }}
                className="w-9 h-9 rounded-xl flex items-center justify-center shadow-xs transition-transform group-hover:scale-105"
              >
                <Shield className="w-5 h-5" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-bold tracking-tight text-base sm:text-lg" style={{ color: theme.ink }}>
                    WebShield AI
                  </span>
                </div>
              </div>
            </button>

            <div
              style={{
                backgroundColor: apiOnline ? theme.petrolSoft : theme.ochreSoft,
                color: apiOnline ? theme.petrol : theme.ochre,
                borderColor: apiOnline ? theme.petrolBorder : theme.ochreBorder,
              }}
              className="hidden lg:inline-flex items-center gap-2 px-3 py-1 rounded-full text-[11px] font-mono font-semibold border"
            >
              <span
                style={{ backgroundColor: apiOnline ? theme.forest : theme.ochre }}
                className="w-2 h-2 rounded-full "
              />
              {apiOnline ? 'Live API' : 'Preview Mode • Mock Data'}
            </div>
          </div>

          {currentUser && <nav className="portal-nav flex gap-1 text-sm">
            <button aria-current={view==='landing'?'page':undefined} onClick={()=>setView('landing')}>Overview</button>
            <button aria-current={view!=='landing'?'page':undefined} onClick={()=>setView(currentUser.role==='student'?'student':'admin')}>
              {currentUser.role==='student'?'Student Portal':'Admin SOC'}
            </button>
          </nav>}

          <div className="flex items-center gap-2 sm:gap-2.5">
            <button
              onClick={() => setThemeKey((prev) => (prev === 'stone' ? 'obsidian' : 'stone'))}
              style={{
                backgroundColor: theme.recessed,
                color: theme.ink,
                borderColor: theme.border,
              }}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold border hover:opacity-90 transition-all"
              title="Đổi giao diện sáng hoặc tối"
            >
              {theme.isDark ? (
                <>
                  <Sun className="w-3.5 h-3.5" style={{ color: theme.primary }} />
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5" style={{ color: theme.primary }} />
                </>
              )}
            </button>

            {import.meta.env.VITE_DEMO !== 'false' && !apiOnline && (<button
              onClick={() => setSimulatorOpen(true)}
              style={{
                backgroundColor: theme.vermilionSoft,
                color: theme.vermilion,
                borderColor: theme.vermilionBorder,
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border hover:opacity-90 transition-all"
              title="Kiểm thử tấn công SQLi, XSS, Bot Burst & Brute-Force"
            >
              <Zap className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Attack Simulator</span>
              <span className="sm:hidden">Simulate</span>
            </button>)}

            {currentUser ? (
              <div style={{ borderColor: theme.border }} className="flex items-center gap-2 pl-2 border-l">
                <div className="hidden sm:flex flex-col items-end">
                  <span className="text-xs font-semibold" style={{ color: theme.ink }}>
                    {currentUser.full_name}
                  </span>
                  <span className="text-[11px] font-mono" style={{ color: theme.inkMuted }}>
                    {currentUser.username} · {currentUser.role}
                  </span>
                </div>
                <button
                  onClick={handleLogout}
                  style={{
                    backgroundColor: theme.card,
                    color: theme.ink,
                    borderColor: theme.border,
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border hover:opacity-80 transition-opacity"
                  title="POST /api/auth/logout"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Đăng xuất</span>
                </button>
              </div>
            ) : (
              <button
                onClick={() => setLoginModalOpen(true)}
                style={{
                  backgroundColor: theme.primary,
                  color: theme.primaryText,
                }}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold shadow-xs hover:opacity-95 transition-opacity"
              >
                <LogIn className="w-3.5 h-3.5" />
                Đăng nhập
              </button>
            )}
          </div>
        </div>
      </header>

      <main>
        {view === 'landing' && (
          <LandingPage
            theme={theme}
            currentUser={currentUser}
            onOpenLogin={() => currentUser ? setView(currentUser.role==='student'?'student':'admin') : setLoginModalOpen(true)}
            apiOnline={apiOnline}
          />
        )}

        {view === 'student' && currentUser?.role === 'student' && (
          <StudentWorkspace
            theme={theme}
            user={currentUser}
            apiOnline={apiOnline}
            courses={courses}
            setCourses={setCourses}
            registrations={registrations}
            setRegistrations={setRegistrations}
            sessions={sessions}
            setSessions={setSessions}
            loginHistory={loginHistory}
            setLoginHistory={setLoginHistory}
            alerts={alerts}
            setAlerts={setAlerts}
            onTriggerBotBurst={() => triggerAttackSimulation('bot')}
            onLogSessionRevoked={(session) => {
              setEvents((prev) => [
                {
                  id: Math.floor(906 + prev.length),
                  time: new Date().toISOString(),
                  ip: session.ip,
                  username: currentUser.username,
                  type: 'other',
                  path: `/api/me/sessions/${session.id}`,
                  method: 'DELETE',
                  risk_score: 25,
                  severity: 'low',
                  action: 'allowed',
                  source: 'backend',
                  rule_id: 'SESSION_REVOKED',
                  rule_msg: `Sinh viên ${currentUser.username} chủ động thu hồi phiên #${session.id} (${session.browser})`,
                  reasons: [
                    {
                      rule: 'user_initiated_revocation',
                      points: 25,
                      detail: 'Thu hồi phiên làm việc từ Student Security Center',
                    },
                  ],
                  recommendation: 'Không cần hành động thêm.',
                },
                ...prev,
              ]);
            }}
            onHandleApiFailure={handleApiFailure}
            addToast={addToast}
            onUpdate={(info)=>{const user={...currentUser,full_name:info.full_name};setCurrentUser(user);saveAuthSession(getStoredToken(),user)}}
          />
        )}

        {view === 'admin' && ['admin','mod'].includes(currentUser?.role) && (
          <AdminDashboard
            currentUser={currentUser}
            theme={theme}
            apiOnline={apiOnline}
            events={events}
            setEvents={setEvents}
            blockedList={blockedList}
            setBlockedList={setBlockedList}
            settings={settings}
            setSettings={setSettings}
            setSelectedEvent={setSelectedEvent}
            onHandleApiFailure={handleApiFailure}
            addToast={addToast}
            onOpenSimulator={() => setSimulatorOpen(true)}
          />
        )}
      </main>

      {loginModalOpen && (
        <LoginModal theme={theme} onClose={() => setLoginModalOpen(false)} onLogin={handleLogin} onSignup={handleSignup} />
      )}

      {simulatorOpen && (
        <AttackSimulatorModal
          theme={theme}
          onClose={() => setSimulatorOpen(false)}
          onSimulate={triggerAttackSimulation}
          mode={settings.mode}
          apiOnline={apiOnline}
        />
      )}

      {selectedEvent && (
        <EventForensicDrawer
          theme={theme}
          event={selectedEvent}
          onClose={() => setSelectedEvent(null)}
          onBlockIp={async (ip, reason) => {
            if (apiOnline) {
              try {
                await apiClient.post('/admin/blocked', {
                  target_type: 'ip',
                  target: ip,
                  reason: reason || 'Chặn thủ công từ SOC Forensic Drawer',
                  duration_minutes: 30,
                });
                addToast('Đã thêm vào Blocklist', `IP ${ip} đã bị chặn trong 30 phút.`, 'success');
              } catch (err) {
                handleApiFailure(normalizeApiError(err));
              }
            } else if (!blockedList.some((b) => b.target === ip)) {
              setBlockedList((prev) => [
                {
                  id: Date.now(),
                  target_type: 'ip',
                  target: ip,
                  reason: reason || 'Chặn thủ công từ SOC Forensic Drawer',
                  created_at: new Date().toISOString(),
                  expires_at: new Date(Date.now() + 30 * 60000).toISOString(),
                  created_by: 'admin',
                },
                ...prev,
              ]);
              addToast('Đã thêm vào Blocklist', `IP ${ip} đã bị chặn trong 30 phút.`, 'success');
            } else {
              addToast('Đã tồn tại', `IP ${ip} hiện đã có trong danh sách chặn.`, 'info');
            }
            setSelectedEvent(null);
          }}
        />
      )}

      {securityModal && (
        <SecurityErrorModal
          theme={theme}
          modal={securityModal}
          onClose={() => setSecurityModal(null)}
          onVerifyChallenge={handleVerifyChallenge}
        />
      )}

      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
        {toasts.map((t) => (
          <div
            key={t.id}
            style={{
              backgroundColor: theme.card,
              borderColor: theme.borderStrong,
              color: theme.ink,
            }}
            className="pointer-events-auto border rounded-xl shadow-lg p-3.5 flex items-start gap-3 transition-all"
          >
            <div className="mt-0.5">
              {t.variant === 'success' && <CheckCircle2 className="w-4 h-4" style={{ color: theme.forest }} />}
              {t.variant === 'warning' && <AlertTriangle className="w-4 h-4" style={{ color: theme.ochre }} />}
              {t.variant === 'error' && <XCircle className="w-4 h-4" style={{ color: theme.vermilion }} />}
              {t.variant === 'info' && <Info className="w-4 h-4" style={{ color: theme.primary }} />}
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-xs font-semibold">{t.title}</p>
              <p className="text-xs mt-0.5 leading-relaxed" style={{ color: theme.inkMuted }}>
                {t.message}
              </p>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
