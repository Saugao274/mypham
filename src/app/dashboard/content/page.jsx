'use client';
import { useEffect, useMemo, useState } from 'react';
import { useCurrentMonth } from '@/lib/useCurrentMonth';
import { useToast } from '@/components/ui/ToastProvider';
import { POST_GOALS, DEFAULT_GOAL, CHANNELS, WORD_MAX, countWords } from '@/lib/aiGoals';

const TONE_SUGGESTIONS = ['Thân mật', 'Chuyên gia', 'Hài hước', 'Gấp gáp'];

const fmtCount = n => Number(n || 0).toLocaleString('vi-VN');

export default function ContentGeneratorPage() {
  const { monthId, reload } = useCurrentMonth();
  const toast = useToast();

  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState(() => new Set());

  const [goal, setGoal] = useState(DEFAULT_GOAL);
  const [audience, setAudience] = useState('');
  const [offer, setOffer] = useState('');
  const [tone, setTone] = useState('Thân mật');
  const [channel, setChannel] = useState('facebook');
  const [includePrice, setIncludePrice] = useState(false);
  const [referenceData, setReferenceData] = useState('');

  const [result, setResult] = useState(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [rewriteCount, setRewriteCount] = useState(0);

  const [strategy, setStrategy] = useState('');
  const [isStrategizing, setIsStrategizing] = useState(false);

  const [isSuggesting, setIsSuggesting] = useState(false);
  const [isLookingUp, setIsLookingUp] = useState(false);
  const [needKey, setNeedKey] = useState(false);

  useEffect(() => { reload(); }, []);

  useEffect(() => {
    if (!monthId) return;
    setLoading(true);
    fetch(`/api/products?monthId=${monthId}&t=${Date.now()}`)
      .then(r => r.json())
      .then(data => {
        const inStock = (Array.isArray(data) ? data : []).filter(p => (p.slCon || 0) > 0);
        setProducts(inStock);
      })
      .catch(() => toast.error('Không tải được danh sách sản phẩm.'))
      .finally(() => setLoading(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthId]);

  const selectedProducts = useMemo(
    () => products.filter(p => selectedIds.has(p._id)),
    [products, selectedIds]
  );

  function toggle(id) {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function handleApiFailure(data, res) {
    if (data?.error === 'NEED_API_KEY') {
      setNeedKey(true);
      toast.error(data.message || 'Chưa cấu hình GEMINI_API_KEY.');
      return true;
    }
    if (data?.error === 'INVALID_API_KEY') {
      setNeedKey(true);
      toast.error(data.message || 'GEMINI_API_KEY không hợp lệ.');
      return true;
    }
    if (!res.ok) {
      toast.error(data?.message || data?.error || 'Có lỗi xảy ra.');
      return true;
    }
    return false;
  }

  async function handleSuggest() {
    if (!products.length) return;
    setIsSuggesting(true);
    try {
      const res = await fetch('/api/ai/suggest-products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ products, theme: audience || '' }),
      });
      const data = await res.json();
      if (handleApiFailure(data, res)) return;
      if (Array.isArray(data.ids)) {
        setSelectedIds(new Set(data.ids));
        toast.success(`AI gợi ý ${data.ids.length} sản phẩm.`);
      }
    } catch {
      toast.error('Không kết nối được AI.');
    } finally {
      setIsSuggesting(false);
    }
  }

  async function handleLookupInfo() {
    if (selectedIds.size === 0) {
      toast.info('Chọn ít nhất 1 sản phẩm để tra cứu.');
      return;
    }
    setIsLookingUp(true);
    try {
      const names = selectedProducts.map(p => p.ten);
      const res = await fetch('/api/ai/product-info', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ productNames: names }),
      });
      const data = await res.json();
      if (handleApiFailure(data, res)) return;
      if (data.info) {
        setReferenceData(prev => (prev ? `${prev}\n\n${data.info}` : data.info));
        toast.success('Đã lấy công dụng sản phẩm.');
      }
    } catch {
      toast.error('Không tra cứu được thông tin.');
    } finally {
      setIsLookingUp(false);
    }
  }

  async function generate({ maxWords } = {}) {
    if (selectedIds.size === 0) {
      toast.info('Chọn ít nhất 1 sản phẩm để lên bài.');
      return;
    }
    setIsGenerating(true);
    setStrategy('');
    try {
      const res = await fetch('/api/ai/content', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          products: selectedProducts,
          goal,
          audience,
          offer,
          tone,
          channel,
          includePrice,
          maxWords,
          referenceData,
        }),
      });
      const data = await res.json();
      if (handleApiFailure(data, res)) return;

      setResult(data);
      setRewriteCount(c => (maxWords ? c + 1 : 0));
      setNeedKey(false);

      if (data.fallback) {
        toast.info('AI trả về không đúng định dạng — đây là bản nháp, bạn xem lại giúp.');
      } else if (data.overLimit) {
        toast.info(`Bài hơi dài (${data.wordCount} từ). Có thể bấm "Viết lại ngắn hơn".`);
      } else {
        toast.success(`Xong bài ${data.wordCount} từ.`);
      }
    } catch {
      toast.error('Không kết nối được AI.');
    } finally {
      setIsGenerating(false);
    }
  }

  function handleRewriteShorter() {
    if (rewriteCount >= 2) {
      toast.info('Đã thử rút gọn 2 lần. Bạn tự bỏ bớt 1-2 câu cuối sẽ nhanh hơn.');
      return;
    }
    generate({ maxWords: Math.max(100, Math.round(((result?.wordCount || WORD_MAX) - 30))) });
  }

  async function loadStrategy() {
    if (selectedIds.size === 0) {
      toast.info('Chọn ít nhất 1 sản phẩm để lập lộ trình.');
      return;
    }
    setIsStrategizing(true);
    try {
      const res = await fetch('/api/ai/strategy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          products: selectedProducts,
          theme: offer || audience || '',
          referenceData,
          goal,
        }),
      });
      const data = await res.json();
      if (handleApiFailure(data, res)) return;
      setStrategy(data.content || '');
    } catch {
      toast.error('Không lập được lộ trình.');
    } finally {
      setIsStrategizing(false);
    }
  }

  async function copyPost() {
    if (!result?.post) return;
    const payload = [result.post, result.hashtags?.join(' ')].filter(Boolean).join('\n\n');
    try {
      await navigator.clipboard.writeText(payload);
      toast.success('Đã copy bài viết (kèm hashtag).');
    } catch {
      toast.error('Trình duyệt không cho copy. Bạn bôi đen và copy tay nhé.');
    }
  }

  if (!monthId) {
    return <div className="p-8 text-center text-slate-600">Vui lòng chọn tháng hoạt động trước.</div>;
  }

  const wordCount = result ? (result.wordCount ?? countWords(result.post)) : 0;
  const overLimit = wordCount > WORD_MAX;
  const currentGoal = POST_GOALS.find(g => g.key === goal) || POST_GOALS[0];

  return (
    <div className="flex flex-col lg:flex-row gap-4 lg:gap-6">
      {/* CỘT TRÁI — 1. Sản phẩm */}
      <section className="w-full lg:w-1/3 bg-white border border-slate-200 rounded-xl p-4 flex flex-col lg:h-[80vh]">
        <h2 className="text-base font-bold text-slate-800">1. Chọn sản phẩm</h2>
        <p className="text-hint mt-0.5 mb-3">
          {selectedIds.size > 0 ? `Đã chọn ${selectedIds.size}` : 'Chưa chọn sản phẩm nào'}
          {products.length ? ` · ${products.length} SP còn hàng` : ''}
        </p>

        <div className="flex flex-wrap gap-2 mb-3">
          <button
            type="button"
            className="btn-ghost !py-1 !px-2 text-xs"
            onClick={() => setSelectedIds(new Set(products.map(p => p._id)))}
            disabled={!products.length}
          >
            Chọn tất cả
          </button>
          <button
            type="button"
            className="btn-ghost !py-1 !px-2 text-xs"
            onClick={() => setSelectedIds(new Set())}
            disabled={selectedIds.size === 0}
          >
            Bỏ chọn
          </button>
          <button
            type="button"
            className="btn-ghost !py-1 !px-2 text-xs !text-indigo-700 !border-indigo-200"
            onClick={handleSuggest}
            disabled={isSuggesting || !products.length}
          >
            {isSuggesting ? 'Đang nghĩ…' : '🤖 AI gợi ý'}
          </button>
        </div>

        <div className="flex-1 lg:overflow-y-auto border border-slate-100 rounded-lg p-2 space-y-2 max-h-[45vh] lg:max-h-none">
          {loading ? (
            <div className="text-sm text-center text-slate-500 py-4">Đang tải…</div>
          ) : products.length === 0 ? (
            <div className="text-sm text-center text-slate-500 py-4">Không có sản phẩm còn trong kho.</div>
          ) : (
            products.map(p => {
              const active = selectedIds.has(p._id);
              return (
                <button
                  key={p._id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => toggle(p._id)}
                  className={`w-full text-left p-2.5 rounded-md border text-sm cursor-pointer transition-colors flex justify-between items-center gap-2 ${
                    active
                      ? 'bg-brand-50 border-brand-500 text-brand-800 font-medium'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <span className="truncate">{p.ten}</span>
                  <span className="text-xs shrink-0 bg-white px-2 py-0.5 rounded-full border border-slate-200">
                    {active ? '✓ ' : ''}Còn {fmtCount(p.slCon)}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </section>

      {/* CỘT PHẢI — 2→5 */}
      <section className="w-full lg:w-2/3 space-y-4">
        {needKey && (
          <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl text-sm text-amber-900">
            <p className="font-semibold mb-1">Chưa có khoá Gemini trên server</p>
            <p>
              Thêm dòng <code className="bg-white px-1 rounded border border-amber-200">GEMINI_API_KEY=...</code>{' '}
              vào file <code className="bg-white px-1 rounded border border-amber-200">.env.local</code>, rồi khởi
              động lại server. Lấy khoá miễn phí tại{' '}
              <a
                href="https://aistudio.google.com/app/apikey"
                target="_blank"
                rel="noreferrer"
                className="underline font-semibold"
              >
                Google AI Studio
              </a>
              .
            </p>
            <button type="button" className="btn-ghost mt-3 !py-1 !px-2.5 text-xs" onClick={() => setNeedKey(false)}>
              Đã thêm, ẩn hướng dẫn
            </button>
          </div>
        )}

        {/* 2. Mục đích */}
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <h2 className="text-base font-bold text-slate-800">2. Mục đích bài viết</h2>
          <p className="text-hint mt-0.5 mb-3">AI viết theo mục đích bạn chọn — đây là thứ quyết định bài dài hay ngắn.</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {POST_GOALS.map(g => {
              const active = g.key === goal;
              return (
                <button
                  key={g.key}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setGoal(g.key)}
                  className={`text-left p-3 rounded-lg border transition-colors ${
                    active
                      ? 'bg-brand-50 border-brand-500'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className={`text-sm font-semibold ${active ? 'text-brand-800' : 'text-slate-800'}`}>
                    {g.label}
                  </div>
                  <div className="text-hint mt-0.5">{g.hint}</div>
                </button>
              );
            })}
          </div>
        </div>

        {/* 3. Ngữ cảnh */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
          <h2 className="text-base font-bold text-slate-800">3. Ngữ cảnh</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-sm font-medium text-slate-700 mb-1">Đối tượng</span>
              <input
                type="text"
                value={audience}
                onChange={e => setAudience(e.target.value)}
                placeholder="phụ nữ 25-40, da dầu mụn"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </label>
            <label className="block">
              <span className="block text-sm font-medium text-slate-700 mb-1">Ưu đãi</span>
              <input
                type="text"
                value={offer}
                onChange={e => setOffer(e.target.value)}
                placeholder="mua 2 tặng 1, freeship"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              />
            </label>
          </div>

          <div>
            <span className="block text-sm font-medium text-slate-700 mb-1">Kênh đăng</span>
            <div className="flex gap-2">
              {CHANNELS.map(c => (
                <button
                  key={c.key}
                  type="button"
                  aria-pressed={channel === c.key}
                  onClick={() => setChannel(c.key)}
                  className={`px-3 py-1.5 rounded-md text-sm font-medium border transition-colors ${
                    channel === c.key
                      ? 'bg-brand-600 text-white border-brand-600'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1" htmlFor="tone-input">
              Văn phong
            </label>
            <input
              id="tone-input"
              type="text"
              value={tone}
              onChange={e => setTone(e.target.value)}
              className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
              placeholder="Thân mật, chuyên gia, hài hước…"
            />
            <div className="flex flex-wrap gap-1.5 mt-2">
              {TONE_SUGGESTIONS.map(t => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTone(t)}
                  className={`px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                    tone === t
                      ? 'bg-brand-50 text-brand-800 border-brand-300'
                      : 'bg-white text-slate-600 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={includePrice}
              onChange={e => setIncludePrice(e.target.checked)}
              className="h-4 w-4"
            />
            Cho AI ghi giá bán vào bài
          </label>

          <details className="border border-slate-200 rounded-lg">
            <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-slate-700 select-none">
              Nội dung tham khảo (tùy chọn)
            </summary>
            <div className="px-3 pb-3">
              <div className="flex justify-end mb-1.5">
                <button
                  type="button"
                  onClick={handleLookupInfo}
                  disabled={isLookingUp || selectedIds.size === 0}
                  className="text-xs bg-emerald-50 text-emerald-800 font-semibold px-2 py-1 rounded border border-emerald-200 hover:bg-emerald-100 disabled:opacity-50"
                >
                  {isLookingUp ? 'Đang tra cứu…' : '🔍 AI tra cứu công dụng'}
                </button>
              </div>
              <textarea
                value={referenceData}
                onChange={e => setReferenceData(e.target.value)}
                rows={4}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm resize-y"
                placeholder="Dán thông tin từ hãng vào đây, hoặc bấm nút tra cứu phía trên…"
              />
            </div>
          </details>

          <button
            type="button"
            onClick={() => generate()}
            disabled={isGenerating || selectedIds.size === 0}
            className="w-full py-2.5 bg-gradient-to-r from-brand-600 to-indigo-600 text-white rounded-lg font-bold shadow-md hover:shadow-lg transition-all disabled:opacity-50"
          >
            {isGenerating ? 'Đang viết bài…' : `Tạo bài: ${currentGoal.label}`}
          </button>
        </div>

        {/* 4. Kết quả */}
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
            <h2 className="text-base font-bold text-slate-800">4. Bài viết</h2>
            {result && (
              <span
                className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${
                  overLimit
                    ? 'bg-amber-50 text-amber-800 border-amber-300'
                    : 'bg-emerald-50 text-emerald-800 border-emerald-300'
                }`}
              >
                {wordCount}/{WORD_MAX} từ
              </span>
            )}
          </div>

          {!result ? (
            <div className="rounded-lg border border-dashed border-slate-300 p-8 text-center text-slate-500 text-sm">
              Bài viết sẽ xuất hiện ở đây.
            </div>
          ) : (
            <>
              {overLimit && (
                <div className="mb-2 text-sm text-amber-900 bg-amber-50 border border-amber-300 rounded-md px-3 py-2">
                  Bài vượt {WORD_MAX} từ. Bấm “Viết lại ngắn hơn” để AI rút gọn.
                </div>
              )}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed whitespace-pre-wrap text-slate-800 min-h-[160px]">
                {result.post}
              </div>
              {result.hashtags?.length > 0 && (
                <div className="mt-2 text-sm text-brand-700 font-medium">{result.hashtags.join(' ')}</div>
              )}

              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={copyPost} className="btn">
                  📋 Copy bài viết
                </button>
                <button
                  type="button"
                  onClick={() => generate()}
                  disabled={isGenerating}
                  className="btn-ghost"
                >
                  ↻ Viết lại
                </button>
                <button
                  type="button"
                  onClick={handleRewriteShorter}
                  disabled={isGenerating}
                  className="btn-ghost"
                >
                  ✂️ Viết lại ngắn hơn
                </button>
              </div>

              {(result.imageIdea || result.bestTime || result.seedingTip) && (
                <details className="mt-3 border border-slate-200 rounded-lg">
                  <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-slate-700 select-none">
                    Gợi ý đăng bài (không nằm trong bài viết)
                  </summary>
                  <ul className="px-4 pb-3 pt-1 space-y-1.5 text-sm text-slate-600 list-disc list-inside">
                    {result.bestTime && <li><b>Giờ đăng:</b> {result.bestTime}</li>}
                    {result.imageIdea && <li><b>Ảnh:</b> {result.imageIdea}</li>}
                    {result.seedingTip && <li><b>Seeding:</b> {result.seedingTip}</li>}
                  </ul>
                </details>
              )}
            </>
          )}
        </div>

        {/* 5. Lộ trình */}
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-base font-bold text-slate-800">5. Lộ trình đăng bài</h2>
              <p className="text-hint mt-0.5">Chia 3 ngày: giờ đăng, bố cục ảnh, cách viết cho từng ngày.</p>
            </div>
            <button
              type="button"
              onClick={loadStrategy}
              disabled={isStrategizing || selectedIds.size === 0}
              className="btn-ghost"
            >
              {isStrategizing ? 'Đang lập…' : '📅 Lập lộ trình 3 ngày'}
            </button>
          </div>

          {strategy && (
            <div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm leading-relaxed whitespace-pre-wrap text-slate-800">
              {strategy}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
