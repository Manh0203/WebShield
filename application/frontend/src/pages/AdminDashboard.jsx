import CreateCourseForm from '../components/CreateCourseForm';
import Permissions from './Permissions';
import {Accounts} from '../components/Accounts';
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Globe,
  Lock,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sliders,
  Unlock,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { apiClient, normalizeApiError } from '../api/client';
import TrafficTimeseriesChart from '../components/TrafficTimeseriesChart';
import { INITIAL_EVENTS, MOCK_TIMESERIES } from '../data/mockData';
import { formatTime, getActionMeta } from '../utils/formatters';

export default function AdminDashboard({
  currentUser,
  theme,
  apiOnline,
  events,
  setEvents,
  blockedList,
  setBlockedList,
  settings,
  setSettings,
  setSelectedEvent,
  onHandleApiFailure,
  addToast,
  onOpenSimulator,
}) {
  const [activeTab, setActiveTab] = useState('overview');
  const [timeRange, setTimeRange] = useState('24h');
  const [loading, setLoading] = useState(false);

  const [liveStats, setLiveStats] = useState(null);
  const [liveSeries, setLiveSeries] = useState([]);
  const [topIps, setTopIps] = useState([
    { ip: '10.0.0.9', events: 87, max_risk: 95, blocked: true },
    { ip: '192.168.1.45', events: 42, max_risk: 95, blocked: true },
    { ip: '203.113.14.8', events: 29, max_risk: 86, blocked: false },
    { ip: '45.77.12.104', events: 19, max_risk: 82, blocked: false },
  ]);

  const [typeFilter, setTypeFilter] = useState('all');
  const [actionFilter, setActionFilter] = useState('all');
  const [minRisk, setMinRisk] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [eventPage, setEventPage] = useState(1);
  const [eventTotal, setEventTotal] = useState(events.length);

  const [addBlockOpen, setAddBlockOpen] = useState(false);
  const [newBlockTargetType, setNewBlockTargetType] = useState('ip');
  const [newBlockTarget, setNewBlockTarget] = useState('');
  const [newBlockReason, setNewBlockReason] = useState('');
  const [newBlockDuration, setNewBlockDuration] = useState(30);

  const fetchOverview = useCallback(async (showSpinner = false) => {
    if (!apiOnline) return;
    if (showSpinner) setLoading(true);
    try {
      const interval = timeRange === '1h' ? '5m' : '1h';
      const [sRes, tsRes, ipRes, cfgRes] = await Promise.all([
        apiClient.get('/admin/stats', { params: { range: timeRange } }),
        apiClient.get('/admin/stats/timeseries', { params: { range: timeRange, interval } }),
        apiClient.get('/admin/stats/top-ips'),
        apiClient.get('/admin/settings'),
      ]);
      setLiveStats(sRes.data);
      setLiveSeries(tsRes.data.points || []);
      setTopIps(ipRes.data.items || []);
      setSettings(cfgRes.data);
    } catch (err) {
      onHandleApiFailure(normalizeApiError(err));
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [apiOnline, timeRange, setSettings, onHandleApiFailure]);

  const [refreshVersion, setRefreshVersion] = useState(0);
  useEffect(() => {
    if (!apiOnline || activeTab !== 'events') return;
    const controller = new AbortController();
    let timer;
    const refresh = async () => {

      try {
        const res = await apiClient.get('/admin/events', {
          signal: controller.signal,
          params: {
            type: typeFilter !== 'all' ? typeFilter : undefined,
            action: actionFilter !== 'all' ? actionFilter : undefined,
            min_risk: minRisk > 0 ? minRisk : undefined,
            q: searchTerm.trim() || undefined,
            page: eventPage,
            page_size: 20,
          },
        });
        if (controller.signal.aborted) return;
        setEvents(res.data.items || []);
        setEventTotal(res.data.total || 0);
      } catch (err) {
        if (!controller.signal.aborted) onHandleApiFailure(normalizeApiError(err));
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          timer = window.setTimeout(refresh, 3000);
        }
      }
    };
    refresh();
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      setLoading(false);
    };
  }, [
    activeTab,
    refreshVersion,
    apiOnline,
    typeFilter,
    actionFilter,
    minRisk,
    searchTerm,
    eventPage,
    setEvents,
    onHandleApiFailure,
  ]);

  const fetchBlocked = useCallback(async (showSpinner = false) => {
    if (!apiOnline) return;
    if (showSpinner) setLoading(true);
    try {
      const res = await apiClient.get('/admin/blocked');
      setBlockedList(res.data.items || []);
    } catch (err) {
      onHandleApiFailure(normalizeApiError(err));
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, [apiOnline, setBlockedList, onHandleApiFailure]);

  useEffect(() => {
    if (!apiOnline) return;
    let cancelled = false;
    (async () => {
      try {
        if (activeTab === 'overview') {
          const interval = timeRange === '1h' ? '5m' : '1h';
          const [sRes, tsRes, ipRes, cfgRes] = await Promise.all([
            apiClient.get('/admin/stats', { params: { range: timeRange } }),
            apiClient.get('/admin/stats/timeseries', { params: { range: timeRange, interval } }),
            apiClient.get('/admin/stats/top-ips'),
            apiClient.get('/admin/settings'),
          ]);
          if (cancelled) return;
          setLiveStats(sRes.data);
          setLiveSeries(tsRes.data.points || []);
          setTopIps(ipRes.data.items || []);
          setSettings(cfgRes.data);
        } else if (activeTab === 'blocked') {
          const res = await apiClient.get('/admin/blocked');
          if (cancelled) return;
          setBlockedList(res.data.items || []);
        }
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
    timeRange,
    typeFilter,
    actionFilter,
    minRisk,
    searchTerm,
    eventPage,
    setSettings,
    setEvents,
    setBlockedList,
    onHandleApiFailure,
  ]);

  const baseStats = useMemo(() => {
    if (apiOnline && liveStats) {
      return {
        total: liveStats.total_requests || 0,
        allowed: liveStats.allowed || 0,
        suspicious: liveStats.suspicious || 0,
        blocked: liveStats.blocked || 0,
      };
    }
    const extraEvents = Math.max(0, events.length - INITIAL_EVENTS.length);
    if (timeRange === '1h') {
      return { total: 2260 + extraEvents, allowed: 2180, suspicious: 48 + extraEvents, blocked: 32 + extraEvents };
    }
    if (timeRange === '7d') {
      return {
        total: 85000 + extraEvents,
        allowed: 82100,
        suspicious: 1750 + extraEvents,
        blocked: 1150 + extraEvents,
      };
    }
    return {
      total: 12000 + extraEvents,
      allowed: 11500,
      suspicious: 300 + extraEvents,
      blocked: 200 + extraEvents,
    };
  }, [apiOnline, liveStats, timeRange, events.length]);

  const attackBreakdown = useMemo(() => {
    if (apiOnline && liveStats?.by_type) {
      return liveStats.by_type;
    }
    const counts = { sqli: 40, xss: 25, brute_force: 60, bot: 120, other: 55 };
    events.slice(0, Math.max(0, events.length - INITIAL_EVENTS.length)).forEach((ev) => {
      if (counts[ev.type] !== undefined) counts[ev.type] += 1;
      else counts.other += 1;
    });
    return counts;
  }, [apiOnline, liveStats, events]);

  const filteredEvents = useMemo(() => {
    if (apiOnline) return events;
    return events.filter((ev) => {
      if (typeFilter !== 'all' && ev.type !== typeFilter) return false;
      if (actionFilter !== 'all' && ev.action !== actionFilter) return false;
      if (ev.risk_score < minRisk) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const matchIp = ev.ip.toLowerCase().includes(q);
        const matchPath = ev.path.toLowerCase().includes(q);
        const matchUser = (ev.username || '').toLowerCase().includes(q);
        if (!matchIp && !matchPath && !matchUser) return false;
      }
      return true;
    });
  }, [apiOnline, events, typeFilter, actionFilter, minRisk, searchTerm]);

  const handleOpenEventDetail = async (ev) => {
    if (apiOnline) {
      try {
        const res = await apiClient.get(`/admin/events/${ev.id}`);
        setSelectedEvent(res.data);
        return;
      } catch (err) {
        onHandleApiFailure(normalizeApiError(err));
      }
    }
    setSelectedEvent(ev);
  };

  const handleQuickBlockIp = async (ip, reason = 'Top Attacking IP — Chặn từ SOC Overview') => {
    if (apiOnline) {
      try {
        await apiClient.post('/admin/blocked', {
          target_type: 'ip',
          target: ip,
          reason,
          duration_minutes: 60,
        });
        addToast('Đã chặn IP (201)', `IP ${ip} đã được thêm vào danh sách chặn trong 60 phút.`, 'success');
        await fetchOverview();
      } catch (err) {
        onHandleApiFailure(normalizeApiError(err));
      }
      return;
    }

    if (blockedList.some((b) => b.target === ip)) {
      addToast('Đã có trong Blocklist', `IP ${ip} hiện đang bị chặn.`, 'info');
      return;
    }
    setBlockedList((prev) => [
      {
        id: Date.now(),
        target_type: 'ip',
        target: ip,
        reason,
        created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 60 * 60000).toISOString(),
        created_by: 'admin',
      },
      ...prev,
    ]);
    addToast('Đã chặn IP (201)', `IP ${ip} đã được thêm vào danh sách chặn trong 60 phút.`, 'success');
  };

  const handleCreateBlockRule = async (e) => {
    e.preventDefault();
    if (!newBlockTarget.trim()) return;

    if (apiOnline) {
      try {
        await apiClient.post('/admin/blocked', {
          target_type: newBlockTargetType,
          target: newBlockTarget.trim(),
          reason: newBlockReason.trim() || 'Chặn thủ công bởi Quản trị viên SOC',
          duration_minutes: Number(newBlockDuration),
        });
        addToast(
          'Đã tạo quy tắc chặn',
          `Đã chặn ${newBlockTargetType.toUpperCase()}: ${newBlockTarget.trim()}.`,
          'success'
        );
        setNewBlockTarget('');
        setNewBlockReason('');
        setAddBlockOpen(false);
        await fetchBlocked();
      } catch (err) {
        onHandleApiFailure(normalizeApiError(err));
      }
      return;
    }

    setBlockedList((prev) => [
      {
        id: Date.now(),
        target_type: newBlockTargetType,
        target: newBlockTarget.trim(),
        reason: newBlockReason.trim() || 'Chặn thủ công bởi Quản trị viên SOC',
        created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + Number(newBlockDuration) * 60000).toISOString(),
        created_by: 'admin',
      },
      ...prev,
    ]);
    addToast(
      'Đã tạo quy tắc chặn',
      `Đã chặn ${newBlockTargetType.toUpperCase()}: ${newBlockTarget.trim()}.`,
      'success'
    );
    setNewBlockTarget('');
    setNewBlockReason('');
    setAddBlockOpen(false);
  };

  const handleUnblock = async (item) => {
    if (apiOnline) {
      try {
        await apiClient.delete(`/admin/blocked/${item.id}`);
        addToast('Đã gỡ chặn', `Đã mở khóa ${item.target}.`, 'info');
        await fetchBlocked();
      } catch (err) {
        onHandleApiFailure(normalizeApiError(err));
      }
      return;
    }

    setBlockedList((prev) => prev.filter((b) => b.id !== item.id));
    addToast('Đã gỡ chặn', `Đã mở khóa ${item.target}.`, 'info');
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    if (
      !(
        settings.risk_threshold_delay <= settings.risk_threshold_challenge &&
        settings.risk_threshold_challenge <= settings.risk_threshold_block
      )
    ) {
      addToast('400 BAD_REQUEST', 'Ngưỡng phải thỏa mãn: Delay ≤ Challenge ≤ Block.', 'error');
      return;
    }

    if (apiOnline) {
      try {
        const res = await apiClient.put('/admin/settings', settings);
        setSettings(res.data);
        addToast(
          'Đã lưu cấu hình vào Database',
          `Chế độ: ${res.data.mode.toUpperCase()} · Block Threshold: ${res.data.risk_threshold_block}.`,
          'success'
        );
      } catch (err) {
        onHandleApiFailure(normalizeApiError(err));
      }
      return;
    }

    addToast(
      'Đã lưu cấu hình',
      `Chế độ: ${settings.mode.toUpperCase()} · Block Threshold: ${settings.risk_threshold_block}.`,
      'success'
    );
  };

  const totalEventPages = Math.max(1, Math.ceil(eventTotal / 20));

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div
        style={{ backgroundColor: theme.card, borderColor: theme.border }}
        className="rounded-2xl border p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
      >
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <span
              style={{
                backgroundColor: theme.petrolSoft,
                color: theme.petrol,
                borderColor: theme.petrolBorder,
              }}
              className="px-2.5 py-0.5 rounded-md text-xs font-mono font-bold border"
            >
              Admin SOC
            </span>
            <span
              style={
                settings.mode === 'blocking'
                  ? {
                      backgroundColor: theme.forestSoft,
                      color: theme.forest,
                      borderColor: theme.forestBorder,
                    }
                  : {
                      backgroundColor: theme.ochreSoft,
                      color: theme.ochre,
                      borderColor: theme.ochreBorder,
                    }
              }
              className="px-2.5 py-0.5 rounded-md text-xs font-mono font-bold border"
            >
              {settings.mode==='blocking'?'Đang chặn':'Chỉ giám sát'}
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-bold mt-1.5" style={{ color: theme.ink }}>
            Giám sát an toàn hệ thống
          </h1>
          <p className="text-xs sm:text-sm mt-0.5" style={{ color: theme.inkMuted }}>
            Xem các sự kiện bất thường và quản lý tài khoản sinh viên.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {import.meta.env.VITE_DEMO !== 'false' && !apiOnline && (<button
            onClick={onOpenSimulator}
            style={{
              backgroundColor: theme.vermilionSoft,
              color: theme.vermilion,
              borderColor: theme.vermilionBorder,
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold border hover:opacity-90 transition-opacity"
          >
            <Zap className="w-3.5 h-3.5" />
            Inject Test Attack
          </button>)}
        </div>
      </div>

      <div
        style={{ borderColor: theme.border }}
        className="flex flex-wrap items-center justify-between gap-4 border-b pb-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'overview', label: 'Tổng quan', icon: Activity },
            { id: 'events', label: `Sự kiện (${apiOnline ? eventTotal : events.length})`, icon: ShieldAlert },
            { id: 'blocked', label: `Danh sách chặn (${blockedList.length})`, icon: Lock },
            ...(apiOnline ? [{id:'students',label:'Sinh viên',icon:Users}] : []),
            ...(apiOnline && currentUser.role==='admin' ? [{ id: 'courses', label: 'Học phần', icon: Plus }, { id: 'permissions', label: 'Phân quyền', icon: Lock }] : []),
            { id: 'settings', label: 'Chính sách', icon: Sliders },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                style={
                  isActive
                    ? { backgroundColor: theme.primary, color: theme.primaryText }
                    : { backgroundColor: theme.card, color: theme.inkMuted, borderColor: theme.border }
                }
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold border border-transparent transition-all"
              >
                <Icon className="w-4 h-4" />
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2">
          {apiOnline && !['students', 'permissions', 'courses'].includes(activeTab) && (
            <button
              onClick={() => {
                if (activeTab === 'overview') fetchOverview(true);
                else if (activeTab === 'events') setRefreshVersion(value => value + 1);
                else if (activeTab === 'blocked') fetchBlocked(true);
              }}
              style={{ borderColor: theme.border, backgroundColor: theme.card, color: theme.ink }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-mono"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              Làm mới
            </button>
          )}
          {activeTab === 'overview' && (
            <div
              style={{ backgroundColor: theme.recessed, borderColor: theme.border }}
              className="flex items-center gap-1 border p-1 rounded-xl"
            >
              {['1h', '24h', '7d'].map((r) => (
                <button
                  key={r}
                  onClick={() => setTimeRange(r)}
                  style={
                    timeRange === r
                      ? { backgroundColor: theme.primary, color: theme.primaryText }
                      : { color: theme.inkMuted }
                  }
                  className="px-3 py-1 rounded-lg text-xs font-mono font-bold transition-colors"
                >
                  {r}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {apiOnline && activeTab === 'courses' && currentUser.role === 'admin' && (
        <CreateCourseForm theme={theme} onAuthFailure={onHandleApiFailure} />
      )}
      {activeTab==='permissions' && currentUser.role==='admin' &&
        <Permissions currentUser={currentUser} notify={addToast} fail={onHandleApiFailure}/>}
      {activeTab==='students' && <Accounts notify={addToast} fail={onHandleApiFailure}/>}
      {activeTab === 'overview' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div style={{ backgroundColor: theme.card, borderColor: theme.border }} className="rounded-2xl border p-5">
              <div className="flex items-center justify-between text-xs" style={{ color: theme.inkMuted }}>
                <span>Total Requests ({timeRange})</span>
                <Globe className="w-4 h-4" style={{ color: theme.primary }} />
              </div>
              <p className="text-2xl font-bold font-mono mt-2" style={{ color: theme.ink }}>
                {baseStats.total.toLocaleString()}
              </p>
              <p className="text-[11px] font-mono mt-1" style={{ color: theme.forest }}>
                Allowed + Suspicious + Blocked
              </p>
            </div>

            <div style={{ backgroundColor: theme.card, borderColor: theme.border }} className="rounded-2xl border p-5">
              <div className="flex items-center justify-between text-xs" style={{ color: theme.inkMuted }}>
                <span>Allowed Traffic</span>
                <CheckCircle2 className="w-4 h-4" style={{ color: theme.forest }} />
              </div>
              <p className="text-2xl font-bold font-mono mt-2" style={{ color: theme.forest }}>
                {baseStats.allowed.toLocaleString()}
              </p>
              <p className="text-[11px] font-mono mt-1" style={{ color: theme.inkMuted }}>
                {baseStats.total ? ((baseStats.allowed / baseStats.total) * 100).toFixed(1) : '0.0'}% lưu lượng hợp lệ
              </p>
            </div>

            <div style={{ backgroundColor: theme.card, borderColor: theme.border }} className="rounded-2xl border p-5">
              <div className="flex items-center justify-between text-xs" style={{ color: theme.inkMuted }}>
                <span>Suspicious / Challenged</span>
                <AlertTriangle className="w-4 h-4" style={{ color: theme.ochre }} />
              </div>
              <p className="text-2xl font-bold font-mono mt-2" style={{ color: theme.ochre }}>
                {baseStats.suspicious.toLocaleString()}
              </p>
              <p className="text-[11px] font-mono mt-1" style={{ color: theme.inkMuted }}>
                detected + delayed + challenged
              </p>
            </div>

            <div style={{ backgroundColor: theme.card, borderColor: theme.border }} className="rounded-2xl border p-5">
              <div className="flex items-center justify-between text-xs" style={{ color: theme.inkMuted }}>
                <span>Blocked Threats</span>
                <ShieldAlert className="w-4 h-4" style={{ color: theme.vermilion }} />
              </div>
              <p className="text-2xl font-bold font-mono mt-2" style={{ color: theme.vermilion }}>
                {baseStats.blocked.toLocaleString()}
              </p>
              <p className="text-[11px] font-mono mt-1" style={{ color: theme.vermilion }}>
                WAF CRS + Risk Score ≥ {settings.risk_threshold_block}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <div
              style={{ backgroundColor: theme.card, borderColor: theme.border }}
              className="lg:col-span-8 rounded-2xl border p-5"
            >
              <div
                style={{ borderColor: theme.border }}
                className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b"
              >
                <div>
                  <h2 className="text-base font-bold" style={{ color: theme.ink }}>
                    Traffic & Threat Timeseries
                  </h2>
                  <p className="text-xs font-mono" style={{ color: theme.inkMuted }}>
                    Khoảng thời gian · {timeRange}
                  </p>
                </div>
                <div className="flex items-center gap-4 text-xs" style={{ color: theme.inkMuted }}>
                  <span className="flex items-center gap-1.5">
                    <span style={{ backgroundColor: theme.chartPrimary }} className="w-2.5 h-2.5 rounded-full" /> Allowed
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span style={{ backgroundColor: theme.chartWarn }} className="w-2.5 h-2.5 rounded-full" /> Suspicious
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span style={{ backgroundColor: theme.chartDanger }} className="w-2.5 h-2.5 rounded-full" /> Blocked
                  </span>
                </div>
              </div>

              <TrafficTimeseriesChart
                theme={theme}
                points={apiOnline ? liveSeries : MOCK_TIMESERIES[timeRange]}
              />
            </div>

            <div
              style={{ backgroundColor: theme.card, borderColor: theme.border }}
              className="lg:col-span-4 rounded-2xl border p-5 flex flex-col justify-between"
            >
              <div>
                <h2 className="text-base font-bold" style={{ color: theme.ink }}>
                  Attack Vector Distribution
                </h2>
                <p className="text-xs mt-0.5" style={{ color: theme.inkMuted }}>
                  Phân loại từ Gateway WAF & Backend
                </p>

                <div className="space-y-4 mt-5">
                  {[
                    { key: 'bot', label: 'Bot Registration Scalper', color: theme.ochre, count: attackBreakdown.bot || 0 },
                    { key: 'brute_force', label: 'Brute-Force Login', color: theme.petrol, count: attackBreakdown.brute_force || 0 },
                    { key: 'other', label: 'Rate Limit & Other', color: theme.primary, count: attackBreakdown.other || 0 },
                    { key: 'sqli', label: 'SQL Injection (CRS 942)', color: theme.vermilion, count: attackBreakdown.sqli || 0 },
                    { key: 'xss', label: 'Cross-Site Scripting (CRS 941)', color: theme.vermilion, count: attackBreakdown.xss || 0 },
                  ].map((item) => {
                    const maxVal = Math.max(...Object.values(attackBreakdown), 1);
                    const widthPct = Math.round((item.count / maxVal) * 100);
                    return (
                      <div key={item.key}>
                        <div className="flex items-center justify-between text-xs mb-1">
                          <span className="font-medium" style={{ color: theme.ink }}>
                            {item.label}
                          </span>
                          <span className="font-mono font-bold" style={{ color: theme.ink }}>
                            {item.count}
                          </span>
                        </div>
                        <div style={{ backgroundColor: theme.recessed }} className="w-full h-2 rounded-full overflow-hidden">
                          <div
                            style={{ width: `${widthPct}%`, backgroundColor: item.color }}
                            className="h-full rounded-full transition-all duration-500"
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div style={{ borderColor: theme.border, color: theme.inkMuted }} className="mt-6 pt-3 border-t text-[11px]">
                Dữ liệu được tổng hợp trực tiếp từ bảng security_events.
              </div>
            </div>
          </div>

          <div style={{ backgroundColor: theme.card, borderColor: theme.border }} className="rounded-2xl border p-5">
            <div style={{ borderColor: theme.border }} className="flex items-center justify-between pb-4 border-b">
              <div>
                <h2 className="text-base font-bold" style={{ color: theme.ink }}>
                  Top Attacking Source IPs
                </h2>
                <p className="text-xs font-mono" style={{ color: theme.inkMuted }}>
                  Xếp theo số yêu cầu
                </p>
              </div>
              <button
                onClick={() => setActiveTab('events')}
                style={{ color: theme.primary }}
                className="text-xs font-semibold hover:underline inline-flex items-center gap-1"
              >
                Xem tất cả sự kiện <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="overflow-x-auto mt-3">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr
                    style={{ borderColor: theme.border, color: theme.inkSubtle }}
                    className="border-b text-[11px] font-mono uppercase"
                  >
                    <th className="py-2.5 px-3">Source IP</th>
                    <th className="py-2.5 px-3">Tổng Sự Kiện</th>
                    <th className="py-2.5 px-3">Max Risk Score</th>
                    <th className="py-2.5 px-3">Trạng Thái</th>
                    <th className="py-2.5 px-3 text-right">Hành Động Nhanh</th>
                  </tr>
                </thead>
                <tbody className="divide-y text-xs" style={{ borderColor: theme.border }}>
                  {topIps.map((row) => {
                    const isBlocked = apiOnline
                      ? row.blocked
                      : blockedList.some((b) => b.target === row.ip);
                    return (
                      <tr key={row.ip} style={{ borderColor: theme.border }}>
                        <td className="py-3 px-3 font-mono font-bold" style={{ color: theme.ink }}>
                          {row.ip}
                        </td>
                        <td className="py-3 px-3 font-mono">{row.events} sự kiện</td>
                        <td className="py-3 px-3">
                          <span
                            style={{
                              backgroundColor: theme.vermilionSoft,
                              color: theme.vermilion,
                              borderColor: theme.vermilionBorder,
                            }}
                            className="px-2 py-0.5 rounded font-mono font-bold border"
                          >
                            {row.max_risk} / 100
                          </span>
                        </td>
                        <td className="py-3 px-3">
                          {isBlocked ? (
                            <span
                              style={{
                                backgroundColor: theme.vermilionSoft,
                                color: theme.vermilion,
                                borderColor: theme.vermilionBorder,
                              }}
                              className="px-2 py-0.5 rounded text-[11px] font-mono font-bold border"
                            >
                              BLOCKED
                            </span>
                          ) : (
                            <span
                              style={{
                                backgroundColor: theme.ochreSoft,
                                color: theme.ochre,
                                borderColor: theme.ochreBorder,
                              }}
                              className="px-2 py-0.5 rounded text-[11px] font-mono font-bold border"
                            >
                              MONITORING
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {isBlocked ? (
                            <span className="text-[11px] font-mono" style={{ color: theme.inkSubtle }}>
                              Đã nằm trong Blocklist
                            </span>
                          ) : (
                            <button
                              onClick={() => handleQuickBlockIp(row.ip)}
                              style={{ backgroundColor: theme.vermilion, color: '#FFFFFF' }}
                              className="px-3 py-1 rounded-lg text-[11px] font-semibold hover:opacity-90 transition-opacity"
                            >
                              Block IP
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === 'events' && (
        <div
          style={{ backgroundColor: theme.card, borderColor: theme.border }}
          className="rounded-2xl border p-5 space-y-4"
        >
          <div
            style={{ borderColor: theme.border }}
            className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-4 border-b"
          >
            <div className="flex flex-wrap items-center gap-2.5">
              <select
                value={typeFilter}
                onChange={(e) => {
                  setTypeFilter(e.target.value);
                  setEventPage(1);
                }}
                style={{
                  backgroundColor: theme.recessed,
                  borderColor: theme.border,
                  color: theme.ink,
                }}
                className="px-3 py-2 text-xs border rounded-xl font-medium focus:outline-none"
              >
                <option value="all">Loại tấn công: Tất cả</option>
                <option value="sqli">SQL Injection (sqli)</option>
                <option value="xss">XSS (xss)</option>
                <option value="bot">Bot Detection (bot)</option>
                <option value="brute_force">Brute Force (brute_force)</option>
                <option value="rate_limit">Rate Limit (rate_limit)</option>
                <option value="other">Other</option>
              </select>

              <select
                value={actionFilter}
                onChange={(e) => {
                  setActionFilter(e.target.value);
                  setEventPage(1);
                }}
                style={{
                  backgroundColor: theme.recessed,
                  borderColor: theme.border,
                  color: theme.ink,
                }}
                className="px-3 py-2 text-xs border rounded-xl font-medium focus:outline-none"
              >
                <option value="all">Hành động: Tất cả</option>
                <option value="blocked">BLOCKED</option>
                <option value="challenged">CHALLENGED</option>
                <option value="delayed">DELAYED</option>
                <option value="detected">DETECTED</option>
                <option value="allowed">ALLOWED</option>
              </select>

              <div
                style={{
                  backgroundColor: theme.recessed,
                  borderColor: theme.border,
                  color: theme.ink,
                }}
                className="flex items-center gap-2 px-3 py-1.5 border rounded-xl"
              >
                <span className="text-xs" style={{ color: theme.inkMuted }}>
                  Min Risk:
                </span>
                <input
                  type="range"
                  min="0"
                  max="90"
                  step="10"
                  value={minRisk}
                  onChange={(e) => {
                    setMinRisk(Number(e.target.value));
                    setEventPage(1);
                  }}
                  style={{ accentColor: theme.primary }}
                  className="w-20"
                />
                <span className="text-xs font-mono font-bold w-6">{minRisk}</span>
              </div>
            </div>

            <div className="relative w-full lg:w-64">
              <Search
                className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2"
                style={{ color: theme.inkSubtle }}
              />
              <input
                type="text"
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setEventPage(1);
                }}
                placeholder="IP, tài khoản, mã luật, mã yêu cầu…"
                style={{
                  backgroundColor: theme.recessed,
                  borderColor: theme.border,
                  color: theme.ink,
                }}
                className="w-full pl-9 pr-3 py-2 text-xs border rounded-xl focus:outline-none"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr
                  style={{ borderColor: theme.border, color: theme.inkSubtle }}
                  className="border-b text-[11px] font-mono uppercase"
                >
                  <th className="py-2.5 px-3">Thời Gian</th>
                  <th className="py-2.5 px-3">IP / User</th>
                  <th className="py-2.5 px-3">Loại</th>
                  <th className="py-2.5 px-3">Endpoint</th>
                  <th className="py-2.5 px-3">Risk Score</th>
                  <th className="py-2.5 px-3">Hành Động</th>
                  <th className="py-2.5 px-3">Nguồn</th>
                  <th className="py-2.5 px-3 text-right">Forensics</th>
                </tr>
              </thead>
              <tbody className="divide-y text-xs" style={{ borderColor: theme.border }}>
                {filteredEvents.map((ev) => {
                  const actionMeta = getActionMeta(ev.action, theme);
                  return (
                    <tr
                      key={ev.id}
                      onClick={() => handleOpenEventDetail(ev)}
                      style={{ borderColor: theme.border }}
                      className="cursor-pointer transition-opacity hover:opacity-85"
                    >
                      <td className="py-3 px-3 font-mono whitespace-nowrap" style={{ color: theme.inkMuted }}>
                        {formatTime(ev.time)}
                      </td>
                      <td className="py-3 px-3">
                        <p className="font-mono font-bold" style={{ color: theme.ink }}>
                          {ev.ip}
                        </p>
                        <p className="text-[11px] font-mono" style={{ color: theme.inkMuted }}>
                          {ev.username || 'anonymous'}
                        </p>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          style={{ backgroundColor: theme.recessed, color: theme.ink }}
                          className="px-2 py-0.5 rounded font-mono text-[11px] font-semibold uppercase"
                        >
                          {ev.type}
                        </span>
                      </td>
                      <td className="py-3 px-3 font-mono text-[11px] max-w-[200px] truncate" style={{ color: theme.inkMuted }}>
                        {ev.path}
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-bold w-6" style={{ color: theme.ink }}>
                            {ev.risk_score}
                          </span>
                          <div style={{ backgroundColor: theme.recessed }} className="w-14 h-1.5 rounded-full overflow-hidden">
                            <div
                              style={{
                                width: `${ev.risk_score}%`,
                                backgroundColor:
                                  ev.risk_score >= 85
                                    ? theme.vermilion
                                    : ev.risk_score >= 60
                                    ? theme.ochre
                                    : theme.primary,
                              }}
                              className="h-full rounded-full"
                            />
                          </div>
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span
                          style={actionMeta.style}
                          className="px-2 py-0.5 rounded text-[10px] font-mono font-bold border"
                        >
                          {actionMeta.label}
                        </span>
                      </td>
                      <td className="py-3 px-3">
                        <span className="text-[11px] font-mono" style={{ color: theme.inkMuted }}>
                          {ev.source === 'gateway' ? 'gateway (WAF)' : 'backend (Bot)'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleOpenEventDetail(ev);
                          }}
                          style={{ color: theme.primary }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold hover:underline"
                        >
                          Chi tiết <ChevronRight className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {apiOnline && totalEventPages > 1 && (
            <div
              style={{ borderColor: theme.border, color: theme.inkMuted }}
              className="pt-3 border-t flex flex-wrap gap-3 items-center justify-between text-xs"
            >
              <span>
                Trang {eventPage} / {totalEventPages} ({eventTotal} sự kiện)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  disabled={eventPage <= 1}
                  onClick={() => setEventPage((p) => Math.max(1, p - 1))}
                  style={{ backgroundColor: theme.recessed, borderColor: theme.border, color: theme.ink }}
                  className="px-2.5 py-1 rounded-lg border disabled:opacity-40"
                >
                  Trước
                </button>
                {Array.from({length:Math.min(5,totalEventPages)},(_,i)=>Math.max(1,Math.min(eventPage-2,totalEventPages-4))+i).map(n=>
                  <button key={n} className="portal-tab" aria-current={n===eventPage?'page':undefined} onClick={()=>setEventPage(n)}>{n}</button>)}
                <form key={eventPage} className="flex gap-1" onSubmit={e=>{e.preventDefault();setEventPage(Number(e.currentTarget.elements.page.value))}}>
                  <input className="border rounded px-2 w-20" type="number" name="page" aria-label="Số trang" min={1} max={totalEventPages} required defaultValue={eventPage}/>
                  <button className="portal-tab">Đến trang</button>
                </form>
                <button
                  disabled={eventPage >= totalEventPages}
                  onClick={() => setEventPage((p) => Math.min(totalEventPages, p + 1))}
                  style={{ backgroundColor: theme.recessed, borderColor: theme.border, color: theme.ink }}
                  className="px-2.5 py-1 rounded-lg border disabled:opacity-40"
                >
                  Sau
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'blocked' && (
        <div
          style={{ backgroundColor: theme.card, borderColor: theme.border }}
          className="rounded-2xl border p-5 space-y-4"
        >
          <div
            style={{ borderColor: theme.border }}
            className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b"
          >
            <div>
              <h2 className="text-base font-bold" style={{ color: theme.ink }}>
                Danh Sách IP & Tài Khoản Bị Chặn
              </h2>
              <p className="text-xs font-mono" style={{ color: theme.inkMuted }}>
                Quản lý IP và tài khoản bị chặn tạm thời
              </p>
            </div>
            <button
              onClick={() => setAddBlockOpen(true)}
              style={{ backgroundColor: theme.primary, color: theme.primaryText }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold hover:opacity-95 transition-opacity"
            >
              <Plus className="w-4 h-4" />
              Add Block Rule
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr
                  style={{ borderColor: theme.border, color: theme.inkSubtle }}
                  className="border-b text-[11px] font-mono uppercase"
                >
                  <th className="py-2.5 px-3">Loại</th>
                  <th className="py-2.5 px-3">Đối Tượng (IP / User)</th>
                  <th className="py-2.5 px-3">Lý Do Chặn</th>
                  <th className="py-2.5 px-3">Hết Hạn</th>
                  <th className="py-2.5 px-3">Nguồn Tạo</th>
                  <th className="py-2.5 px-3 text-right">Thao Tác</th>
                </tr>
              </thead>
              <tbody className="divide-y text-xs" style={{ borderColor: theme.border }}>
                {blockedList.map((item) => (
                  <tr key={item.id} style={{ borderColor: theme.border }}>
                    <td className="py-3 px-3">
                      <span
                        style={{ backgroundColor: theme.recessed, color: theme.ink }}
                        className="px-2 py-0.5 rounded font-mono text-[11px] font-bold uppercase"
                      >
                        {item.target_type}
                      </span>
                    </td>
                    <td className="py-3 px-3 font-mono font-bold" style={{ color: theme.vermilion }}>
                      {item.target}
                    </td>
                    <td className="py-3 px-3" style={{ color: theme.ink }}>
                      {item.reason}
                    </td>
                    <td className="py-3 px-3 font-mono" style={{ color: theme.inkMuted }}>
                      {formatTime(item.expires_at)}
                    </td>
                    <td className="py-3 px-3">
                      <span
                        style={{
                          backgroundColor: theme.petrolSoft,
                          color: theme.petrol,
                          borderColor: theme.petrolBorder,
                        }}
                        className="px-2 py-0.5 rounded text-[11px] font-mono font-semibold border"
                      >
                        {item.created_by}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        onClick={() => handleUnblock(item)}
                        style={{
                          backgroundColor: theme.recessed,
                          color: theme.ink,
                          borderColor: theme.border,
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold border hover:opacity-80 transition-opacity"
                      >
                        <Unlock className="w-3 h-3" />
                        Unblock
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {addBlockOpen && (
            <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
              <div
                style={{ backgroundColor: theme.card, borderColor: theme.borderStrong }}
                className="rounded-2xl border max-w-md w-full p-6 shadow-xl"
              >
                <div style={{ borderColor: theme.border }} className="flex items-center justify-between pb-3 border-b">
                  <h3 className="text-base font-bold" style={{ color: theme.ink }}>
                    Thêm Quy Tắc Chặn Mới
                  </h3>
                  <button onClick={() => setAddBlockOpen(false)} style={{ color: theme.inkMuted }}>
                    <X className="w-5 h-5" />
                  </button>
                </div>

                <form onSubmit={handleCreateBlockRule} className="space-y-4 mt-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1" style={{ color: theme.ink }}>
                      Loại mục tiêu (target_type)
                    </label>
                    <select
                      value={newBlockTargetType}
                      onChange={(e) => setNewBlockTargetType(e.target.value)}
                      style={{
                        backgroundColor: theme.recessed,
                        borderColor: theme.border,
                        color: theme.ink,
                      }}
                      className="w-full px-3 py-2 text-xs border rounded-xl"
                    >
                      <option value="ip">Địa chỉ IP (ip)</option>
                      <option value="user">Tài khoản sinh viên (user)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1" style={{ color: theme.ink }}>
                      {newBlockTargetType === 'ip' ? 'Địa chỉ IP' : 'Tên tài khoản (vd: sv009)'}
                    </label>
                    <input
                      type="text"
                      required
                      value={newBlockTarget}
                      onChange={(e) => setNewBlockTarget(e.target.value)}
                      placeholder={newBlockTargetType === 'ip' ? '10.0.0.99' : 'sv009'}
                      style={{
                        backgroundColor: theme.recessed,
                        borderColor: theme.border,
                        color: theme.ink,
                      }}
                      className="w-full px-3 py-2 text-xs font-mono border rounded-xl"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1" style={{ color: theme.ink }}>
                      Lý do chặn
                    </label>
                    <input
                      type="text"
                      required
                      value={newBlockReason}
                      onChange={(e) => setNewBlockReason(e.target.value)}
                      placeholder="Phát hiện hành vi quét lỗ hổng / Bot đăng ký"
                      style={{
                        backgroundColor: theme.recessed,
                        borderColor: theme.border,
                        color: theme.ink,
                      }}
                      className="w-full px-3 py-2 text-xs border rounded-xl"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1" style={{ color: theme.ink }}>
                      Thời hạn (phút)
                    </label>
                    <input
                      type="number"
                      min="5"
                      max="10080"
                      value={newBlockDuration}
                      onChange={(e) => setNewBlockDuration(e.target.value)}
                      style={{
                        backgroundColor: theme.recessed,
                        borderColor: theme.border,
                        color: theme.ink,
                      }}
                      className="w-full px-3 py-2 text-xs font-mono border rounded-xl"
                    />
                  </div>

                  <div className="flex justify-end gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => setAddBlockOpen(false)}
                      style={{ color: theme.inkMuted }}
                      className="px-4 py-2 rounded-xl text-xs font-semibold"
                    >
                      Hủy
                    </button>
                    <button
                      type="submit"
                      style={{ backgroundColor: theme.vermilion, color: '#FFFFFF' }}
                      className="px-4 py-2 rounded-xl text-xs font-semibold"
                    >
                      Xác Nhận Chặn
                    </button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {activeTab === 'settings' && (
        <div
          style={{ backgroundColor: theme.card, borderColor: theme.border }}
          className="rounded-2xl border p-6 max-w-3xl"
        >
          <div style={{ borderColor: theme.border }} className="pb-4 border-b">
            <h2 className="text-base font-bold" style={{ color: theme.ink }}>
              Cấu Hình Gateway & Backend Risk Engine
            </h2>
            <p className="text-xs font-mono mt-0.5" style={{ color: theme.inkMuted }}>
              Thay đổi sẽ áp dụng cho các yêu cầu tiếp theo.
            </p>
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-6 mt-5">
            <div>
              <label className="block text-xs font-bold mb-2" style={{ color: theme.ink }}>
                Chế độ thực thi (Enforcement Mode)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {[
                  {
                    id: 'blocking',
                    title: 'Blocking Mode (Khuyến nghị)',
                    desc: 'Chặn chủ động các request vượt ngưỡng rủi ro và trả về mã 403 / 429.',
                  },
                  {
                    id: 'detection_only',
                    title: 'Detection Only (Giám sát)',
                    desc: 'Chỉ ghi nhận sự kiện vào Admin Dashboard, không chặn truy cập người dùng.',
                  },
                ].map((m) => {
                  const active = settings.mode === m.id;
                  return (
                    <button
                      type="button"
                      key={m.id}
                      onClick={() => setSettings((prev) => ({ ...prev, mode: m.id }))}
                      style={{
                        backgroundColor: active ? theme.primarySoft : theme.recessed,
                        borderColor: active ? theme.primary : theme.border,
                      }}
                      className="p-4 rounded-xl border-2 text-left transition-all"
                    >
                      <p className="text-xs font-bold" style={{ color: theme.ink }}>
                        {m.title}
                      </p>
                      <p className="text-[11px] mt-1 leading-relaxed" style={{ color: theme.inkMuted }}>
                        {m.desc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between text-xs mb-1.5">
                <label className="font-bold" style={{ color: theme.ink }}>
                  Dynamic Backend Rate Limit per Minute
                </label>
                <span className="font-mono font-bold" style={{ color: theme.primary }}>
                  {settings.rate_limit_per_minute} req/phút
                </span>
              </div>
              <input
                type="range"
                min="10"
                max="120"
                step="5"
                value={settings.rate_limit_per_minute}
                onChange={(e) =>
                  setSettings((prev) => ({ ...prev, rate_limit_per_minute: Number(e.target.value) }))
                }
                style={{ accentColor: theme.primary }}
                className="w-full"
              />
              <p className="text-[11px] mt-1" style={{ color: theme.inkMuted }}>
                Nginx Gateway giữ ngưỡng bảo vệ DDoS tĩnh (120r/m + burst=45 nodelay); Backend thực thi ngay ngưỡng động này theo từng tài khoản/IP.
              </p>
            </div>

            <div style={{ borderColor: theme.border }} className="space-y-4 pt-4 border-t">
              <h3 className="text-xs font-bold" style={{ color: theme.ink }}>
                Ngưỡng Điểm Rủi Ro (Risk Score 0–100)
              </h3>

              <div className="h-3 w-full rounded-full overflow-hidden flex">
                <div style={{ width: `${settings.risk_threshold_delay}%`, backgroundColor: theme.forest }} />
                <div
                  style={{
                    width: `${Math.max(0, settings.risk_threshold_challenge - settings.risk_threshold_delay)}%`,
                    backgroundColor: theme.petrol,
                  }}
                />
                <div
                  style={{
                    width: `${Math.max(0, settings.risk_threshold_block - settings.risk_threshold_challenge)}%`,
                    backgroundColor: theme.ochre,
                  }}
                />
                <div
                  style={{
                    width: `${Math.max(0, 100 - settings.risk_threshold_block)}%`,
                    backgroundColor: theme.vermilion,
                  }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div style={{ backgroundColor: theme.recessed, borderColor: theme.border }} className="p-3.5 rounded-xl border">
                  <div className="flex justify-between text-xs font-semibold mb-1.5">
                    <span style={{ color: theme.petrol }}>Delay Threshold</span>
                    <span className="font-mono" style={{ color: theme.ink }}>
                      {settings.risk_threshold_delay}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="20"
                    max="65"
                    value={settings.risk_threshold_delay}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, risk_threshold_delay: Number(e.target.value) }))
                    }
                    style={{ accentColor: theme.petrol }}
                    className="w-full"
                  />
                </div>

                <div style={{ backgroundColor: theme.recessed, borderColor: theme.border }} className="p-3.5 rounded-xl border">
                  <div className="flex justify-between text-xs font-semibold mb-1.5">
                    <span style={{ color: theme.ochre }}>Challenge (CAPTCHA)</span>
                    <span className="font-mono" style={{ color: theme.ink }}>
                      {settings.risk_threshold_challenge}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="50"
                    max="85"
                    value={settings.risk_threshold_challenge}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, risk_threshold_challenge: Number(e.target.value) }))
                    }
                    style={{ accentColor: theme.ochre }}
                    className="w-full"
                  />
                </div>

                <div style={{ backgroundColor: theme.recessed, borderColor: theme.border }} className="p-3.5 rounded-xl border">
                  <div className="flex justify-between text-xs font-semibold mb-1.5">
                    <span style={{ color: theme.vermilion }}>Block Threshold</span>
                    <span className="font-mono" style={{ color: theme.ink }}>
                      {settings.risk_threshold_block}
                    </span>
                  </div>
                  <input
                    type="range"
                    min="70"
                    max="98"
                    value={settings.risk_threshold_block}
                    onChange={(e) =>
                      setSettings((prev) => ({ ...prev, risk_threshold_block: Number(e.target.value) }))
                    }
                    style={{ accentColor: theme.vermilion }}
                    className="w-full"
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                style={{ backgroundColor: theme.primary, color: theme.primaryText }}
                className="px-5 py-2.5 rounded-xl text-xs font-semibold hover:opacity-95 transition-opacity"
              >
                Lưu Cấu Hình Chính Sách
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
