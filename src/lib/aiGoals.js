/**
 * Mục đích bài đăng — hằng số duy nhất cho cả server và UI.
 *
 * Thêm mục đích mới = thêm một phần tử vào POST_GOALS.
 * Không cần sửa component, không cần đổi schema phản hồi.
 */

export const POST_GOALS = [
  {
    key: 'ban_hang',
    label: 'Bán hàng (chốt đơn)',
    hint: 'Kêu gọi mua, có ưu đãi rõ ràng',
    instruction:
      'Mục tiêu là CHỐT ĐƠN. Nêu lợi ích cụ thể của sản phẩm, nhắc ưu đãi nếu có, kết bằng lời kêu gọi đặt hàng rõ ràng (inbox hoặc bình luận "lấy 1"). Không lan man, không kể chuyện dài.',
  },
  {
    key: 'tuong_tac',
    label: 'Kéo tương tác',
    hint: 'Hỏi han, tạo bình luận',
    instruction:
      'Mục tiêu là TƯƠNG TÁC. Kết bài bằng một câu hỏi dễ trả lời để khách bình luận. Không bán gắt, không ép mua.',
  },
  {
    key: 'gioi_thieu',
    label: 'Giới thiệu sản phẩm mới',
    hint: 'Hàng mới về, giải thích công dụng',
    instruction:
      'Mục tiêu là GIỚI THIỆU. Tập trung vào sản phẩm phù hợp với ai và giải quyết vấn đề gì. Không cần giục mua.',
  },
  {
    key: 'nhac_khach_cu',
    label: 'Nhắc khách cũ quay lại',
    hint: 'Hàng sắp hết, ưu đãi cho khách quen',
    instruction:
      'Mục tiêu là NHẮC LẠI. Giọng thân mật như nói với khách quen, nhắc sản phẩm họ từng dùng. Không chào mời như với khách mới.',
  },
];

export const POST_GOAL_MAP = Object.fromEntries(POST_GOALS.map(g => [g.key, g]));

export const DEFAULT_GOAL = 'ban_hang';

export const CHANNELS = [
  { key: 'facebook', label: 'Facebook' },
  { key: 'zalo', label: 'Zalo' },
];

export const WORD_MIN = 120;
export const WORD_MAX = 180;

export function countWords(text) {
  return String(text || '')
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

export function getGoal(key) {
  return POST_GOAL_MAP[key] || POST_GOAL_MAP[DEFAULT_GOAL];
}
