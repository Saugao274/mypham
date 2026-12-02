import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { getGoal } from '@/lib/aiGoals';

const CANDIDATE_MODELS = [
  'gemini-flash-latest',
  'gemini-3.5-flash',
  'gemini-3.6-flash',
  'gemini-flash-lite-latest',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
];

export async function POST(req) {
  try {
    const { products, theme, referenceData, goal, days } = await req.json();
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();

    if (!products || !products.length) {
      return NextResponse.json({ error: 'Vui lòng chọn ít nhất 1 sản phẩm.' }, { status: 400 });
    }
    if (!apiKey) {
      return NextResponse.json({
        error: 'NEED_API_KEY',
        message: 'Chưa có GEMINI_API_KEY. Thêm biến này vào .env.local rồi khởi động lại server.',
      }, { status: 400 });
    }

    const soNgay = Number(days) > 0 && Number(days) <= 7 ? Number(days) : 3;
    const g = getGoal(goal);

    const genAI = new GoogleGenerativeAI(apiKey);

    let prompt = `Bạn là một chuyên gia thực chiến Marketing Facebook mảng mỹ phẩm tại Việt Nam. Trả lời với giọng văn mộc mạc, thực tế, như đang "truyền nghề" cho một người bán hàng. Không dùng văn phong "AI", không chào hỏi rườm rà.
Khách hàng đang muốn bán các sản phẩm sau:
`;
    products.forEach(p => { prompt += `- ${p.ten}\n`; });

    if (theme) prompt += `Chủ đề ưu tiên: ${theme}\n`;
    if (referenceData) prompt += `\nTư liệu tham khảo:\n"${referenceData}"\n`;

    prompt += `
MỤC ĐÍCH CHUNG CỦA ĐỢT ĐĂNG: ${g.instruction}
`;

    prompt += `
Vấn đề của khách là: bài đăng bị trôi, ít tương tác. Khách muốn một LỘ TRÌNH ĐĂNG BÀI cụ thể trong ${soNgay} ngày tới để bán được hàng trong kho.

NHIỆM VỤ CỦA BẠN: Viết lộ trình ${soNgay} ngày, đi thẳng vào vấn đề. Mỗi ngày phải có đúng 3 mục:
1. KHUNG GIỜ VÀNG ĐĂNG BÀI: giờ cụ thể (VD: trưa 11h30-13h, hoặc tối 20h-21h) và lý do ngắn.
2. BỐ CỤC HÌNH ẢNH: dùng mấy ảnh, tỷ lệ thế nào để Facebook hiển thị đẹp (VD: 1 ảnh vuông + 3 ảnh ngang). Khuyên cụ thể ảnh thật, chụp tay hay ảnh từ hãng.
3. CÁCH VIẾT VÀ TƯƠNG TÁC: hôm đó viết dài hay ngắn, mở bằng câu hỏi gì, để công dụng ở đâu, mẹo tự thả seeding.

YÊU CẦU FORMAT:
- Mỗi ngày viết gọn trong 4-6 dòng. Tổng cả lộ trình không quá 350 từ.
- Bắt đầu mỗi ngày bằng đúng dòng "NGÀY 1:", "NGÀY 2:"...
- TUYỆT ĐỐI KHÔNG dùng ký hiệu in đậm ** của markdown. Dùng chữ HOA hoặc [ ] để nhấn mạnh.
- Bỏ các câu sáo rỗng như "Đây là chiến lược của bạn". Vào thẳng "NGÀY 1: ...".`;

    let result = null;
    let lastError = null;

    for (const modelName of CANDIDATE_MODELS) {
      try {
        const model = genAI.getGenerativeModel({ model: modelName });
        result = await model.generateContent(prompt);
        if (result) break;
      } catch (e) {
        lastError = e;
        continue;
      }
    }

    if (!result) throw lastError || new Error('Không thể gọi API');

    const response = await result.response;
    // Chỉ dọn markdown thật sự, không xoá mọi dấu *.
    let text = response.text().trim();
    text = text.replace(/\*\*/g, '').replace(/(^|\s)\*(?=\S)/g, '$1');

    return NextResponse.json({ content: text, days: soNgay, goal: g.key });
  } catch (error) {
    console.error('Error fetching strategy:', error);
    const message = error?.message || 'Lỗi khi lập lộ trình';
    const isInvalidKey = /API key not valid|API_KEY_INVALID/i.test(message);
    return NextResponse.json({
      error: isInvalidKey ? 'INVALID_API_KEY' : 'STRATEGY_FAILED',
      message: isInvalidKey ? 'GEMINI_API_KEY không hợp lệ. Kiểm tra lại trong .env.local.' : message,
    }, { status: 500 });
  }
}
