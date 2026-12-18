import { useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  Cpu,
  Shield,
  ShieldAlert,
  Users,
  Zap,
} from 'lucide-react';

export default function LandingPage({
  theme, currentUser,
  onOpenLogin,
  apiOnline,
}) {
  const [selectedNode, setSelectedNode] = useState('gateway');
  const [pulseType, setPulseType] = useState('normal');
  const [pulseStep, setPulseStep] = useState(0);

  const runTrafficPulse = (type) => {
    setPulseType(type);
    setPulseStep(1);
    setTimeout(() => setPulseStep(2), 450);
    setTimeout(() => setPulseStep(3), 900);
    setTimeout(() => setPulseStep(4), 1350);
    setTimeout(() => setPulseStep(0), 2800);
  };

  const nodeDetails = {
    gateway: {
      service: 'gateway',
      owner: 'SV3 · Security Gateway & WAF',
      image: 'owasp/modsecurity-crs:4.31.0-nginx',
      latency: '1.8 ms',
      accent: theme.petrol,
      accentSoft: theme.petrolSoft,
      description:
        'Cửa ngõ duy nhất công khai ra host qua Gateway. Định tuyến "/" → frontend:80 và "/api/" → backend:8000, thực thi ModSecurity v3 (SQLi 942xxx, XSS 941xxx), Nginx limit_req (120r/m + burst=45) và WAF Log Adapter.',
      metrics: ['OWASP CRS v4.31.0', 'Nginx burst=45 nodelay', 'Log Adapter → /internal/events'],
    },
    frontend: {
      service: 'frontend:80',
      owner: 'SV1 · Cloud Infra, DevOps & Frontend',
      image: 'React 19 + Vite + Tailwind CSS',
      latency: '0.9 ms',
      accent: theme.primary,
      accentSoft: theme.primarySoft,
      description:
        'Giao diện Cổng đăng ký học phần, Student Security Center và SOC Admin Dashboard. Giao tiếp cùng origin qua tiền tố /api/ với xác thực JWT Bearer Token.',
      metrics: ['Same-Origin /api/ Routing', 'JWT RBAC (student / admin)', 'Forensic Event Inspector'],
    },
    backend: {
      service: 'backend:8000',
      owner: 'SV2 · Backend, API & Database Engineer',
      image: 'Python 3.12 + FastAPI',
      latency: '6.4 ms',
      accent: theme.ochre,
      accentSoft: theme.ochreSoft,
      description:
        'Xử lý nghiệp vụ đăng ký học phần, xác thực JWT kèm kiểm tra session revocation, phân tích hành vi Bot (0–100), lưu policy settings vào DB và tiếp nhận audit log qua X-Gateway-Key.',
      metrics: ['Bot Risk Engine (0–100)', 'Session Revocation Check', 'Isolated Internal Network'],
    },
    db: {
      service: 'db:5432',
      owner: 'SV2 · Isolated Relational Persistence',
      image: 'PostgreSQL 16',
      latency: '2.1 ms',
      accent: theme.forest,
      accentSoft: theme.forestSoft,
      description:
        'Lưu trữ người dùng, phiên đăng nhập, lịch sử đăng nhập, học phần, cảnh báo sinh viên, danh sách chặn, cấu hình ngưỡng động và nhật ký sự kiện bảo mật.',
      metrics: ['Strict Backend-Only Access', '9 Relational Tables', 'Zero Public Host Exposure'],
    },
  };

  return (
    <div className="campus">
      <section className="campus-intro">
        <div>
          <p className="eyebrow">WebShield · Hệ thống đào tạo</p>
          <h1>{['admin','mod'].includes(currentUser?.role)?'Quản trị hệ thống':'Cổng đăng ký học phần'}</h1>
          <p>{currentUser ? 'Xin chào, '+currentUser.full_name+'. Tiếp tục làm việc với tài khoản '+currentUser.username+'.' : 'Tra cứu lịch học, đăng ký lớp và theo dõi những thiết bị đang sử dụng tài khoản của bạn.'}</p>
          <button className="enter" onClick={onOpenLogin}>{currentUser ? (currentUser.role==='admin'?'Mở Admin SOC':'Mở Student Portal') : 'Đăng nhập vào cổng'} <ArrowRight size={18}/></button>
        </div>
        <svg viewBox="0 0 420 232" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7">
          <circle cx="313" cy="88" r="73" fill="#ddb466" opacity=".24" stroke="none"/>
          <path d="M8 210H412M32 202H390M52 197V109H368V197M43 109H378L368 100H52Z"/>
          <g fill="var(--paper)"><path d="M125 196V85H287V196ZM115 85L206 37L297 85ZM135 78L206 46L277 78Z"/>
          <path d="M112 196H300V202H112ZM106 202H306V210H106ZM206 37V9L239 14L206 22"/></g>
          {[139,177,215,253].map(x=><path key={x} transform={'translate('+x+' 92)'} d="M0 0H20V5H17V95H20V100H0V95H3V5H0ZM9 10V89"/>)}
          {[65,94,303,332].map(x=><path key={x} transform={'translate('+x+' 122)'} d="M0 0H19V25H0ZM9 0V25M0 37H19V62H0ZM9 37V62"/>)}
          {[27,392].map(x=><path key={x} transform={'translate('+x+' 125)'} d="M0 82V32M0 60Q-34 60 0 0Q34 60 0 60Z"/>)}
        </svg>
      </section>
      {currentUser && apiOnline && (<details className="technical">
        <summary>Sơ đồ hệ thống và mô phỏng xử lý yêu cầu</summary>
            <div id="pipeline" className="lg:col-span-6">
              <div
                style={{
                  backgroundColor: theme.card,
                  borderColor: theme.border,
                }}
                className="rounded-2xl border shadow-xs p-5 sm:p-6"
              >
                <div
                  style={{ borderColor: theme.border }}
                  className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span style={{ backgroundColor: theme.forest }} className="w-2 h-2 rounded-full" />
                      <h2 className="text-sm font-bold" style={{ color: theme.ink }}>
                        Interactive Live Traffic Pipeline
                      </h2>
                    </div>
                    <p className="text-xs mt-0.5" style={{ color: theme.inkMuted }}>
                      Nhấp vào từng node container hoặc mô phỏng gói tin đi qua hệ thống
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      onClick={() => runTrafficPulse('normal')}
                      style={{
                        backgroundColor: theme.forestSoft,
                        color: theme.forest,
                        borderColor: theme.forestBorder,
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border hover:opacity-85 transition-opacity"
                    >
                      Send Normal Request
                    </button>
                    <button
                      onClick={() => runTrafficPulse('sqli')}
                      style={{
                        backgroundColor: theme.vermilionSoft,
                        color: theme.vermilion,
                        borderColor: theme.vermilionBorder,
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border hover:opacity-85 transition-opacity"
                    >
                      Inject SQLi Payload
                    </button>
                    <button
                      onClick={() => runTrafficPulse('bot')}
                      style={{
                        backgroundColor: theme.ochreSoft,
                        color: theme.ochre,
                        borderColor: theme.ochreBorder,
                      }}
                      className="px-2.5 py-1 rounded-lg text-[11px] font-mono font-semibold border hover:opacity-85 transition-opacity"
                    >
                      Trigger Bot Burst
                    </button>
                  </div>
                </div>

                <div
                  style={{
                    backgroundColor: theme.recessed,
                    borderColor: theme.border,
                  }}
                  className="mt-3 mb-4 min-h-[38px] flex items-center justify-between px-3.5 py-2 rounded-xl border text-xs font-mono"
                >
                  {pulseStep === 0 && (
                    <span style={{ color: theme.inkMuted }}>
                      IDLE · Client Request → {window.location.origin}/api/...
                    </span>
                  )}
                  {pulseStep > 0 && pulseType === 'normal' && (
                    <span style={{ color: theme.forest }} className="font-semibold">
                      [200 OK] GET /api/courses → gateway → backend:8000 → db:5432
                    </span>
                  )}
                  {pulseStep > 0 && pulseType === 'sqli' && (
                    <span style={{ color: theme.vermilion }} className="font-semibold">
                      [403 BLOCKED] ModSecurity CRS 942100 chặn gói tin tại gateway!
                    </span>
                  )}
                  {pulseStep > 0 && pulseType === 'bot' && (
                    <span style={{ color: theme.ochre }} className="font-semibold">
                      [429 CHALLENGE] Gateway Burst Pass → FastAPI Risk Engine (Score ≥ 70)!
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <button
                    onClick={() => setSelectedNode('gateway')}
                    style={{
                      backgroundColor: selectedNode === 'gateway' ? theme.petrolSoft : theme.card,
                      borderColor:
                        pulseStep === 1
                          ? pulseType === 'sqli'
                            ? theme.vermilion
                            : theme.petrol
                          : selectedNode === 'gateway'
                          ? theme.petrol
                          : theme.border,
                    }}
                    className="p-3.5 rounded-xl border-2 text-left transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        style={{ backgroundColor: theme.petrol, color: '#FFFFFF' }}
                        className="text-[11px] font-mono font-bold px-2 py-0.5 rounded"
                      >
                        gateway
                      </span>
                      <span style={{ color: theme.forest }} className="text-[10px] font-mono font-bold">
                        PUBLIC HOST
                      </span>
                    </div>
                    <p className="text-sm font-bold mt-2" style={{ color: theme.ink }}>
                      Nginx + ModSecurity v3
                    </p>
                    <p className="text-xs mt-0.5" style={{ color: theme.inkMuted }}>
                      OWASP CRS 4.31.0 · Reverse Proxy
                    </p>
                  </button>

                  <button
                    onClick={() => setSelectedNode('frontend')}
                    style={{
                      backgroundColor: selectedNode === 'frontend' ? theme.primarySoft : theme.card,
                      borderColor:
                        pulseStep === 2 && pulseType === 'normal'
                          ? theme.forest
                          : selectedNode === 'frontend'
                          ? theme.primary
                          : theme.border,
                    }}
                    className="p-3.5 rounded-xl border-2 text-left transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        style={{ backgroundColor: theme.primary, color: theme.primaryText }}
                        className="text-[11px] font-mono font-bold px-2 py-0.5 rounded"
                      >
                        frontend:80
                      </span>
                      <span style={{ color: theme.inkSubtle }} className="text-[10px] font-mono font-bold">
                        INTERNAL
                      </span>
                    </div>
                    <p className="text-sm font-bold mt-2" style={{ color: theme.ink }}>
                      React + Vite SPA
                    </p>
                    <p className="text-xs mt-0.5" style={{ color: theme.inkMuted }}>
                      Student Portal & SOC Dashboard
                    </p>
                  </button>

                  <button
                    onClick={() => setSelectedNode('backend')}
                    style={{
                      backgroundColor: selectedNode === 'backend' ? theme.ochreSoft : theme.card,
                      borderColor:
                        pulseStep >= 2 && pulseType === 'bot'
                          ? theme.ochre
                          : pulseStep === 3 && pulseType === 'normal'
                          ? theme.forest
                          : selectedNode === 'backend'
                          ? theme.ochre
                          : theme.border,
                    }}
                    className="p-3.5 rounded-xl border-2 text-left transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        style={{ backgroundColor: theme.ochre, color: '#FFFFFF' }}
                        className="text-[11px] font-mono font-bold px-2 py-0.5 rounded"
                      >
                        backend:8000
                      </span>
                      <span style={{ color: theme.inkSubtle }} className="text-[10px] font-mono font-bold">
                        INTERNAL
                      </span>
                    </div>
                    <p className="text-sm font-bold mt-2" style={{ color: theme.ink }}>
                      FastAPI Risk Engine
                    </p>
                    <p className="text-xs mt-0.5" style={{ color: theme.inkMuted }}>
                      Bot Scoring · JWT · /api/docs
                    </p>
                  </button>

                  <button
                    onClick={() => setSelectedNode('db')}
                    style={{
                      backgroundColor: selectedNode === 'db' ? theme.forestSoft : theme.card,
                      borderColor:
                        pulseStep === 4 && pulseType === 'normal'
                          ? theme.forest
                          : selectedNode === 'db'
                          ? theme.forest
                          : theme.border,
                    }}
                    className="p-3.5 rounded-xl border-2 text-left transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <span
                        style={{ backgroundColor: theme.forest, color: '#FFFFFF' }}
                        className="text-[11px] font-mono font-bold px-2 py-0.5 rounded"
                      >
                        db:5432
                      </span>
                      <span style={{ color: theme.inkSubtle }} className="text-[10px] font-mono font-bold">
                        ISOLATED
                      </span>
                    </div>
                    <p className="text-sm font-bold mt-2" style={{ color: theme.ink }}>
                      PostgreSQL 16
                    </p>
                    <p className="text-xs mt-0.5" style={{ color: theme.inkMuted }}>
                      Events, Sessions & Registrations
                    </p>
                  </button>
                </div>

                <div
                  style={{
                    backgroundColor: theme.recessed,
                    borderColor: theme.border,
                  }}
                  className="mt-4 p-4 rounded-xl border"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span style={{ color: nodeDetails[selectedNode].accent }} className="text-xs font-mono font-bold">
                      {nodeDetails[selectedNode].service}
                    </span>
                    <span className="text-[11px] font-mono" style={{ color: theme.inkMuted }}>
                      Avg Latency: <strong style={{ color: theme.ink }}>{nodeDetails[selectedNode].latency}</strong>
                    </span>
                  </div>
                  <p className="text-xs font-semibold mt-1" style={{ color: theme.ink }}>
                    {nodeDetails[selectedNode].owner} ·{' '}
                    <span className="font-mono font-normal" style={{ color: theme.inkMuted }}>
                      {nodeDetails[selectedNode].image}
                    </span>
                  </p>
                  <p className="text-xs mt-1.5 leading-relaxed" style={{ color: theme.inkMuted }}>
                    {nodeDetails[selectedNode].description}
                  </p>
                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    {nodeDetails[selectedNode].metrics.map((m, idx) => (
                      <span
                        key={idx}
                        style={{
                          backgroundColor: theme.card,
                          borderColor: theme.border,
                          color: theme.ink,
                        }}
                        className="text-[11px] font-mono px-2 py-0.5 rounded border"
                      >
                        {m}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
      <section id="pillars" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-16">
        <div className="max-w-2xl">
          <p className="text-xs font-mono font-bold uppercase tracking-wider" style={{ color: theme.primary }}>
            Four-Pillar Security Architecture
          </p>
          <h2 className="text-2xl sm:text-3xl font-bold mt-1" style={{ color: theme.ink }}>
            Kiến Trúc Phòng Thủ Đa Tầng WebShield AI
          </h2>
          <p className="text-sm mt-2" style={{ color: theme.inkMuted }}>
            Phân tách trách nhiệm rõ ràng giữa Edge WAF (SV3), Backend Risk Engine (SV2) và Giao diện Cổng học phần / SOC (SV1).
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5 mt-8">
          {[
            {
              tag: 'SV3 · Edge WAF',
              title: 'Edge WAF & OWASP CRS',
              desc: 'Nginx Reverse Proxy tích hợp ModSecurity v3 và OWASP CRS 4.31.0 chặn đứng SQL Injection (942xxx) và XSS (941xxx) ngay tại biên mạng.',
              footerLeft: 'POST /internal/events',
              footerRight: 'CRS 4.31',
              icon: ShieldAlert,
              accent: theme.petrol,
              accentSoft: theme.petrolSoft,
            },
            {
              tag: 'SV2 · Risk Engine',
              title: 'Behavioral Bot Detection',
              desc: 'Chấm điểm rủi ro thời gian thực (0–100) tại /api/registrations, phát hiện bot giành chỗ và kích hoạt 429 CHALLENGE_REQUIRED.',
              footerLeft: 'FastAPI Scoring',
              footerRight: '0–100 PTS',
              icon: Cpu,
              accent: theme.ochre,
              accentSoft: theme.ochreSoft,
            },
            {
              tag: 'SV1 · Student UX',
              title: 'Student Security Center',
              desc: 'Cho phép sinh viên theo dõi lịch sử đăng nhập, nhận cảnh báo bất thường và thu hồi từ xa các phiên JWT trên thiết bị lạ.',
              footerLeft: '/api/me/*',
              footerRight: 'JWT RBAC',
              icon: Users,
              accent: theme.primary,
              accentSoft: theme.primarySoft,
            },
            {
              tag: 'SV1 + SV2 · SOC',
              title: 'Admin SOC Telemetry',
              desc: 'Giám sát lưu lượng thời gian thực, điều tra chi tiết điểm rủi ro từng sự kiện (Forensics), quản lý Blocklist và điều chỉnh ngưỡng chặn động.',
              footerLeft: '/api/admin/*',
              footerRight: 'SOC READY',
              icon: BarChart3,
              accent: theme.forest,
              accentSoft: theme.forestSoft,
            },
          ].map((pillar, i) => {
            const Icon = pillar.icon;
            return (
              <div
                key={i}
                style={{ backgroundColor: theme.card, borderColor: theme.border }}
                className="rounded-2xl border p-5 flex flex-col justify-between transition-all hover:shadow-md"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <div
                      style={{ backgroundColor: pillar.accentSoft, color: pillar.accent }}
                      className="w-10 h-10 rounded-xl flex items-center justify-center"
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <span
                      style={{ backgroundColor: theme.recessed, color: theme.inkMuted }}
                      className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded"
                    >
                      {pillar.tag}
                    </span>
                  </div>
                  <h3 className="text-base font-bold mt-4" style={{ color: theme.ink }}>
                    {pillar.title}
                  </h3>
                  <p className="text-xs mt-2 leading-relaxed" style={{ color: theme.inkMuted }}>
                    {pillar.desc}
                  </p>
                </div>

                <div
                  style={{ borderColor: theme.border }}
                  className="mt-5 pt-3 border-t flex items-center justify-between text-[11px] font-mono"
                >
                  <span style={{ color: theme.inkMuted }}>{pillar.footerLeft}</span>
                  <span style={{ color: pillar.accent }} className="font-bold">
                    {pillar.footerRight}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>
      </details>)}
    </div>
  );
}
