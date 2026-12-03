'use client';
import { useState, useRef, useEffect, useMemo, useCallback } from 'react';
import { computeProductTotals, applyProductEdit, deriveSlCon } from '@/lib/productMath';
import { useToast } from '@/components/ui/ToastProvider';
import ConfirmDialog from '@/components/ui/ConfirmDialog';
import EntryEditor from '@/components/EntryEditor';
import { entriesToDienGiai, dienGiaiToEntries, reconcile } from '@/lib/dienGiaiEntries';
import { stripLeadingZeros, isZeroNumberText } from '@/lib/numberInput';

/**
 * Nhãn cho nút mở bảng nhập khách trong ô Diễn giải.
 *
 * Cố tình tránh thuật ngữ kỹ thuật ("cấu trúc", "dòng ghi") — người dùng
 * đang bán hàng, không quan tâm mô hình dữ liệu. Ô trống thì mời thêm;
 * đã có nội dung thì mời sửa.
 */
function entryButtonLabel(dienGiai) {
  return String(dienGiai || '').trim() ? 'Sửa' : '＋ Thêm';
}

/** Cộng số lượng tặng từ entries — để cột "SL tặng" luôn khớp với popup. */
function giftQtyFromEntries(entries) {
  return (Array.isArray(entries) ? entries : []).reduce(
    (s, e) => (e && e.purpose === 'tang' ? s + (Number(e.qty) || 0) : s),
    0
  );
}

function suggestCategory(name, items) {
  if (!name || !items || !items.length) return "";
  const lowerName = name.toLowerCase().trim();
  const typedWords = lowerName.split(/\s+/);
  
  let bestMatch = null;
  let maxMatchedWords = 0;
  
  for (const item of items) {
    if (!item.ten || !item.loaiHang) continue;
    const itemWords = item.ten.toLowerCase().trim().split(/\s+/);
    let matchCount = 0;
    while (matchCount < typedWords.length && matchCount < itemWords.length && typedWords[matchCount] === itemWords[matchCount]) {
      matchCount++;
    }
    if (matchCount > maxMatchedWords) {
      maxMatchedWords = matchCount;
      bestMatch = item.loaiHang;
    }
  }

  const keywords = {
    "dầu gội": "Tóc", "dầu xả": "Tóc",
    "kem đr": "Kem đánh răng", "kđr": "Kem đánh răng", "kdr": "Kem đánh răng",
    "st": "Sữa tắm", "sữa tắm": "Sữa tắm",
    "ddvs": "Cơ thể", "cơ thể": "Cơ thể",
    "chăn lạnh": "Linh tinh", "gối": "Linh tinh", "kim vụn": "Thực phẩm", "ngũ cốc": "Thực phẩm", "kẹo": "Thực phẩm",
    "kem nền": "Makeup", "phấn": "Makeup", "makeup": "Makeup",
    "son": "Son", "kem": "Kem",
    "srm": "Sữa rửa mặt", "sữa rửa mặt": "Sữa rửa mặt",
    "tdc": "Tẩy da chết", "tẩy da chết": "Tẩy da chết",
    "tt": "Nước tẩy trang", "tẩy trang": "Nước tẩy trang",
    "nhh": "Nước hoa hồng", "nước hoa hồng": "Nước hoa hồng",
    "xk": "Xịt khoáng", "xịt khoáng": "Xịt khoáng"
  };

  let kwMatch = "";
  let matchedKw = "";
  for (const [kw, cat] of Object.entries(keywords)) {
    const regex = new RegExp(`(^|\\s)${kw}(\\s|$)`);
    if (regex.test(lowerName)) {
      kwMatch = cat;
      matchedKw = kw;
      break;
    }
  }

  if (kwMatch) {
    if (maxMatchedWords >= 2) return bestMatch;
    
    const exactExisting = items.find(item => item.loaiHang?.toLowerCase() === kwMatch.toLowerCase());
    const kwRegex = new RegExp(`(^|\\s)${matchedKw}(\\s|$)`);
    const existingWithKw = items.find(item => item.ten && kwRegex.test(item.ten.toLowerCase()));
    
    if (existingWithKw && existingWithKw.loaiHang) return existingWithKw.loaiHang;
    if (exactExisting) return exactExisting.loaiHang;
    return kwMatch;
  }

  if (maxMatchedWords >= 1) return bestMatch;

  return "";
}

const fmt = n => (n || n === 0) ? Number(n).toLocaleString('vi-VN') : '';

function getMonthsRemaining(dateStr) {
  if (!dateStr) return null;
  const str = String(dateStr).trim();
  let month, year;
  
  // 1. Try DD/MM/YYYY or DD/MM/YY
  let m = str.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})/);
  if (m) {
    month = parseInt(m[2], 10);
    year = parseInt(m[3], 10);
  } else {
    // 2. Try MM/YYYY or MM/YY
    m = str.match(/(\d{1,2})[\/\-](\d{2,4})/);
    if (m) {
      month = parseInt(m[1], 10);
      year = parseInt(m[2], 10);
      if (month > 12) return null; // Invalid month, probably Day/Month without Year
    } else {
      return null;
    }
  }

  if (year < 100) year += 2000;
  const now = new Date();
  const curMonth = now.getMonth() + 1;
  const curYear = now.getFullYear();
  return (year - curYear) * 12 + (month - curMonth);
}

export default function ProductTable({ monthId, category, items, loading, onChanged, onRowChange, initialSearch }) {
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [newRow, setNewRow] = useState(makeEmpty());
  const [pendingDelete, setPendingDelete] = useState(null);
  const [deleting, setDeleting] = useState(false);

  const [sortConfig, setSortConfig] = useState({ key: null, dir: 'asc' });
  const [filters, setFilters] = useState(initialSearch ? { ten: initialSearch } : {});
  const [showCalculated, setShowCalculated] = useState(false);
  const [hideExtra, setHideExtra] = useState(false);

  useEffect(() => {
    if (initialSearch) {
      setFilters(prev => ({ ...prev, ten: initialSearch }));
    }
  }, [initialSearch]);

  useEffect(() => {
    const saved = localStorage.getItem('MYPHAM_HIDE_EXTRA_COLS');
    if (saved !== null) {
      setHideExtra(saved === 'true');
    }
  }, []);

  const toggleHideExtra = () => {
    setHideExtra(prev => {
      const next = !prev;
      localStorage.setItem('MYPHAM_HIDE_EXTRA_COLS', String(next));
      return next;
    });
  };

  function makeEmpty() {
    return {
      ten: '', loaiHang: '', sl: 0, giaMua: 0, giaBan: 0, slCon: '',
      slBan: 0, slTang: 0, slChi: 0, date: '', baoDongMonths: 12, dienGiai: '', nhap: '',
      note: '', entries: [],
    };
  }

  const saveNew = useCallback(async (isAutoSave) => {
    if (!newRow.ten.trim()) {
      if (isAutoSave === true) {
        setAdding(false);
        setNewRow(makeEmpty());
      }
      return;
    }
    // Bỏ các key nội bộ của UI (_clampField, _clampReason...) trước khi gửi lên API.
    const body = { ...newRow, monthId, categoryKey: category?.key || 'tap_hoa' };
    for (const k of Object.keys(body)) {
      if (k.startsWith('_')) delete body[k];
    }
    if (body.slCon === '' || body.slCon === null || body.slCon === undefined) body.slCon = body.sl || 0;
    const res = await fetch('/api/products', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (res.ok) {
      setNewRow(makeEmpty());
      setAdding(false);
      onChanged();
    } else {
      toast.error('Không thêm được sản phẩm. Kiểm tra lại tên và danh mục.');
    }
  }, [newRow, monthId, category, onChanged, toast]);

  const processedItems = useMemo(() => {
    let arr = items.map((item, i) => ({ ...item, _originalIndex: i + 1 }));
    // filter
    for (const k in filters) {
      if (filters[k] !== '') {
        const query = String(filters[k]).toLowerCase();
        arr = arr.filter(p => {
          if (k === 'index') return String(p._originalIndex).includes(query);
          const val = String(p[k] || '').toLowerCase();
          return val.includes(query);
        });
      }
    }
    // sort
    if (sortConfig.key) {
      arr.sort((a, b) => {
        let va = sortConfig.key === 'index' ? a._originalIndex : a[sortConfig.key];
        let vb = sortConfig.key === 'index' ? b._originalIndex : b[sortConfig.key];
        if (typeof va === 'string') va = va.toLowerCase();
        if (typeof vb === 'string') vb = vb.toLowerCase();
        if (va < vb) return sortConfig.dir === 'asc' ? -1 : 1;
        if (va > vb) return sortConfig.dir === 'asc' ? 1 : -1;
        return 0;
      });
    }
    return arr;
  }, [items, filters, sortConfig]);

  const handleSort = (key) => {
    setSortConfig(prev => ({
      key,
      dir: prev.key === key && prev.dir === 'asc' ? 'desc' : 'asc'
    }));
  };

  const handleFilter = (key, val) => {
    setFilters(prev => ({ ...prev, [key]: val }));
  };

  const totals = processedItems.reduce((acc, p) => {
    const c = computeProductTotals(p);
    acc.tongVon += c.tongVon; acc.vonCon += c.vonCon;
    acc.tongBan += c.tongBan; acc.tongLai += c.tongLai; acc.tongChi += c.tongChi;
    acc.tongTang += c.tongTang;
    return acc;
  }, { tongVon: 0, vonCon: 0, tongBan: 0, tongLai: 0, tongChi: 0, tongTang: 0 });

  async function confirmDelete() {
    if (!pendingDelete) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/products/${pendingDelete._id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('delete failed');
      toast.success(`Đã xoá "${pendingDelete.ten}".`);
      onChanged();
    } catch {
      toast.error('Không xoá được sản phẩm.');
    } finally {
      setDeleting(false);
      setPendingDelete(null);
    }
  }

  const showLoai = category?.hasLoaiHang;
  // +11 = số cột cố định (TT, Tên, SL, Giá mua, SL còn, Giá bán, SL bán, SL tặng, SL chi, Date, nút xoá)
  // nhóm phụ (Báo động, Diễn giải, Ghi chú, Nhập) tách riêng để ẩn/hiện.
  const totalCols = (showLoai ? 1 : 0) + (showCalculated ? 6 : 0) + (hideExtra ? 0 : 4) + 11;

  function renderTh(k, label, className = '') {
    return (
      <th key={k} className={`cursor-pointer hover:bg-slate-100 select-none ${className}`} onClick={() => handleSort(k)}>
        <div className="flex items-center justify-between gap-1">
          <span>{label}</span>
          {sortConfig.key === k && (
            <span className="text-[10px] text-brand-600">{sortConfig.dir === 'asc' ? '▲' : '▼'}</span>
          )}
        </div>
      </th>
    );
  }

  function renderFilter(k, placeholder = 'Lọc...') {
    return (
      <input
        className="w-full text-xs border border-slate-300 rounded px-1 py-0.5 font-normal"
        placeholder={placeholder}
        value={filters[k] || ''}
        onChange={e => handleFilter(k, e.target.value)}
      />
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
      <div className="flex items-center justify-between p-3 border-b border-slate-100 flex-wrap gap-2">
        <div>
          <h2 className="text-lg font-semibold text-brand-700">{category?.name || 'Sản phẩm'}</h2>
          <p className="text-xs text-slate-500">{(items || []).length} sản phẩm · Bấm vào tiêu đề cột để sắp xếp</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <button
            className={`text-xs py-1 px-2.5 rounded-md border font-medium transition-all ${
              hideExtra
                ? 'bg-amber-500 text-white border-amber-600 shadow-sm hover:bg-amber-600'
                : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
            }`}
            onClick={toggleHideExtra}
            title="Ẩn/hiện các cột: Báo động, Diễn giải, Ghi chú, Nhập"
          >
            {hideExtra ? '👁️ Hiện lại cột phụ' : '🕶️ Ẩn cột phụ (Báo động, Diễn giải...)'}
          </button>
          <button className="btn-ghost text-xs py-1 px-2" onClick={() => setShowCalculated(v => !v)}>
            {showCalculated ? "Ẩn cột tính toán" : "Hiện cột tính toán"}
          </button>
          <button className="btn text-xs py-1 px-3" onClick={() => setAdding(v => !v)}>
            {adding ? 'Đóng' : '+ Thêm sản phẩm'}
          </button>
        </div>
      </div>

      {/* --table-offset: phần chrome phía trên bảng (thanh app + action bar +
          tab danh mục + tiêu đề card). Để bảng vừa đúng khung nhìn thì tiêu đề
          sticky mới bám đúng chỗ. Nếu giao diện phía trên đổi chiều cao, chỉnh số này. */}
      <div className="scroll-x" style={{ '--table-offset': '270px' }}>
        <table className="tbl text-sm">
          <thead>
            <tr>
              {renderTh('index', 'TT', 'w-12 text-center')}
              {renderTh('ten', 'Tên SP', 'min-w-[180px]')}
              {showLoai && renderTh('loaiHang', 'Loại hàng')}
              {renderTh('sl', 'SL', 'text-right min-w-[65px]')}
              {renderTh('giaMua', 'Giá mua', 'text-right min-w-[75px]')}
              {showCalculated && <th className="text-right bg-slate-50 min-w-[90px]">Tổng vốn</th>}
              {renderTh('slCon', 'SL còn', 'text-right min-w-[70px]')}
              {showCalculated && <th className="text-right bg-slate-50 min-w-[90px]">Vốn còn</th>}
              {renderTh('giaBan', 'Giá bán', 'text-right min-w-[75px]')}
              {renderTh('slBan', 'SL bán', 'text-right min-w-[70px]')}
              {showCalculated && <th className="text-right bg-slate-50 min-w-[90px]">Tổng bán</th>}
              {showCalculated && <th className="text-right bg-slate-50 min-w-[90px]">Tổng lãi</th>}
              {renderTh('slTang', 'SL tặng', 'text-right min-w-[70px]')}
              {showCalculated && <th className="text-right bg-slate-50 min-w-[90px]">Tổng tặng</th>}
              {renderTh('slChi', 'SL chi', 'text-right min-w-[70px]')}
              {showCalculated && <th className="text-right bg-slate-50 min-w-[90px]">Tổng chi</th>}
              {renderTh('date', 'Date', 'min-w-[80px]')}
              {!hideExtra && renderTh('baoDongMonths', 'Báo động', 'text-center min-w-[70px] text-xs leading-tight')}
              {!hideExtra && renderTh('dienGiai', 'Diễn giải', 'min-w-[160px]')}
              {!hideExtra && renderTh('note', 'Ghi chú', 'min-w-[140px]')}
              {!hideExtra && renderTh('nhap', 'Nhập', 'min-w-[100px]')}
              <th></th>
            </tr>
            <tr className="bg-slate-50/50">
              <td className="px-1 py-1">{renderFilter('index')}</td>
              <td className="px-1 py-1">{renderFilter('ten')}</td>
              {showLoai && <td className="px-1 py-1">{renderFilter('loaiHang')}</td>}
              <td className="px-1 py-1">{renderFilter('sl')}</td>
              <td className="px-1 py-1">{renderFilter('giaMua')}</td>
              {showCalculated && <td className="bg-slate-50"></td>}
              <td className="px-1 py-1">{renderFilter('slCon')}</td>
              {showCalculated && <td className="bg-slate-50"></td>}
              <td className="px-1 py-1">{renderFilter('giaBan')}</td>
              <td className="px-1 py-1">{renderFilter('slBan')}</td>
              {showCalculated && <td className="bg-slate-50"></td>}
              {showCalculated && <td className="bg-slate-50"></td>}
              <td className="px-1 py-1">{renderFilter('slTang')}</td>
              {showCalculated && <td className="bg-slate-50"></td>}
              <td className="px-1 py-1">{renderFilter('slChi')}</td>
              {showCalculated && <td className="bg-slate-50"></td>}
              <td className="px-1 py-1">{renderFilter('date')}</td>
              {!hideExtra && <td></td>}
              {!hideExtra && <td className="px-1 py-1">{renderFilter('dienGiai')}</td>}
              {!hideExtra && <td className="px-1 py-1">{renderFilter('note')}</td>}
              {!hideExtra && <td className="px-1 py-1">{renderFilter('nhap')}</td>}
              <td></td>
            </tr>
          </thead>
          <tbody>
            {adding && (
              <NewRow items={items} row={newRow} setRow={setNewRow} showLoai={showLoai} showCalculated={showCalculated} hideExtra={hideExtra} totalCols={totalCols} onSave={saveNew} onCancel={() => { setAdding(false); setNewRow(makeEmpty()); }} />
            )}
            {processedItems.map((p, idx) => (
              <EditableRow key={p._id || `prod-${idx}`} index={p._originalIndex} product={p} showLoai={showLoai} showCalculated={showCalculated} hideExtra={hideExtra} onChanged={onChanged} onRowChange={onRowChange} onRequestDelete={setPendingDelete} />
            ))}
            {!processedItems.length && !adding && (
              <tr><td colSpan={totalCols} className="text-center text-slate-500 py-6">
                {loading ? 'Đang tải…' : 'Không có dữ liệu'}
              </td></tr>
            )}
          </tbody>
          {processedItems.length > 0 && (
            <tfoot>
              <tr className="font-semibold bg-brand-50/50">
                <td colSpan={showLoai ? 5 : 4} className="text-right pr-2">Tổng:</td>
                {showCalculated && <td className="text-right">{fmt(totals.tongVon)}</td>}
                <td></td>
                {showCalculated && <td className="text-right">{fmt(totals.vonCon)}</td>}
                <td></td>
                <td></td>
                {showCalculated && <td className="text-right">{fmt(totals.tongBan)}</td>}
                {showCalculated && <td className="text-right text-green-700">{fmt(totals.tongLai)}</td>}
                <td></td>
                {showCalculated && <td className="text-right text-amber-700">{fmt(totals.tongTang)}</td>}
                <td></td>
                {showCalculated && <td className="text-right text-red-700">{fmt(totals.tongChi)}</td>}
                <td colSpan={hideExtra ? 2 : 6}></td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Xoá sản phẩm"
        message={pendingDelete ? `Xoá "${pendingDelete.ten}"? Thao tác này không hoàn tác được.` : ''}
        confirmLabel="Xoá"
        danger
        busy={deleting}
        onConfirm={confirmDelete}
        onCancel={() => { if (!deleting) setPendingDelete(null); }}
      />
    </div>
  );
}

function NewRow({ items, row, setRow, showLoai, showCalculated, hideExtra, totalCols, onSave, onCancel }) {
  const trRef = useRef(null);
  const rowRef = useRef(row);
  const slConTouchedRef = useRef(false);
  const onSaveRef = useRef(onSave);
  const [openEntries, setOpenEntries] = useState(false);
  useEffect(() => {
    onSaveRef.current = onSave;
  }, [onSave]);

  // Giữ bản mới nhất cho upd(); tránh đọc state cũ khi gõ nhanh nhiều ô.
  useEffect(() => { rowRef.current = row; }, [row]);

  useEffect(() => {
    function handleClickOutside(e) {
      if (trRef.current && !trRef.current.contains(e.target)) {
        if (onSaveRef.current) {
          onSaveRef.current(true);
        }
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const duplicateMatches = useMemo(() => {
    const t = (row.ten || '').trim().toLowerCase();
    if (!t || t.length < 2) return [];
    return (items || []).filter(p => (p.ten || '').trim().toLowerCase() === t);
  }, [row.ten, items]);

  const upd = (k, v) => {
    // applyProductEdit là hàm thuần; toàn bộ tính toán dồn về đó.
    let next = applyProductEdit(rowRef.current, k, v);
    if (k === 'entries') next = { ...next, dienGiai: entriesToDienGiai(v), slTang: giftQtyFromEntries(v) };
    if (k === 'ten' && v && !next.loaiHang) {
      const sug = suggestCategory(v, items);
      if (sug) next = { ...next, loaiHang: sug };
    }
    // Dòng MỚI: nếu người dùng chưa tự sửa "SL còn" thì luôn suy ra từ SL/SL bán/SL chi.
    // (Dòng đã lưu thì ngược lại — xem EditableRow: không được ghi đè tồn kho thật.)
    if ((k === 'sl' || k === 'slBan' || k === 'slChi') && !slConTouchedRef.current) {
      next = { ...next, slCon: deriveSlCon(next) };
    }
    if (k === 'slCon') slConTouchedRef.current = true;
    rowRef.current = next;
    setRow(next);
    return next[k];
  };

  const preview = computeProductTotals(row);
  const rowSuggestedSlCon = deriveSlCon(row);
  const slConHint =
    row.slCon !== '' && row.slCon !== null && row.slCon !== undefined &&
    Number(row.slCon) !== rowSuggestedSlCon ? (
      <div className="text-[13px] text-amber-800 bg-amber-50 px-1.5 py-0.5 mt-1 rounded whitespace-nowrap">
        theo công thức: {rowSuggestedSlCon}
      </div>
    ) : null;
  const clampHint = row._clampField ? (
    <div className="text-[13px] font-semibold text-red-700 bg-red-50 px-1.5 py-0.5 mt-1 rounded border border-red-200">
      ⚠️ {row._clampReason}
    </div>
  ) : null;

  return (
    <>
      <tr ref={trRef} className="bg-amber-50/40">
        <td className="text-center">➕</td>
        <td>
          <AutoTextArea autoFocus className="font-medium" value={row.ten} onChange={v => upd('ten', v)} placeholder="Tên sản phẩm" />
        </td>
        {showLoai && <td><AutoTextArea value={row.loaiHang} onChange={v => upd('loaiHang', v)} /></td>}
        <NumberCell value={row.sl} onChange={v => upd('sl', v)} hint={row._clampField === 'sl' ? clampHint : null} />
        <NumberCell value={row.giaMua} onChange={v => upd('giaMua', v)} />
        {showCalculated && <td className="text-right text-slate-400 bg-slate-50">{fmt(preview.tongVon)}</td>}
        <NumberCell value={row.slCon} onChange={v => upd('slCon', v)} placeholder={String(row.sl || 0)} hint={slConHint} />
        {showCalculated && <td className="text-right text-slate-400 bg-slate-50">{fmt(preview.vonCon)}</td>}
        <NumberCell value={row.giaBan} onChange={v => upd('giaBan', v)} />
        <NumberCell value={row.slBan} onChange={v => upd('slBan', v)} hint={row._clampField === 'slBan' ? clampHint : null} />
        {showCalculated && <td className="text-right text-slate-400 bg-slate-50">{fmt(preview.tongBan)}</td>}
        {showCalculated && <td className={`text-right bg-slate-50 font-medium ${preview.tongLai >= 0 ? 'text-green-700' : 'text-red-700'}`}>{fmt(preview.tongLai)}</td>}
        <NumberCell value={row.slTang} onChange={v => upd('slTang', v)} hint={row._clampField === 'slTang' ? clampHint : null} />
        {showCalculated && <td className="text-right bg-slate-50 text-amber-700">{fmt(preview.tongTang)}</td>}
        <NumberCell value={row.slChi} onChange={v => upd('slChi', v)} hint={row._clampField === 'slChi' ? clampHint : null} />
        {showCalculated && <td className="text-right text-slate-400 bg-slate-50">{fmt(preview.tongChi)}</td>}
        <td><input className="cell-input text-center" value={row.date} onChange={e => upd('date', e.target.value)} placeholder="mm/yy" /></td>
        {!hideExtra && <NumberCell value={row.baoDongMonths} onChange={v => upd('baoDongMonths', v)} />}
        {!hideExtra && (
          <td className="align-top">
            {Array.isArray(row.entries) && row.entries.length > 0 ? (
              <>
                <div className="text-sm text-slate-700 leading-snug whitespace-pre-wrap">
                  {entriesToDienGiai(row.entries)}
                </div>
                <button
                  type="button"
                  onClick={() => setOpenEntries(true)}
                  className="mt-1 text-xs font-semibold text-brand-700 underline"
                >
                  Sửa
                </button>
              </>
            ) : (
              <>
                <AutoTextArea
                  value={row.dienGiai}
                  onChange={v => upd('dienGiai', v)}
                  placeholder="Ai mua? gõ tên khách…"
                />
                <button
                  type="button"
                  onClick={() => setOpenEntries(true)}
                  className="mt-1 text-xs font-semibold text-brand-700 underline"
                >
                  {entryButtonLabel(row.dienGiai)}
                </button>
              </>
            )}
          </td>
        )}
        {!hideExtra && <td><AutoTextArea value={row.note} onChange={v => upd('note', v)} placeholder="Ghi chú…" /></td>}
        {!hideExtra && <td><AutoTextArea value={row.nhap} onChange={v => upd('nhap', v)} /></td>}
        <td>
          <div className="flex gap-1 justify-center">
            <button className="text-green-600 hover:text-green-800 font-bold px-1" onClick={onSave} title="Lưu">✓</button>
            <button className="text-slate-500 hover:text-red-600 px-1" onClick={onCancel} title="Huỷ">✕</button>
          </div>
        </td>
      </tr>
      {openEntries && (
        <EntryEditor
          entries={Array.isArray(row.entries) && row.entries.length > 0 ? row.entries : dienGiaiToEntries(row.dienGiai)}
          slBan={Number(row.slBan) || 0}
          slTang={Number(row.slTang) || 0}
          slChi={Number(row.slChi) || 0}
          onClose={() => setOpenEntries(false)}
          onSave={(next) => {
            upd('entries', next);
            setOpenEntries(false);
          }}
        />
      )}
      {duplicateMatches.length > 0 && (
        <tr className="bg-amber-100/90 border-b border-amber-300 text-amber-900 text-xs">
          <td colSpan={totalCols} className="py-2 px-3">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-base">⚠️</span>
              <span className="font-semibold">Đã có sản phẩm này trong danh sách:</span>
              {duplicateMatches.map((m, idx) => (
                <span key={m._id || idx} className="bg-white/90 border border-amber-300 rounded px-2 py-0.5 font-medium shadow-sm">
                  &ldquo;{m.ten}&rdquo; (Giá mua: {fmt(m.giaMua)} · Nơi nhập: {m.nhap || 'Trống'} · SL còn: {m.slCon || 0})
                </span>
              ))}
              <span className="text-amber-800 italic ml-1">(Bạn vẫn có thể tiếp tục nhập nếu khác giá hoặc nơi nhập)</span>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

function EditableRow({ index, product, showLoai, showCalculated, hideExtra, onChanged, onRowChange, onRequestDelete }) {
  const [local, setLocal] = useState(product);
  const localRef = useRef(product);
  const savingRef = useRef(null);
  const inFlightRef = useRef(false);
  const pendingRef = useRef(null);
  const [openEntries, setOpenEntries] = useState(false);
  // Chỉ gợi ý "SL còn" khi chính người dùng vừa sửa SL/SL bán/SL chi trong phiên này,
  // để không làm phiền những dòng cũ vốn đã lệch công thức có lý do.
  const qtyEditedRef = useRef(false);
  useEffect(() => {
    setLocal(product);
    localRef.current = product;
  }, [product._id, product.updatedAt]);

  const derived = computeProductTotals(local);

  // Một nhịp nhập: tính bằng hàm thuần -> cập nhật dòng -> báo cha -> hẹn lưu.
  // KHÔNG đặt side-effect nào bên trong updater của setState (đó là bug cũ:
  // onRowChange/setTimeout chạy trong lúc render nên update của cha bị rơi).
  function upd(k, v) {
    let next = applyProductEdit(localRef.current, k, v);
    if (k === 'entries') next = { ...next, dienGiai: entriesToDienGiai(v), slTang: giftQtyFromEntries(v) };
    localRef.current = next;
    if (k === 'sl' || k === 'slBan' || k === 'slTang' || k === 'slChi') qtyEditedRef.current = true;
    if (k === 'slCon') qtyEditedRef.current = false;
    setLocal(next);
    if (onRowChange) onRowChange(product._id, next);
    if (savingRef.current) clearTimeout(savingRef.current);
    savingRef.current = setTimeout(() => save(next), 500);
    return next[k];
  }

  async function patchProduct(next) {
    const fields = ['ten','loaiHang','sl','giaMua','giaBan','slCon','slBan','slTang','slChi','date','baoDongMonths','dienGiai','nhap','entries','note'];
    const payload = {};
    for (const f of fields) payload[f] = next[f];
    await fetch(`/api/products/${product._id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
  }

  // Tuần tự hoá PATCH: request cũ không được về sau rồi ghi đè số mới.
  async function save(next) {
    if (inFlightRef.current) {
      pendingRef.current = next;
      return;
    }
    inFlightRef.current = true;
    try {
      await patchProduct(next);
    } catch (err) {
      console.error('Lưu sản phẩm thất bại', err);
    } finally {
      inFlightRef.current = false;
      const queued = pendingRef.current;
      if (queued) {
        pendingRef.current = null;
        save(queued);
      }
    }
  }

  function del() {
    if (onRequestDelete) onRequestDelete(product);
  }

  const remain = getMonthsRemaining(local.date);
  const threshold = local.baoDongMonths ?? 12;
  let dateClass = "cell-input text-center font-medium";
  if (remain !== null) {
    if (remain <= 6) dateClass += " !bg-red-500 !text-white !border-red-600";
    else if (remain <= threshold) dateClass += " !bg-orange-400 !text-white !border-orange-500";
  }

  // SL còn KHÔNG tự ghi đè (giữ tồn kho thật của tháng carry-over / dòng import).
  // Chỉ gợi ý, người dùng bấm mới đổi.
  const suggestedSlCon = deriveSlCon(local);
  const slConDiffers =
    qtyEditedRef.current &&
    local.slCon !== '' && local.slCon !== null && local.slCon !== undefined &&
    Number(local.slCon) !== suggestedSlCon;
  const slConHint = slConDiffers ? (
    <div className="text-[13px] text-amber-800 bg-amber-50 px-1.5 py-0.5 mt-1 rounded whitespace-nowrap">
      theo công thức: {suggestedSlCon}{' '}
      <button
        type="button"
        className="font-bold underline hover:text-amber-900"
        onClick={() => upd('slCon', suggestedSlCon)}
      >
        dùng
      </button>
    </div>
  ) : null;

  // Kẹp SL không được âm thầm nuốt số đã gõ.
  const clampHint = local._clampField ? (
    <div className="text-[13px] font-semibold text-red-700 bg-red-50 px-1.5 py-0.5 mt-1 rounded border border-red-200">
      ⚠️ {local._clampReason}
    </div>
  ) : null;

  const hasEntries = Array.isArray(local.entries) && local.entries.length > 0;
  const rec = hasEntries ? reconcile(local.entries, { slBan: local.slBan, slTang: local.slTang, slChi: local.slChi }) : null;

  return (
    <>
    <tr className="hover:bg-slate-50/50 transition-colors">
      <td className="text-slate-500 text-center font-medium">{index}</td>
      <td><AutoTextArea className="font-medium" value={local.ten} onChange={v => upd('ten', v)} /></td>
      {showLoai && <td><AutoTextArea value={local.loaiHang || ''} onChange={v => upd('loaiHang', v)} /></td>}
      <NumberCell value={local.sl} onChange={v => upd('sl', v)} hint={local._clampField === 'sl' ? clampHint : null} />
      <NumberCell value={local.giaMua} onChange={v => upd('giaMua', v)} />
      {showCalculated && <td className="text-right bg-slate-50 text-slate-600">{fmt(derived.tongVon)}</td>}
      <NumberCell value={local.slCon} onChange={v => upd('slCon', v)} hint={slConHint} />
      {showCalculated && <td className="text-right bg-slate-50 text-slate-600">{fmt(derived.vonCon)}</td>}
      <NumberCell value={local.giaBan} onChange={v => upd('giaBan', v)} />
      <NumberCell value={local.slBan} onChange={v => upd('slBan', v)} hint={local._clampField === 'slBan' ? clampHint : null} />
      {showCalculated && <td className="text-right bg-slate-50 text-slate-600">{fmt(derived.tongBan)}</td>}
      {showCalculated && <td className={`text-right bg-slate-50 font-medium ${derived.tongLai >= 0 ? 'text-green-700' : 'text-red-700'}`}>{fmt(derived.tongLai)}</td>}
      <NumberCell value={local.slTang} onChange={v => upd('slTang', v)} hint={local._clampField === 'slTang' ? clampHint : null} />
      {showCalculated && <td className="text-right bg-slate-50 text-amber-700">{fmt(derived.tongTang)}</td>}
      <NumberCell value={local.slChi} onChange={v => upd('slChi', v)} hint={local._clampField === 'slChi' ? clampHint : null} />
      {showCalculated && <td className="text-right bg-slate-50 text-red-600">{fmt(derived.tongChi)}</td>}
      <td className="p-1"><input className={dateClass} value={local.date || ''} onChange={e => upd('date', e.target.value)} title={remain !== null ? `Còn ${remain} tháng` : ''} /></td>
      {!hideExtra && <NumberCell value={local.baoDongMonths ?? 12} onChange={v => upd('baoDongMonths', v)} />}
      {!hideExtra && (
        <td className="align-top">
          {hasEntries ? (
            <>
              <div className="text-sm text-slate-700 leading-snug whitespace-pre-wrap">
                {entriesToDienGiai(local.entries)}
              </div>
              <div className="mt-1 flex items-center gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setOpenEntries(true)}
                  className="text-xs font-semibold text-brand-700 underline"
                >
                  Sửa
                </button>
                {rec && (
                  <span
                    className={`text-xs px-1.5 py-0.5 rounded-full border ${
                      rec.ok
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
                        : 'bg-red-50 text-red-800 border-red-300'
                    }`}
                    title={rec.ok ? 'Khớp SL bán / SL tặng / SL chi' : rec.gaps.map(g => `${g.group}: ${g.actual}/${g.expected}`).join(' · ')}
                  >
                    {rec.ok ? '✓ cân' : `⚠️ lệch ${rec.gaps.map(g => `${g.group === 'ban' ? 'bán' : g.group === 'tang' ? 'tặng' : 'chi'} ${g.actual}/` + g.expected).join(' · ')}`}
                  </span>
                )}
              </div>
            </>
          ) : (
            <>
              <AutoTextArea
                value={local.dienGiai || ''}
                onChange={v => upd('dienGiai', v)}
                placeholder="Ai mua? gõ tên khách…"
              />
              <button
                type="button"
                onClick={() => setOpenEntries(true)}
                className="mt-1 text-xs font-semibold text-brand-700 underline"
              >
                {entryButtonLabel(local.dienGiai)}
              </button>
            </>
          )}
        </td>
      )}
      {!hideExtra && <td><AutoTextArea value={local.note || ''} onChange={v => upd('note', v)} placeholder="Ghi chú…" /></td>}
      {!hideExtra && <td><AutoTextArea value={local.nhap || ''} onChange={v => upd('nhap', v)} /></td>}
      <td className="text-center">
        <button
          type="button"
          onClick={del}
          className="icon-btn-danger"
          aria-label={`Xoá sản phẩm ${local.ten}`}
          title="Xoá sản phẩm"
        >
          ✕
        </button>
      </td>
    </tr>
    {openEntries && (
      <EntryEditor
        entries={hasEntries ? local.entries : dienGiaiToEntries(local.dienGiai)}
        slBan={Number(local.slBan) || 0}
        slChi={Number(local.slChi) || 0}
        onClose={() => setOpenEntries(false)}
        onSave={(next) => {
          upd('entries', next);
          setOpenEntries(false);
        }}
      />
    )}
    </>
  );
}

function AutoTextArea({ value, onChange, placeholder, className = "", autoFocus }) {
  const ref = useRef(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.style.height = 'auto';
      ref.current.style.height = ref.current.scrollHeight + 'px';
    }
  }, [value]);

  return (
    <textarea
      ref={ref}
      value={value || ''}
      onChange={e => onChange(e.target.value)}
      onFocus={e => e.target.select()}
      placeholder={placeholder}
      className={`cell-input resize-none overflow-hidden min-h-[32px] leading-[1.3] ${className}`}
      rows={1}
      autoFocus={autoFocus}
    />
  );
}

/**
 * Ô nhập số dùng chung cho cả dòng mới và dòng đã lưu.
 *
 * Khác bản cũ (NumCell/NumInput trùng nhau): khi model kẹp hoặc chuẩn hoá giá trị
 * thì ô lập tức hiển thị đúng số model đang giữ, kèm `hint` giải thích lý do.
 */
function NumberCell({ value, onChange, placeholder, hint = null }) {
  const [text, setText] = useState(value === null || value === undefined ? '' : String(value));
  const focusedRef = useRef(false);

  useEffect(() => {
    if (!focusedRef.current) {
      setText(value === null || value === undefined ? '' : String(value));
    }
  }, [value]);

  return (
    <td className="text-right align-top">
      <input
        type="number"
        step="any"
        value={text}
        onFocus={e => {
          focusedRef.current = true;
          // Safari/iOS không bôi đen input[type=number] → gõ thêm sẽ thành "020".
          // Ô chỉ có 0 thì xoá trắng để số mới thay thế, không nối vào số 0 cũ.
          if (isZeroNumberText(text)) {
            setText('');
            return;
          }
          e.target.select();
        }}
        onChange={e => {
          const raw = stripLeadingZeros(e.target.value);
          if (raw === '') {
            setText('');
            onChange(0);
            return;
          }
          setText(raw);
          const parsed = Number(raw);
          const accepted = onChange(Number.isFinite(parsed) ? parsed : 0);
          if (accepted !== undefined && accepted !== null && Number(raw) !== Number(accepted)) {
            setText(String(accepted));
          }
        }}
        onBlur={() => {
          focusedRef.current = false;
          setText(value === null || value === undefined ? '' : String(value));
        }}
        placeholder={placeholder}
        className="cell-input cell-input-num"
      />
      {hint}
    </td>
  );
}
