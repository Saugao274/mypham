import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { getGoal, WORD_MAX, countWords, CHANNELS } from '@/lib/aiGoals';

const CANDIDATE_MODELS = [
  'gemini-flash-latest',
  'gemini-3.5-flash',
  'gemini-3.6-flash',
  'gemini-flash-lite-latest',
  'gemini-2.0-flash',
  'gemini-1.5-flash',
];

function buildPrompt({ products, goal, audience, offer, tone, channel, includePrice, maxWords, referenceData }) {
  const g = getGoal(goal);
  const upper = Number(maxWords) > 0 ? Number(maxWords) : WORD_MAX;
  const channelLabel = (CHANNELS.find(c => c.key === channel) || CHANNELS[0]).label;

  const productLines = (products || []).map(p => {
    const bits = [`- ${p.ten}`];
    if (p.loaiHang) bits.push(`(loại: ${p.loaiHang})`);
    if (includePrice && Number(p.giaBan) > 0) bits.push(`— giá bán: ${Number(p.giaBan)}`);
    return bits.join(' ');
  }).join('\n');

  return `Bạn viết bài đăng bán mỹ phẩm cho một shop nhỏ ở Việt Nam.

MỤC ĐÍCH BÀI VIẾT: ${g.instruction}
KÊNH ĐĂNG: ${channelLabel}
NGƯỜI ĐỌC: ${audience || 'phụ nữ 25-40 tuổi, quan tâm chăm sóc da'}
ƯU ĐÃI (nếu có): ${offer || 'không có'}
VĂN PHONG: ${tone || 'thân mật, tự nhiên'}

SẢN PHẨM CẦN ĐƯA VÀO BÀI:
${productLines || '- (không có sản phẩm)'}

${referenceData ? `TƯ LIỆU THAM KHẢO TỪ NHÀ SẢN XUẤT (chỉ dùng để hiểu công dụng, KHÔNG chép nguyên văn):\n"${referenceData}"\n` : ''}
YÊU CẦU BẮT BUỘC:
1. Trường "post" phải dài từ ${Math.max(60, upper - 40)} đến ${upper} từ. Đây là yêu cầu cứng, hãy tự đếm và tự cắt nếu dài hơn.
2. Mở bằng MỘT câu khiến người đọc dừng lại. Tuyệt đối không mở bằng "Chào các bạn", "Hôm nay shop", "Xin chào".
3. Thân bài: 2-3 câu nêu đúng vấn đề người đọc đang gặp và sản phẩm giải quyết thế nào. Không liệt kê thành phần, không viết như tờ hướng dẫn.
4. Kết: MỘT lời kêu gọi hành động ngắn, đúng với mục đích ở trên.
5. Viết 3-5 hashtag, để riêng trong "hashtags". TUYỆT ĐỐI không chèn hashtag vào "post".
6. Văn bản thuần. Không markdown, không dấu **, không dấu *, không gạch đầu dòng "-".
7. Không bịa thông tin: không tự thêm giá, không tự thêm số lượng tồn kho, không tự đặt tên nhà sản xuất.

TRẢ VỀ DUY NHẤT MỘT JSON ĐÚNG ĐỊNH DẠNG SAU, không kèm chữ nào khác:
{
  "post": "toàn bộ nội dung khách sẽ copy đăng, chưa gồm hashtag",
  "headline": "câu móc đầu tiên, tách riêng",
  "cta": "câu kêu gọi hành động",
  "hashtags": ["#hashtag1", "#hashtag2"],
  "imageIdea": "một câu gợi ý ảnh nên đăng",
  "bestTime": "giờ nên đăng kèm lý do ngắn",
  "seedingTip": "một câu mẹo comment mồi"
}`;
}

function safeParseJson(text) {
  if (!text) return null;
  const trimmed = String(text).trim();

  const fence = trimmed.match(/```json\s*([\s\S]*?)\s*```/) || trimmed.match(/```\s*([\s\S]*?)\s*```/);
  const candidate = fence ? fence[1] : trimmed;

  try {
    return JSON.parse(candidate);
  } catch {
    // Thử lấy khối {...} ngoài cùng nếu model thêm lời dẫn.
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        return JSON.parse(candidate.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

/** Chỉ dọn markdown thật sự (**, *), không đụng tới #hashtag. */
function cleanText(v) {
  if (typeof v !== 'string') return '';
  return v.replace(/\*\*/g, '').replace(/(^|\s)\*(?=\S)/g, '$1').trim();
}

function normalize(parsed, goal) {
  const post = cleanText(parsed.post || parsed.body || '');
  const headline = cleanText(parsed.headline || '');
  const cta = cleanText(parsed.cta || '');

  let hashtags = parsed.hashtags;
  if (typeof hashtags === 'string') {
    hashtags = hashtags.split(/\s+/);
  }
  if (!Array.isArray(hashtags)) hashtags = [];
  hashtags = hashtags
    .map(h => cleanText(String(h || '')))
    .filter(Boolean)
    .map(h => (h.startsWith('#') ? h : `#${h}`))
    .slice(0, 8);

  const wordCount = countWords(post);

  return {
    post,
    headline,
    cta,
    hashtags,
    imageIdea: cleanText(parsed.imageIdea || ''),
    bestTime: cleanText(parsed.bestTime || ''),
    seedingTip: cleanText(parsed.seedingTip || ''),
    wordCount,
    goal: getGoal(goal).key,
    overLimit: wordCount > WORD_MAX,
    // Tương thích ngược: client cũ đọc { content }.
    content: [post, hashtags.join(' ')].filter(Boolean).join('\n\n'),
  };
}

async function runModel(genAI, modelName, prompt, jsonMode) {
  const model = genAI.getGenerativeModel({
    model: modelName,
    ...(jsonMode ? { generationConfig: { responseMimeType: 'application/json' } } : {}),
  });
  const result = await model.generateContent(prompt);
  return result.response.text();
}

export async function POST(req) {
  try {
    const body = await req.json();
    const {
      products,
      goal,
      audience = '',
      offer = '',
      tone = '',
      channel = 'facebook',
      includePrice = false,
      maxWords,
      referenceData = '',
    } = body || {};

    if (!products || !products.length) {
      return NextResponse.json({ error: 'Vui lòng chọn ít nhất 1 sản phẩm.' }, { status: 400 });
    }

    // Bảo mật: chỉ dùng khoá trên server. Không nhận userApiKey từ trình duyệt.
    const apiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!apiKey) {
      return NextResponse.json({
        error: 'NEED_API_KEY',
        message: 'Chưa có GEMINI_API_KEY. Thêm biến này vào .env.local rồi khởi động lại server.',
      }, { status: 400 });
    }

    const genAI = new GoogleGenerativeAI(apiKey);
    const prompt = buildPrompt({
      products, goal, audience, offer, tone, channel, includePrice, maxWords, referenceData,
    });

    let lastError = null;
    let rawText = null;
    let parsed = null;

    // Lượt 1: chế độ JSON (ổn định nhất).
    for (const modelName of CANDIDATE_MODELS) {
      try {
        const text = await runModel(genAI, modelName, prompt, true);
        if (!text) continue;
        rawText = text;
        parsed = safeParseJson(text);
        if (parsed && (parsed.post || parsed.body)) break;
      } catch (e) {
        lastError = e;
      }
    }

    // Lượt 2: nếu JSON mode không ra, thử model đầu ở chế độ thường.
    if (!parsed || !(parsed.post || parsed.body)) {
      try {
        const text = await runModel(genAI, CANDIDATE_MODELS[0], prompt, false);
        if (text) {
          rawText = text;
          parsed = safeParseJson(text);
        }
      } catch (e) {
        lastError = e;
      }
    }

    if (parsed && (parsed.post || parsed.body)) {
      return NextResponse.json(normalize(parsed, goal));
    }

    // AI trả về nhưng không đúng JSON: trả bản nháp thay vì báo lỗi trắng.
    if (rawText && rawText.trim()) {
      const draft = cleanText(rawText);
      return NextResponse.json({
        ...normalize({ post: draft }, goal),
        fallback: true,
      });
    }

    const message = lastError?.message || 'Không gọi được Gemini API.';
    const isInvalidKey = /API key not valid|API_KEY_INVALID/i.test(message);
    return NextResponse.json({
      error: isInvalidKey ? 'INVALID_API_KEY' : 'GENERATE_FAILED',
      message: isInvalidKey
        ? 'GEMINI_API_KEY không hợp lệ. Kiểm tra lại trong .env.local.'
        : message,
    }, { status: isInvalidKey ? 400 : 500 });
  } catch (error) {
    console.error('Error generating content:', error);
    return NextResponse.json({ error: error.message || 'Lỗi khi tạo nội dung' }, { status: 500 });
  }
}
