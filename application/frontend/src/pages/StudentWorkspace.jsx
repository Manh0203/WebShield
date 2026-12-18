import {Profile} from '../components/Accounts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Laptop,
  RefreshCw,
  Search,
  Shield,
  ShieldCheck,
  Smartphone,
  Trash2,
  XCircle,
  Zap,
} from 'lucide-react';
import { apiClient, normalizeApiError } from '../api/client';
import { formatTime, getSeverityStyle } from '../utils/formatters';

export default function StudentWorkspace({
  theme,
  user,
  apiOnline,
  courses,
  setCourses,
  registrations,
  setRegistrations,
  sessions,
  setSessions,
  loginHistory,
  setLoginHistory,
  alerts,
  setAlerts,
  onTriggerBotBurst,
  onLogSessionRevoked,
  onHandleApiFailure,
  addToast,
  onUpdate,
}) {
  const [activeTab, setActiveTab] = useState('courses');
  const [searchQuery, setSearchQuery] = useState('');
  const [coursePage, setCoursePage] = useState(1);
  const [courseTotal, setCourseTotal] = useState(courses.length);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyTotal, setHistoryTotal] = useState(loginHistory.length);
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [loading, setLoading] = useState(false);
  const [waitlistEntries, setWaitlistEntries] = useState([]);

  const pageSize = 10;

  const fetchCoursesAndRegs = useCallback(async (showSpinner = false) => {
    if (!apiOnline) {
      return;
    }
    if (showSpinner) setLoading(true);
    try {
      const [cRes, rRes, wRes] = await Promise.all([
        apiClient.get('/courses', {
          params: { q: searchQuery.trim() || undefined, page: coursePage, page_size: pageSize },
        }),
        apiClient.get('/registrations/me'),
        apiClient.get('/registrations/waitlist/me'),
      ]);
      setCourses(cRes.data.items || []);
      setCourseTotal(cRes.data.total || 0);
      setRegistrations(rRes.data.items || []);
      setWaitlistEntries(wRes.data.items || []);
    } catch (err) {
      onHandleApiFailure(normalizeApiError(err));
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [apiOnline, searchQuery, coursePage, setCourses, setRegistrations, onHandleApiFailure]);

  const fetchSecurityCenter = useCallback(async (showSpinner = false) => {
    if (!apiOnline) {
      return;
    }
    if (showSpinner) setLoading(true);
    try {
      const [aRes, sRes, hRes] = await Promise.all([
        apiClient.get('/me/alerts', { params: unreadOnly ? { unread: true } : {} }),
        apiClient.get('/me/sessions'),
        apiClient.get('/me/login-history', { params: { page: historyPage, page_size: pageSize } }),
      ]);
      setAlerts(aRes.data.items || []);
      setSessions(sRes.data.items || []);
      setLoginHistory(hRes.data.items || []);
      setHistoryTotal(hRes.data.total || 0);
    } catch (err) {
      onHandleApiFailure(normalizeApiError(err));
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [
    apiOnline,
    unreadOnly,
    historyPage,
    setAlerts,
    setSessions,
    setLoginHistory,
    onHandleApiFailure,
  ]);

  useEffect(() => {
    if (!apiOnline) return;
    let cancelled = false;
    (async () => {
      try {
        const [cRes, rRes, wRes] = await Promise.all([
          apiClient.get('/courses', {
            params: { q: searchQuery.trim() || undefined, page: coursePage, page_size: pageSize },
          }),
          apiClient.get('/registrations/me'),
          apiClient.get('/registrations/waitlist/me'),
        ]);
        if (cancelled) return;
        setCourses(cRes.data.items || []);
        setCourseTotal(cRes.data.total || 0);
        setRegistrations(rRes.data.items || []);
        setWaitlistEntries(wRes.data.items || []);
      } catch (err) {
        if (!cancelled) onHandleApiFailure(normalizeApiError(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [apiOnline, searchQuery, coursePage, setCourses, setRegistrations, onHandleApiFailure]);

  useEffect(() => {
    if (!apiOnline || activeTab !== 'security') return;
    let cancelled = false;
    (async () => {
      try {
        const [aRes, sRes, hRes] = await Promise.all([
          apiClient.get('/me/alerts', { params: unreadOnly ? { unread: true } : {} }),
          apiClient.get('/me/sessions'),
          apiClient.get('/me/login-history', { params: { page: historyPage, page_size: pageSize } }),
        ]);
        if (cancelled) return;
        setAlerts(aRes.data.items || []);
        setSessions(sRes.data.items || []);
        setLoginHistory(hRes.data.items || []);
        setHistoryTotal(hRes.data.total || 0);
      } catch (err) {
        if (!cancelled) onHandleApiFailure(normalizeApiError(err));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [
    apiOnline,
    activeTab,
    unreadOnly,
    historyPage,
    setAlerts,
    setSessions,
    setLoginHistory,
    onHandleApiFailure,
  ]);

  const unreadCount = alerts.filter((a) => !a.is_read).length;
  const totalCredits = registrations.reduce((sum, r) => sum + (r.course?.credits || 0), 0);
  const currentSession = sessions.find((s) => s.is_current);

  const filteredCourses = useMemo(() => {
    if (apiOnline) return courses;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return courses;
    return courses.filter(
      (c) =>
        c.code.toLowerCase().includes(q) ||
        c.name.toLowerCase().includes(q) ||
        c.schedule.toLowerCase().includes(q)
    );
  }, [apiOnline, courses, searchQuery]);

  const handleRegisterCourse = async (course) => {
    if (apiOnline) {
      try {
        const response = await apiClient.post(
          '/registrations',
          { course_id: course.id },
          { headers: { 'X-Interaction-Telemetry': 'human', 'X-Challenge-Verified': 'passed' } }
        );
        if (response.status === 202 || response.data.status === 'queued') {
          addToast(
            `Đã vào hàng đợi · vị trí #${response.data.position}`,
            `Bạn được xếp theo thứ tự đăng ký cho học phần ${course.code}.`,
            'info'
          );
        } else {
          addToast(
            response.data.status === 'registered' ? 'Đã được chuyển khỏi hàng đợi' : 'Đăng ký học phần thành công (201)',
            `Đã ghi danh môn ${course.code} – ${course.name}.`,
            'success'
          );
        }
        await fetchCoursesAndRegs();
      } catch (err) {
        const apiErr = normalizeApiError(err);
        if (apiErr.isNetworkError || apiErr.status >= 502) {
          addToast('Chưa xác nhận đăng ký', 'Kiểm tra danh sách đã đăng ký trước khi thử lại.', 'warning');
          await fetchCoursesAndRegs();
        } else if (apiErr.status === 409) {
          addToast('409 CONFLICT', apiErr.message, 'warning');
        } else {
          onHandleApiFailure(apiErr);
        }
      }
      return;
    }

    if (registrations.some((r) => r.course.id === course.id)) {
      addToast('409 CONFLICT', `Bạn đã đăng ký học phần ${course.code} trước đó.`, 'warning');
      return;
    }
    if (waitlistEntries.some((entry) => entry.course.id === course.id)) {
      addToast('Đã có trong hàng đợi', `Bạn đã được xếp hàng cho học phần ${course.code}.`, 'warning');
      return;
    }
    if (course.registered >= course.capacity) {
      const nextId = waitlistEntries.reduce((max, entry) => Math.max(max, entry.id), 0) + 1;
      const position = waitlistEntries.filter((entry) => entry.course.id === course.id).length + 1;
      setWaitlistEntries((prev) => [...prev, {
        id: nextId,
        course,
        position,
        queued_at: new Date().toISOString(),
      }]);
      addToast(`Bản xem trước · hàng đợi #${position}`, `Học phần ${course.code} đã đầy; yêu cầu demo được xếp cuối hàng.`, 'info');
      return;
    }

    const nextId = registrations.reduce((max, r) => Math.max(max, r.id), 100) + 1;
    const newReg = {
      id: nextId,
      course: { ...course, registered: course.registered + 1 },
      registered_at: new Date().toISOString(),
    };
    setRegistrations((prev) => [newReg, ...prev]);
    setCourses((prev) =>
      prev.map((c) => (c.id === course.id ? { ...c, registered: c.registered + 1 } : c))
    );
    addToast(
      'Đăng ký học phần thành công (201)',
      `Đã ghi danh môn ${course.code} – ${course.name}.`,
      'success'
    );
  };

  const handleCancelWaitlist = async (entry) => {
    if (apiOnline) {
      try {
        await apiClient.delete(`/registrations/waitlist/${entry.id}`);
        addToast('Đã rời hàng đợi', `Đã hủy yêu cầu chờ học phần ${entry.course.code}.`, 'info');
        await fetchCoursesAndRegs();
      } catch (err) {
        onHandleApiFailure(normalizeApiError(err));
      }
      return;
    }
    setWaitlistEntries((prev) => prev.filter((item) => item.id !== entry.id));
    addToast('Đã rời hàng đợi', `Đã hủy yêu cầu chờ học phần ${entry.course.code}.`, 'info');
  };

  const handleCancelRegistration = async (reg) => {
    if (apiOnline) {
      try {
        await apiClient.delete(`/registrations/${reg.id}`);
        addToast('Đã hủy đăng ký (200)', `Đã hủy học phần ${reg.course.code}.`, 'info');
        await fetchCoursesAndRegs();
      } catch (err) {
        onHandleApiFailure(normalizeApiError(err));
      }
      return;
    }

    setRegistrations((prev) => prev.filter((r) => r.id !== reg.id));
    setCourses((prev) =>
      prev.map((c) =>
        c.id === reg.course.id ? { ...c, registered: Math.max(0, c.registered - 1) } : c
      )
    );
    addToast('Đã hủy đăng ký (200)', `Đã hủy học phần ${reg.course.code}.`, 'info');
  };

  const handleMarkAlertRead = async (alertId) => {
    if (apiOnline) {
      try {
        await apiClient.patch(`/me/alerts/${alertId}/read`);
        await fetchSecurityCenter();
        addToast('Đã cập nhật', 'Cảnh báo bảo mật đã được đánh dấu đã đọc.', 'success');
      } catch (err) {
        onHandleApiFailure(normalizeApiError(err));
      }
      return;
    }

    setAlerts((prev) => prev.map((a) => (a.id === alertId ? { ...a, is_read: true } : a)));
    addToast('Đã cập nhật', 'Cảnh báo bảo mật đã được đánh dấu đã đọc.', 'success');
  };

  const handleRevokeSession = async (session) => {
    if (session.is_current) {
      addToast('Không thể thu hồi', 'Vui lòng dùng nút Đăng xuất để kết thúc phiên hiện tại.', 'warning');
      return;
    }
    if (apiOnline) {
      try {
        await apiClient.delete(`/me/sessions/${session.id}`);
        addToast(
          'Đã thu hồi phiên (200)',
          `Phiên trên ${session.browser} (${session.ip}) đã bị vô hiệu hóa.`,
          'success'
        );
        await fetchSecurityCenter();
      } catch (err) {
        onHandleApiFailure(normalizeApiError(err));
      }
      return;
    }

    setSessions((prev) => prev.filter((s) => s.id !== session.id));
    onLogSessionRevoked(session);
    addToast(
      'Đã thu hồi phiên (200)',
      `Phiên trên ${session.browser} (${session.ip}) đã bị vô hiệu hóa.`,
      'success'
    );
  };

  const totalCoursePages = Math.max(1, Math.ceil(courseTotal / pageSize));
  const totalHistoryPages = Math.max(1, Math.ceil(historyTotal / pageSize));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div
        style={{ backgroundColor: theme.card, borderColor: theme.border }}
        className="rounded-2xl border p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div>
          <h1 className="text-xl sm:text-2xl font-bold mt-1.5" style={{ color: theme.ink }}>
            Xin chào, {user.full_name} ({user.username})
          </h1>
          <p className="text-xs sm:text-sm mt-0.5" style={{ color: theme.inkMuted }}>
            Quản lý học phần, thông tin cá nhân và các thiết bị đang đăng nhập.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {import.meta.env.VITE_DEMO !== 'false' && !apiOnline && (<button
            onClick={onTriggerBotBurst}
            style={{
              backgroundColor: theme.ochreSoft,
              color: theme.ochre,
              borderColor: theme.ochreBorder,
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border hover:opacity-90 transition-opacity"
          >
            <Zap className="w-3.5 h-3.5" />
            Simulate Bot Burst
          </button>)}
        </div>
      </div>

      <div
        style={{ borderColor: theme.border }}
        className="flex flex-wrap items-center justify-between gap-4 border-b pb-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setActiveTab('courses')}
            style={
              activeTab === 'courses'
                ? { backgroundColor: theme.primary, color: theme.primaryText }
                : { backgroundColor: theme.card, color: theme.inkMuted, borderColor: theme.border }
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border border-transparent transition-all"
          >
            <BookOpen className="w-4 h-4" />
            Đăng ký học phần
          </button>

          <button
            onClick={() => setActiveTab('security')}
            style={
              activeTab === 'security'
                ? { backgroundColor: theme.primary, color: theme.primaryText }
                : { backgroundColor: theme.card, color: theme.inkMuted, borderColor: theme.border }
            }
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border border-transparent transition-all"
          >
            <ShieldCheck className="w-4 h-4" />
            Bảo mật tài khoản
            {unreadCount > 0 && (
              <span
                style={
                  activeTab === 'security'
                    ? { backgroundColor: theme.primaryText, color: theme.primary }
                    : { backgroundColor: theme.vermilion, color: '#FFFFFF' }
                }
                className="px-1.5 py-0.5 text-[11px] font-mono font-bold rounded-full"
              >
                {unreadCount}
              </span>
            )}
          </button>
          {apiOnline && <button className="portal-tab" aria-pressed={activeTab==='profile'} onClick={()=>setActiveTab('profile')}>Thông tin cá nhân</button>}
        </div>

        <div className="flex items-center gap-3 text-xs font-mono" style={{ color: theme.inkMuted }}>
          {apiOnline && activeTab!=='profile' && (
            <button
              onClick={() => (activeTab === 'courses' ? fetchCoursesAndRegs(true) : fetchSecurityCenter(true))}
              style={{ borderColor: theme.border, backgroundColor: theme.card, color: theme.ink }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px]"
              title="Làm mới dữ liệu"
            >
              <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
              Làm mới
            </button>
          )}
        </div>
      </div>

      {activeTab==='profile' && <Profile onUpdate={onUpdate} notify={addToast} fail={onHandleApiFailure}/>}
      {activeTab === 'courses' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-8 space-y-4">
            <div
              style={{ backgroundColor: theme.card, borderColor: theme.border }}
              className="rounded-2xl border p-4 sm:p-5"
            >
              <div
                style={{ borderColor: theme.border }}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b"
              >
                <div>
                  <h2 className="text-base font-bold" style={{ color: theme.ink }}>
                    Danh Sách Học Phần Mở Đăng Ký
                  </h2>
                  <p className="text-xs mt-0.5" style={{ color: theme.inkMuted }}>
                    Xem lịch và số chỗ còn trống trước khi đăng ký.
                  </p>
                </div>

                <div className="relative w-full sm:w-64">
                  <Search
                    className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                    style={{ color: theme.inkSubtle }}
                  />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => {
                      setSearchQuery(e.target.value);
                      setCoursePage(1);
                    }}
                    placeholder="Tìm mã môn, tên học phần..."
                    style={{
                      backgroundColor: theme.recessed,
                      borderColor: theme.border,
                      color: theme.ink,
                    }}
                    className="w-full pl-9 pr-3 py-2 text-xs border rounded-xl focus:outline-none"
                  />
                </div>
              </div>

              <div className="overflow-x-auto mt-3">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr
                      style={{ borderColor: theme.border, color: theme.inkSubtle }}
                      className="border-b text-[11px] font-mono uppercase"
                    >
                      <th className="py-2.5 px-3">Mã HP</th>
                      <th className="py-2.5 px-3">Tên Học Phần</th>
                      <th className="py-2.5 px-3 text-center">TC</th>
                      <th className="py-2.5 px-3">Sĩ Số</th>
                      <th className="py-2.5 px-3">Lịch Học</th>
                      <th className="py-2.5 px-3 text-right">Thao Tác</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y text-xs" style={{ borderColor: theme.border }}>
                    {filteredCourses.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="py-8 text-center text-xs" style={{ color: theme.inkMuted }}>
                          Không tìm thấy học phần phù hợp.
                        </td>
                      </tr>
                    ) : (
                      filteredCourses.map((course) => {
                        const isRegistered = registrations.some((r) => r.course.id === course.id);
                        const isFull = course.registered >= course.capacity;
                        const waitlistEntry = waitlistEntries.find((entry) => entry.course.id === course.id);
                        const pct = Math.min(100, Math.round((course.registered / course.capacity) * 100));

                        return (
                          <tr key={course.id} style={{ borderColor: theme.border }}>
                            <td className="py-3 px-3 font-mono font-bold" style={{ color: theme.primary }}>
                              {course.code}
                            </td>
                            <td className="py-3 px-3 font-semibold" style={{ color: theme.ink }}>
                              {course.name}
                            </td>
                            <td className="py-3 px-3 text-center font-mono">{course.credits}</td>
                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2">
                                <span className="font-mono text-[11px] w-11" style={{ color: theme.inkMuted }}>
                                  {course.registered}/{course.capacity}
                                </span>
                                <div
                                  style={{ backgroundColor: theme.recessed }}
                                  className="w-16 h-1.5 rounded-full overflow-hidden"
                                >
                                  <div
                                    style={{
                                      width: `${pct}%`,
                                      backgroundColor: isFull
                                        ? theme.vermilion
                                        : pct > 85
                                        ? theme.ochre
                                        : theme.forest,
                                    }}
                                    className="h-full rounded-full"
                                  />
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3" style={{ color: theme.inkMuted }}>
                              {course.schedule}
                            </td>
                            <td className="py-3 px-3 text-right">
                              {isRegistered ? (
                                <span
                                  style={{
                                    backgroundColor: theme.forestSoft,
                                    color: theme.forest,
                                    borderColor: theme.forestBorder,
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border"
                                >
                                  <Check className="w-3 h-3" />
                                  Đã đăng ký
                                </span>
                              ) : (
                                waitlistEntry ? (
                                  <button
                                    onClick={() => handleCancelWaitlist(waitlistEntry)}
                                    style={{ backgroundColor: theme.ochreSoft, color: theme.ochre, borderColor: theme.ochreBorder }}
                                    className="px-3 py-1.5 rounded-lg text-[11px] font-semibold border hover:opacity-90"
                                  >
                                    Đang chờ #{waitlistEntry.position} · Hủy
                                  </button>
                                ) : (
                                  <button
                                    onClick={() => handleRegisterCourse(course)}
                                    style={{ backgroundColor: isFull ? theme.recessed : theme.primary, color: isFull ? theme.ink : theme.primaryText, borderColor: isFull ? theme.border : 'transparent' }}
                                    className="px-3 py-1.5 rounded-lg text-[11px] font-semibold border hover:opacity-90"
                                  >
                                    {isFull ? 'Vào hàng đợi' : 'Đăng ký'}
                                  </button>
                                )
                              )}
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {apiOnline && totalCoursePages > 1 && (
                <div
                  style={{ borderColor: theme.border, color: theme.inkMuted }}
                  className="mt-4 pt-3 border-t flex items-center justify-between text-xs font-mono"
                >
                  <span>
                    Trang {coursePage} / {totalCoursePages} ({courseTotal} học phần)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      disabled={coursePage <= 1}
                      onClick={() => setCoursePage((p) => Math.max(1, p - 1))}
                      style={{ backgroundColor: theme.recessed, borderColor: theme.border, color: theme.ink }}
                      className="px-2.5 py-1 rounded-lg border disabled:opacity-40"
                    >
                      Trước
                    </button>
                    <button
                      disabled={coursePage >= totalCoursePages}
                      onClick={() => setCoursePage((p) => Math.min(totalCoursePages, p + 1))}
                      style={{ backgroundColor: theme.recessed, borderColor: theme.border, color: theme.ink }}
                      className="px-2.5 py-1 rounded-lg border disabled:opacity-40"
                    >
                      Sau
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-4 space-y-4">
            <div
              style={{ backgroundColor: theme.card, borderColor: theme.border }}
              className="rounded-2xl border p-5"
            >
              <div style={{ borderColor: theme.border }} className="flex items-center justify-between pb-3 border-b">
                <h3 className="text-sm font-bold" style={{ color: theme.ink }}>
                  Phiếu Đăng Ký Của Bạn
                </h3>
                <span
                  style={{
                    backgroundColor: theme.primarySoft,
                    color: theme.primary,
                    borderColor: theme.primaryBorder,
                  }}
                  className="px-2.5 py-0.5 rounded-full text-xs font-mono font-bold border"
                >
                  {totalCredits} / 20 Tín chỉ
                </span>
              </div>

              {registrations.length === 0 ? (
                <p className="text-xs py-6 text-center" style={{ color: theme.inkMuted }}>
                  Chưa có học phần nào được đăng ký.
                </p>
              ) : (
                <div className="divide-y mt-2" style={{ borderColor: theme.border }}>
                  {registrations.map((reg) => (
                    <div
                      key={reg.id}
                      style={{ borderColor: theme.border }}
                      className="py-3 flex items-start justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono font-bold" style={{ color: theme.primary }}>
                            {reg.course.code}
                          </span>
                          <span className="text-[11px] font-mono" style={{ color: theme.inkSubtle }}>
                            {reg.course.credits} TC
                          </span>
                        </div>
                        <p className="text-xs font-semibold mt-0.5" style={{ color: theme.ink }}>
                          {reg.course.name}
                        </p>
                        <p className="text-[11px] mt-0.5" style={{ color: theme.inkMuted }}>
                          {reg.course.schedule}
                        </p>
                      </div>
                      <button
                        onClick={() => handleCancelRegistration(reg)}
                        style={{ color: theme.vermilion }}
                        className="p-1.5 rounded-lg hover:opacity-75 transition-opacity"
                        title="Hủy đăng ký"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ borderColor: theme.border }} className="mt-4 pt-3 border-t">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold" style={{ color: theme.ink }}>Hàng đợi học phần</h4>
                  <span className="text-[10px] font-mono" style={{ color: theme.inkMuted }}>FIFO · theo thời điểm đăng ký</span>
                </div>
                {waitlistEntries.length === 0 ? (
                  <p className="text-[11px] py-3" style={{ color: theme.inkMuted }}>Bạn chưa ở trong hàng đợi nào.</p>
                ) : (
                  <div className="divide-y mt-1" style={{ borderColor: theme.border }}>
                    {waitlistEntries.map((entry) => (
                      <div key={entry.id} className="py-2.5 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold" style={{ color: theme.ink }}>{entry.course.code} · {entry.course.name}</p>
                          <p className="text-[11px] mt-0.5" style={{ color: theme.inkMuted }}>Vị trí #{entry.position}</p>
                        </div>
                        <button onClick={() => handleCancelWaitlist(entry)} className="text-[11px] font-semibold hover:underline" style={{ color: theme.vermilion }}>
                          Rời hàng đợi
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div
                style={{
                  backgroundColor: theme.recessed,
                  borderColor: theme.border,
                  color: theme.inkMuted,
                }}
                className="mt-4 rounded-xl border p-3 text-[11px] flex items-start gap-2"
              >
                <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5" style={{ color: theme.forest }} />
                <span>
                  Mọi giao dịch đăng ký đều được kiểm tra hành vi chống bot theo thời gian thực để đảm bảo công bằng.
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'security' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div
              style={{ backgroundColor: theme.card, borderColor: theme.border }}
              className="lg:col-span-7 rounded-2xl border p-5"
            >
              <div
                style={{ borderColor: theme.border }}
                className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b"
              >
                <div>
                  <h2 className="text-base font-bold flex items-center gap-2" style={{ color: theme.ink }}>
                    <AlertTriangle className="w-4 h-4" style={{ color: theme.ochre }} />
                    Cảnh Báo Bảo Mật Tài Khoản
                  </h2>
                  <p className="text-xs mt-0.5 font-mono" style={{ color: theme.inkMuted }}>
                    Thông báo về tài khoản của bạn
                  </p>
                </div>

                <label
                  style={{ color: theme.ink }}
                  className="inline-flex items-center gap-2 text-xs font-medium cursor-pointer select-none"
                >
                  <input
                    type="checkbox"
                    checked={unreadOnly}
                    onChange={(e) => setUnreadOnly(e.target.checked)}
                    className="rounded"
                  />
                  Chỉ hiện chưa đọc ({unreadCount})
                </label>
              </div>

              <div className="space-y-3 mt-4">
                {alerts.filter((a) => (!unreadOnly ? true : !a.is_read)).length === 0 ? (
                  <p className="text-xs py-6 text-center" style={{ color: theme.inkMuted }}>
                    Không có cảnh báo bảo mật nào trong mục này.
                  </p>
                ) : (
                  alerts
                    .filter((a) => (!unreadOnly ? true : !a.is_read))
                    .map((alert) => (
                      <div
                        key={alert.id}
                        style={{
                          backgroundColor: alert.is_read ? theme.recessed : theme.card,
                          borderColor: alert.is_read ? theme.border : theme.ochreBorder,
                        }}
                        className="p-4 rounded-xl border transition-all"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex items-center gap-2">
                            <span
                              style={getSeverityStyle(alert.severity, theme)}
                              className="px-2 py-0.5 rounded text-[10px] font-mono font-bold uppercase border"
                            >
                              {alert.severity}
                            </span>
                            <span className="text-[11px] font-mono" style={{ color: theme.inkSubtle }}>
                              {formatTime(alert.time)}
                            </span>
                          </div>

                          {!alert.is_read ? (
                            <button
                              onClick={() => handleMarkAlertRead(alert.id)}
                              style={{ color: theme.primary }}
                              className="text-[11px] font-semibold hover:underline"
                            >
                              Mark as Read
                            </button>
                          ) : (
                            <span className="text-[11px]" style={{ color: theme.inkSubtle }}>
                              Đã đọc
                            </span>
                          )}
                        </div>

                        <h3 className="text-sm font-bold mt-2" style={{ color: theme.ink }}>
                          {alert.title}
                        </h3>
                        <p className="text-xs mt-1 leading-relaxed" style={{ color: theme.inkMuted }}>
                          {alert.detail}
                        </p>
                        <div
                          style={{
                            backgroundColor: theme.recessed,
                            borderColor: theme.border,
                            color: theme.ink,
                          }}
                          className="mt-2.5 px-3 py-2 rounded-lg border text-[11px]"
                        >
                          <strong>Khuyến nghị:</strong> {alert.recommendation}
                        </div>
                      </div>
                    ))
                )}
              </div>
            </div>

            <div
              style={{ backgroundColor: theme.card, borderColor: theme.border }}
              className="lg:col-span-5 rounded-2xl border p-5"
            >
              <div style={{ borderColor: theme.border }} className="pb-4 border-b">
                <h2 className="text-base font-bold flex items-center gap-2" style={{ color: theme.ink }}>
                  <Laptop className="w-4 h-4" style={{ color: theme.primary }} />
                  Phiên Đăng Nhập Hoạt Động
                </h2>
                <p className="text-xs mt-0.5 font-mono" style={{ color: theme.inkMuted }}>
                  Đăng xuất thiết bị bạn không nhận ra.
                </p>
              </div>

              <div className="space-y-3 mt-4">
                {sessions.map((session) => (
                  <div
                    key={session.id}
                    style={{
                      backgroundColor: session.is_current ? theme.primarySoft : theme.recessed,
                      borderColor: session.is_current ? theme.primaryBorder : theme.border,
                    }}
                    className="p-4 rounded-xl border"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div
                          style={{ backgroundColor: theme.card, color: theme.ink }}
                          className="w-9 h-9 rounded-lg flex items-center justify-center"
                        >
                          {session.os.includes('iOS') || session.os.includes('Android') ? (
                            <Smartphone className="w-4 h-4" />
                          ) : (
                            <Laptop className="w-4 h-4" />
                          )}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="text-xs font-bold" style={{ color: theme.ink }}>
                              {session.browser} · {session.os}
                            </p>
                            {session.is_current && (
                              <span
                                style={{
                                  backgroundColor: theme.forestSoft,
                                  color: theme.forest,
                                  borderColor: theme.forestBorder,
                                }}
                                className="px-2 py-0.5 rounded-full text-[10px] font-semibold border"
                              >
                                Current Session
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-mono mt-0.5" style={{ color: theme.inkMuted }}>
                            IP: {session.ip} · ID #{session.id}
                          </p>
                        </div>
                      </div>

                      {!session.is_current && (
                        <button
                          onClick={() => handleRevokeSession(session)}
                          style={{
                            backgroundColor: theme.vermilionSoft,
                            color: theme.vermilion,
                            borderColor: theme.vermilionBorder,
                          }}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border hover:opacity-90 transition-opacity"
                        >
                          Thu hồi phiên
                        </button>
                      )}
                    </div>

                    <div
                      style={{ borderColor: theme.border, color: theme.inkMuted }}
                      className="mt-3 pt-2.5 border-t flex items-center justify-between text-[11px] font-mono"
                    >
                      <span>Tạo: {formatTime(session.created_at)}</span>
                      <span>Hoạt động: {formatTime(session.last_active)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div
            style={{ backgroundColor: theme.card, borderColor: theme.border }}
            className="rounded-2xl border p-5"
          >
            <div style={{ borderColor: theme.border }} className="flex items-center justify-between pb-4 border-b">
              <div>
                <h2 className="text-base font-bold" style={{ color: theme.ink }}>
                  Lịch Sử Đăng Nhập Tài Khoản
                </h2>
                <p className="text-xs mt-0.5 font-mono" style={{ color: theme.inkMuted }}>
                  Các lần đăng nhập gần đây
                </p>
              </div>
              <span className="text-xs font-mono" style={{ color: theme.inkMuted }}>
                Tổng cộng: {apiOnline ? historyTotal : loginHistory.length} bản ghi
              </span>
            </div>

            <div className="overflow-x-auto mt-3">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr
                    style={{ borderColor: theme.border, color: theme.inkSubtle }}
                    className="border-b text-[11px] font-mono uppercase"
                  >
                    <th className="py-2.5 px-3">Thời Gian</th>
                    <th className="py-2.5 px-3">Địa Chỉ IP</th>
                    <th className="py-2.5 px-3">Trình Duyệt / HĐH</th>
                    <th className="py-2.5 px-3">Trạng Thái</th>
                    <th className="py-2.5 px-3">Ghi Chú Thiết Bị</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-xs" style={{ borderColor: theme.border }}>
                  {loginHistory.map((item) => (
                    <tr key={item.id} style={{ borderColor: theme.border }}>
                      <td className="py-3 px-3 font-mono" style={{ color: theme.inkMuted }}>
                        {formatTime(item.time)}
                      </td>
                      <td className="py-3 px-3 font-mono font-bold" style={{ color: theme.ink }}>
                        {item.ip}
                      </td>
                      <td className="py-3 px-3" style={{ color: theme.ink }}>
                        {item.browser} · <span style={{ color: theme.inkMuted }}>{item.os}</span>
                      </td>
                      <td className="py-3 px-3">
                        {item.success ? (
                          <span
                            style={{
                              backgroundColor: theme.forestSoft,
                              color: theme.forest,
                              borderColor: theme.forestBorder,
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            Success
                          </span>
                        ) : (
                          <span
                            style={{
                              backgroundColor: theme.vermilionSoft,
                              color: theme.vermilion,
                              borderColor: theme.vermilionBorder,
                            }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold border"
                          >
                            <XCircle className="w-3 h-3" />
                            Failed
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3">
                        {item.is_new_device ? (
                          <span
                            style={{
                              backgroundColor: theme.ochreSoft,
                              color: theme.ochre,
                              borderColor: theme.ochreBorder,
                            }}
                            className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold border"
                          >
                            New Device
                          </span>
                        ) : (
                          <span className="text-[11px]" style={{ color: theme.inkSubtle }}>
                            Thiết bị quen thuộc
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {apiOnline && totalHistoryPages > 1 && (
              <div
                style={{ borderColor: theme.border, color: theme.inkMuted }}
                className="mt-4 pt-3 border-t flex items-center justify-between text-xs font-mono"
              >
                <span>
                  Trang {historyPage} / {totalHistoryPages}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    disabled={historyPage <= 1}
                    onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                    style={{ backgroundColor: theme.recessed, borderColor: theme.border, color: theme.ink }}
                    className="px-2.5 py-1 rounded-lg border disabled:opacity-40"
                  >
                    Trước
                  </button>
                  <button
                    disabled={historyPage >= totalHistoryPages}
                    onClick={() => setHistoryPage((p) => Math.min(totalHistoryPages, p + 1))}
                    style={{ backgroundColor: theme.recessed, borderColor: theme.border, color: theme.ink }}
                    className="px-2.5 py-1 rounded-lg border disabled:opacity-40"
                  >
                    Sau
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
