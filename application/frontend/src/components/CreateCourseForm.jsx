import { useState } from 'react';
import { apiClient, normalizeApiError } from '../api/client';

const fields = [
  { name: 'code', label: 'Mã học phần', maxLength: 20 },
  { name: 'name', label: 'Tên học phần', maxLength: 150 },
  { name: 'credits', label: 'Số tín chỉ', type: 'number' },
  { name: 'capacity', label: 'Số chỗ', type: 'number' },
  { name: 'schedule', label: 'Lịch học', maxLength: 150 },
];

export default function CreateCourseForm({ theme, onAuthFailure, onCreated }) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [created, setCreated] = useState(null);

  async function submit(event) {
    event.preventDefault();
    if (saving) return;
    const form = event.currentTarget;
    const values = new FormData(form);
    const payload = {
      code: values.get('code').trim(),
      name: values.get('name').trim(),
      credits: Number(values.get('credits')),
      capacity: Number(values.get('capacity')),
      schedule: values.get('schedule').trim(),
    };
    setError('');
    setCreated(null);
    if (!payload.code || !payload.name || !payload.schedule) {
      setError('Nhập mã, tên học phần và lịch học.');
      return;
    }
    setSaving(true);
    try {
      const { data } = await apiClient.post('/admin/courses', payload);
      setCreated(data);
      onCreated();
      form.reset();
    } catch (err) {
      const failure = normalizeApiError(err);
      if (failure.status === 401) onAuthFailure(failure);
      else setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="max-w-2xl rounded-2xl border p-5 sm:p-6"
      style={{ borderColor: theme.border, backgroundColor: theme.card, color: theme.ink }}>
      <h2 className="mb-5 text-lg font-semibold">Tạo học phần</h2>
      <form onSubmit={submit}>
        <fieldset disabled={saving} className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map(({ name, label, maxLength, type = 'text' }) => (
              <label key={name} className={name === 'schedule' ? 'sm:col-span-2' : ''}>
                <span className="mb-1 block text-sm font-medium">{label}</span>
                <input
                  name={name}
                  type={type}
                  maxLength={maxLength}
                  {...(type === 'number' ? { min: 1, max: 2147483647, step: 1 } : {})}
                  required
                  className="w-full rounded-lg border bg-transparent px-3 py-2 text-sm"
                  style={{ borderColor: theme.border }}
                />
              </label>
            ))}
          </div>
          <button type="submit" className="rounded-lg border px-4 py-2 text-sm font-semibold disabled:opacity-60"
            style={{ backgroundColor: theme.forestSoft, borderColor: theme.border }}>
            {saving ? 'Đang tạo…' : 'Tạo học phần'}
          </button>
        </fieldset>
        {error && <p role="alert" className="mt-4 text-sm" style={{ color: theme.vermilion }}>{error}</p>}
        {created && (
          <p role="status" className="mt-4 text-sm">
            Đã tạo {created.code} · {created.name}.
          </p>
        )}
      </form>
    </section>
  );
}
