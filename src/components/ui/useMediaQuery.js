'use client';
import { useEffect, useState } from 'react';

/**
 * Theo dõi một media query. Dùng cho những chỗ cần biết bề rộng trong JS.
 *
 * Lưu ý: ưu tiên CSS thuần (`hidden md:block`) khi chỉ cần ẩn/hiện —
 * cách đó tránh cả lệch hydration lẫn nháy giao diện trên mobile.
 */
export default function useMediaQuery(query) {
  const [matches, setMatches] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return undefined;

    const mql = window.matchMedia(query);
    setMatches(mql.matches);

    function onChange(e) { setMatches(e.matches); }

    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    // Safari cũ
    mql.addListener(onChange);
    return () => mql.removeListener(onChange);
  }, [query]);

  return matches;
}
