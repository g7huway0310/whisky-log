'use client';

import { useEffect, useState } from 'react';

interface Props {
  files: File[];
  prompt: string;
  disabled?: boolean;
  title?: string;
  onParsed: (text: string) => void | Promise<void>;
}

export function parseGeminiJson(source: string): Record<string, unknown> {
  const cleaned = source.replace(/^\uFEFF/, '').replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  if (start < 0) throw new Error('找不到 JSON object，請貼上 Gemini 的完整 JSON 回覆。');
  let depth = 0;
  let inString = false;
  let escaped = false;
  let end = -1;
  for (let i = start; i < cleaned.length; i += 1) {
    const ch = cleaned[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
    else if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) { end = i + 1; break; }
    }
  }
  if (end < 0) throw new Error('JSON 不完整，找不到結尾的大括號。');
  const parsed: unknown = JSON.parse(cleaned.slice(start, end));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Gemini 回覆最外層必須是 JSON object。');
  return parsed as Record<string, unknown>;
}

export default function GeminiRescuePanel({ files, prompt, disabled = false, title = 'Gemini 外部救援（0 WhiskyLog API 額度）', onParsed }: Props) {
  const [sharing, setSharing] = useState(false);
  const [shareReady, setShareReady] = useState(false);
  const [hasCopiedPrompt, setHasCopiedPrompt] = useState(false);
  const [hasOpenedGemini, setHasOpenedGemini] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [text, setText] = useState('');
  const [parsing, setParsing] = useState(false);
  const [showTopHint, setShowTopHint] = useState(false);

  useEffect(() => {
    setShareReady(false);
    setHasCopiedPrompt(false);
    setHasOpenedGemini(false);
    setNotice('');
    setError('');
  }, [files, prompt]);

  const copyText = async () => {
    try {
      await navigator.clipboard.writeText(prompt);
      return true;
    } catch {
      const field = document.createElement('textarea');
      field.value = prompt;
      field.style.position = 'fixed';
      field.style.opacity = '0';
      document.body.appendChild(field);
      field.select();
      const ok = document.execCommand('copy');
      field.remove();
      return ok;
    }
  };

  const downloadFallback = async () => {
    const copied = await copyText();
    files.forEach((file, index) => {
      const url = URL.createObjectURL(file);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = file.name || `whiskylog-photo-${index + 1}.jpg`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 5000);
    });
    setShareReady(true);
    setHasCopiedPrompt(copied);
    setNotice(copied
      ? '已複製完整指令並下載照片。前往 Gemini 後貼上指令，再附加下載的照片。'
      : '已下載照片；請複製下方指令並連同照片貼到 Gemini。');
  };

  const sharePhotosAndPrompt = () => {
    setError('');
    setNotice('');
    setShareReady(false);
    if (!files.length) {
      setError('目前沒有可分享的照片。');
      return;
    }
    if (typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function' || !navigator.canShare({ files })) {
      void downloadFallback();
      return;
    }
    setSharing(true);
    setShowTopHint(true);
    // Keep the photo files and prompt in ONE native share payload. On iOS choose「拷貝」.
    const sharePromise = navigator.share({
      files,
      text: prompt,
      title: 'WhiskyLog · Gemini Rescue',
    });
    void sharePromise.then(() => {
      setShareReady(true);
      setHasCopiedPrompt(true);
      setNotice('分享選單已完成。若剛才選擇「拷貝」，現在前往 Gemini，在輸入框貼上照片與指令。');
    }).catch((reason: unknown) => {
      if (reason instanceof Error && reason.name === 'AbortError') {
        setNotice('分享已取消，尚未前往 Gemini；可以重新操作。');
      } else {
        setError('照片分享失敗，請重試或使用下載備援。');
      }
    }).finally(() => { setSharing(false); setShowTopHint(false); });
  };

  const openGemini = () => {
    if (!shareReady) return;
    setHasOpenedGemini(true);
    window.location.href = 'https://gemini.google.com/app';
  };

  const parse = async (value: string) => {
    if (!value.trim()) return;
    setParsing(true);
    setError('');
    try {
      await onParsed(value);
      setText('');
      setNotice('Gemini JSON 已解析並填入辨識結果，請確認後再儲存。');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'JSON 解析失敗，請確認 Gemini 回覆格式。');
    } finally {
      setParsing(false);
    }
  };

  const pasteClipboard = async () => {
    setError('');
    try {
      const value = await navigator.clipboard.readText();
      if (!value.trim()) throw new Error('剪貼簿沒有文字內容。');
      setText(value);
      await parse(value);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '無法讀取剪貼簿，請直接貼到下方欄位。');
    }
  };

  return (
    <>
      {showTopHint && <div role="status" className="fixed left-1/2 top-3 z-[120] w-[calc(100%-2rem)] max-w-lg -translate-x-1/2 rounded-xl bg-[#D94E2A] px-4 py-3 text-center text-xs font-bold text-white shadow-xl">👇 請在下方分享選單點擊「拷貝」，一次帶走 {files.length} 張照片＋指令。</div>}
    <section className="rounded-2xl border border-amberBrand/25 bg-amberBrand/5 p-3.5 space-y-3">
      <div>
        <h3 className="text-xs font-bold text-ink">{title}</h3>
        <p className="mt-1 text-[10px] leading-relaxed text-ash">不呼叫 WhiskyLog 後端 Gemini API，不扣除本站每日額度。iPhone 請在分享選單選「拷貝」，照片與指令會放在同一份分享內容。</p>
      </div>
      <button type="button" onClick={sharePhotosAndPrompt} disabled={disabled || sharing || files.length === 0} className={`w-full min-h-11 rounded-xl px-3 text-xs font-bold transition-colors disabled:opacity-40 ${hasCopiedPrompt ? 'border border-emerald-200 bg-emerald-50 text-emerald-800' : 'bg-caskDeep text-[#F8EFE4]'}`}>
        {sharing ? '正在開啟分享選單…' : hasCopiedPrompt ? '✓ ① 已完成｜重新拷貝照片＋指令' : `① 拷貝照片＋指令（選單點「拷貝」） · ${files.length} 張`}
      </button>
      {notice && <p role="status" className="text-[11px] leading-relaxed text-amberBrand">{notice}</p>}
      <button type="button" onClick={openGemini} disabled={!shareReady || disabled} className={`w-full min-h-10 rounded-xl px-3 text-xs font-bold transition-colors disabled:opacity-40 ${hasOpenedGemini ? 'border border-emerald-200 bg-emerald-50 text-emerald-800' : hasCopiedPrompt ? 'bg-caskDeep text-[#F8EFE4]' : 'border border-amberBrand/40 bg-white text-amberBrand'}`}>
        {hasOpenedGemini ? '✓ ② 已前往 Gemini｜再次開啟 ↗' : '② 前往 Gemini 貼上 ↗'}
      </button>
      <p className="text-[10px] text-ash">回到本站後，將 Gemini 的 JSON 貼回下方；辨識結果不會自動入庫，仍需人工確認。</p>
      <textarea value={text} onChange={(event) => setText(event.target.value)} rows={4} placeholder="貼上 Gemini 回傳的 JSON（可包含 Markdown 程式碼框）…" className="w-full rounded-xl border border-line bg-white p-3 text-xs font-mono text-ink" />
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => void pasteClipboard()} disabled={disabled || parsing} className={`min-h-10 rounded-xl border px-2 text-xs font-semibold transition-colors disabled:opacity-40 ${hasOpenedGemini && !text.trim() ? 'border-amberBrand bg-amberBrand/10 text-amberBrand ring-2 ring-amberBrand/15' : 'border-line bg-white text-ink'}`}>從剪貼簿貼上</button>
        <button type="button" onClick={() => void parse(text)} disabled={disabled || parsing || !text.trim()} className={`min-h-10 rounded-xl px-2 text-xs font-bold transition-colors disabled:opacity-40 ${text.trim() ? 'bg-caskDeep text-[#F8EFE4]' : 'bg-amberBrand/15 text-amberBrand'}`}>{parsing ? '解析中…' : '解析並填入'}</button>
      </div>
      {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
    </section>
    </>
  );
}
