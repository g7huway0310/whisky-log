'use client';

import { useEffect, useState } from 'react';

type UsageData = {
  daily: { limit: number; used: number; remaining: number; resetAt: string };
  summary: { monthRequests: number; monthPromptTokens: number; monthOutputTokens: number; monthTotalTokens: number; last30DaysRequests: number };
  logs: Array<{ route: string; model: string; prompt_tokens: number; candidates_tokens: number; total_tokens: number; created_at: string }>;
  adminEmail: string;
};

const number = (value: number) => new Intl.NumberFormat('zh-TW').format(value || 0);

export default function AdminUsageDashboard() {
  const [data, setData] = useState<UsageData | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const refresh = async () => {
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/admin/usage', { cache: 'no-store', credentials: 'include' });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '無法讀取使用量。');
      setData(result as UsageData);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '讀取失敗。');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void refresh(); }, []);

  return (
    <main className="min-h-screen bg-canvas px-4 py-8 text-ink">
      <div className="mx-auto max-w-4xl space-y-6">
        <header className="flex items-center justify-between gap-3">
          <div><p className="text-[10px] uppercase tracking-[0.2em] text-amberBrand">WhiskyLog / Admin</p><h1 className="mt-1 font-serif text-2xl font-bold">AI 使用量管理</h1><p className="mt-1 text-xs text-ash">每日額度、Token 消耗與最近辨識紀錄</p></div>
          <button type="button" onClick={() => void refresh()} disabled={loading} className="rounded-xl border border-line bg-white px-3 py-2 text-xs font-semibold disabled:opacity-40">{loading ? '更新中…' : '重新整理'}</button>
        </header>
        {error && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">{error}</div>}
        {data && <>
          <p className="text-[11px] text-ash">管理員：{data.adminEmail}</p>
          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <article className="rounded-2xl border border-line bg-white p-4"><p className="text-[10px] text-ash">今日已使用</p><p className="mt-2 text-2xl font-bold tabular-nums">{number(data.daily.used)}<span className="text-sm text-ash"> / {number(data.daily.limit)}</span></p><p className="mt-1 text-[10px] text-ash">剩餘 {number(data.daily.remaining)} 次</p></article>
            <article className="rounded-2xl border border-line bg-white p-4"><p className="text-[10px] text-ash">本月請求</p><p className="mt-2 text-2xl font-bold tabular-nums">{number(data.summary.monthRequests)}</p></article>
            <article className="rounded-2xl border border-line bg-white p-4"><p className="text-[10px] text-ash">本月總 Token</p><p className="mt-2 text-2xl font-bold tabular-nums">{number(data.summary.monthTotalTokens)}</p></article>
            <article className="rounded-2xl border border-line bg-white p-4"><p className="text-[10px] text-ash">近 30 日請求</p><p className="mt-2 text-2xl font-bold tabular-nums">{number(data.summary.last30DaysRequests)}</p></article>
          </section>
          <section className="rounded-2xl border border-line bg-white p-4 space-y-3">
            <div className="flex items-center justify-between"><h2 className="text-sm font-bold">本月 Token 分布</h2><span className="text-[10px] text-ash">依 Gemini usageMetadata</span></div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-canvas p-3"><p className="text-[10px] text-ash">Prompt</p><p className="mt-1 text-sm font-bold tabular-nums">{number(data.summary.monthPromptTokens)}</p></div>
              <div className="rounded-xl bg-canvas p-3"><p className="text-[10px] text-ash">Output</p><p className="mt-1 text-sm font-bold tabular-nums">{number(data.summary.monthOutputTokens)}</p></div>
              <div className="rounded-xl bg-canvas p-3"><p className="text-[10px] text-ash">Total</p><p className="mt-1 text-sm font-bold tabular-nums">{number(data.summary.monthTotalTokens)}</p></div>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-amberBrand" style={{ width: `${Math.min(100, data.daily.used / Math.max(1, data.daily.limit) * 100)}%` }} /></div>
            <p className="text-[10px] text-ash">每日額度於 UTC 00:00 重置。外部 Gemini 救援不會記入此處，也不扣除本站額度。</p>
          </section>
          <section className="rounded-2xl border border-line bg-white p-4 space-y-3">
            <h2 className="text-sm font-bold">最近 30 日辨識紀錄</h2>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[620px] text-left text-[11px]">
                <thead><tr className="border-b border-line text-ash"><th className="py-2 pr-3">時間</th><th className="py-2 pr-3">路由</th><th className="py-2 pr-3">模型</th><th className="py-2 pr-3 text-right">Prompt</th><th className="py-2 pr-3 text-right">Output</th><th className="py-2 text-right">Total</th></tr></thead>
                <tbody>{data.logs.map((row, index) => <tr key={row.created_at + row.route + index} className="border-b border-line/70 last:border-0"><td className="py-2 pr-3 whitespace-nowrap">{new Date(row.created_at).toLocaleString('zh-TW')}</td><td className="py-2 pr-3">{row.route}</td><td className="py-2 pr-3">{row.model}</td><td className="py-2 pr-3 text-right tabular-nums">{number(row.prompt_tokens)}</td><td className="py-2 pr-3 text-right tabular-nums">{number(row.candidates_tokens)}</td><td className="py-2 text-right tabular-nums">{number(row.total_tokens)}</td></tr>)}</tbody>
              </table>
            </div>
            {!data.logs.length && <p className="text-xs text-ash">目前沒有 AI 使用紀錄。</p>}
          </section>
        </>}
        {loading && !data && <p className="text-xs text-ash">正在讀取 AI 使用量…</p>}
      </div>
    </main>
  );
}
