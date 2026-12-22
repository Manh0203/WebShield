import { useEffect, useState } from 'react';
import { apiClient, normalizeApiError } from '../api/client';
import { formatTime } from '../utils/formatters';
import CreateCourseForm from './CreateCourseForm';

export default function CourseManagement({ theme, onAuthFailure }) {
  const [courseId, setCourseId] = useState(null);
  const [data, setData] = useState(null);
  const [version, setVersion] = useState(0);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [canceling, setCanceling] = useState(false);
  const refresh = () => setVersion(value => value + 1);

  useEffect(() => {
    const controller = new AbortController();
    const path = courseId === null ? '/admin/courses' : '/admin/courses/' + courseId;
    apiClient.get(path, { signal: controller.signal })
      .then(response => {
        if (!controller.signal.aborted) setData(response.data);
      })
      .catch(err => {
        if (controller.signal.aborted) return;
        const failure = normalizeApiError(err);
        if (failure.status === 401) onAuthFailure(failure);
        else setError(failure.message);
      });
    return () => controller.abort();
  }, [courseId, version, onAuthFailure]);

  function navigate(id) {
    setData(null);
    setError('');
    setNotice('');
    setCourseId(id);
  }

  async function cancelRegistration(registration) {
    const name = registration.full_name + ' (' + registration.username + ')';
    if (!window.confirm('Hủy đăng ký của ' + name + ' trong lớp ' + data.course.code + '?')) return;
    setCanceling(true);
    setError('');
    setNotice('');
    try {
      await apiClient.delete('/admin/courses/' + courseId + '/registrations/' + registration.id, {
        params: { student_id: registration.user_id },
      });
      setData(null);
      setNotice('Đã hủy đăng ký của ' + name + '.');
      refresh();
    } catch (err) {
      const failure = normalizeApiError(err);
      if (failure.status === 401) onAuthFailure(failure);
      else {
        setError(failure.message);
        if (failure.status === 404) refresh();
      }
    } finally {
      setCanceling(false);
    }
  }

  const course = data?.course;
  const button = 'rounded-lg border px-3 py-2 text-sm font-medium disabled:opacity-50';
  return (
    <div className="space-y-5">
      {courseId === null && (
        <CreateCourseForm theme={theme} onAuthFailure={onAuthFailure} onCreated={refresh} />
      )}
      <section className="rounded-2xl border p-5 sm:p-6"
        style={{ borderColor: theme.border, backgroundColor: theme.card, color: theme.ink }}>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">
            {course ? course.code + ' · ' + course.name : courseId === null ? 'Danh sách học phần' : 'Chi tiết học phần'}
          </h2>
          {courseId !== null && (
            <button type="button" className={button} disabled={canceling}
              style={{ borderColor: theme.border }} onClick={() => navigate(null)}>
              Về danh sách
            </button>
          )}
        </div>
        {notice && <p role="status" className="mb-4 text-sm" style={{ color: theme.forest }}>{notice}</p>}
        {error && <p role="alert" className="mb-4 text-sm" style={{ color: theme.vermilion }}>{error}</p>}
        {!data && !error && <p role="status">Đang tải…</p>}
        {courseId === null && data?.items.length === 0 && <p>Chưa có học phần.</p>}
        {courseId === null && data?.items.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr><th>Mã</th><th>Tên học phần</th><th>Đã đăng ký / Số chỗ</th><th><span className="sr-only">Chi tiết</span></th></tr></thead>
              <tbody>
                {data.items.map(item => (
                  <tr key={item.id} className="border-t" style={{ borderColor: theme.border }}>
                    <td className="py-3 pr-3 font-medium">{item.code}</td>
                    <td className="py-3 pr-3">{item.name}</td>
                    <td className="py-3 pr-3">{item.registered} / {item.capacity}</td>
                    <td className="py-3 text-right">
                      <button type="button" className={button} style={{ borderColor: theme.border }}
                        aria-label={'Chi tiết ' + item.code} onClick={() => navigate(item.id)}>Chi tiết</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {course && (
          <>
            <dl className="mb-6 flex flex-wrap gap-x-8 gap-y-3 text-sm">
              <div><dt className="font-semibold">Số tín chỉ</dt><dd>{course.credits}</dd></div>
              <div><dt className="font-semibold">Đã đăng ký / Số chỗ</dt><dd>{course.registered} / {course.capacity}</dd></div>
              <div><dt className="font-semibold">Lịch học</dt><dd>{course.schedule}</dd></div>
            </dl>
            <h3 className="mb-3 font-semibold">Sinh viên đã đăng ký</h3>
            {data.registrations.length === 0 ? <p>Lớp chưa có sinh viên đăng ký.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead><tr><th>Tài khoản</th><th>Họ và tên</th><th>Thời gian đăng ký</th><th><span className="sr-only">Thao tác</span></th></tr></thead>
                  <tbody>
                    {data.registrations.map(registration => (
                      <tr key={registration.id} className="border-t" style={{ borderColor: theme.border }}>
                        <td className="py-3 pr-3">{registration.username}</td>
                        <td className="py-3 pr-3">{registration.full_name}</td>
                        <td className="py-3 pr-3">{formatTime(registration.registered_at)}</td>
                        <td className="py-3 text-right">
                          <button type="button" className={button} disabled={canceling}
                            style={{ borderColor: theme.vermilionBorder, color: theme.vermilion }}
                            aria-label={'Hủy đăng ký của ' + registration.username}
                            onClick={() => cancelRegistration(registration)}>Hủy đăng ký</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}
