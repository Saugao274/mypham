import test from 'node:test';
import assert from 'node:assert/strict';
import { canonicalKey, looseKey, displayName, isSamePerson, maybeSamePerson } from '../src/lib/customerName.js';

// ---------- Danh tính: GIỮ DẤU ----------

test('canonicalKey gộp hoa/thường và khoảng trắng thừa, GIỮ dấu', () => {
  assert.equal(canonicalKey('Phương'), canonicalKey('PHƯƠNG'));
  assert.equal(canonicalKey('Phương'), canonicalKey('  phương  '));
  assert.equal(canonicalKey('Phan  Hương'), 'phan hương');
});

test('canonicalKey GIỮ khác biệt giữa các tên khác dấu — chốt chặn quan trọng nhất', () => {
  // Đây là lý do phải có hai khoá: bỏ dấu sẽ gộp nhầm ba người khác nhau.
  assert.notEqual(canonicalKey('Dũng'), canonicalKey('Dung'));
  assert.notEqual(canonicalKey('Hạnh'), canonicalKey('Hanh'));
  assert.notEqual(canonicalKey('Lợi'), canonicalKey('Loi'));
});

test('canonicalKey coi hai dạng Unicode của cùng chữ là một', () => {
  const composed = 'Phương'.normalize('NFC');
  const decomposed = 'Phương'.normalize('NFD');
  assert.equal(canonicalKey(composed), canonicalKey(decomposed));
});

// ---------- Gợi ý: BỎ DẤU ----------

test('looseKey bỏ dấu để gợi ý', () => {
  assert.equal(looseKey('Phương'), 'phuong');
  assert.equal(looseKey('PHƯƠNG'), 'phuong');
  assert.equal(looseKey('phuong'), 'phuong');
});

test('looseKey xử lý đ/Đ (NFD không tách được)', () => {
  assert.equal(looseKey('Đào'), 'dao');
  assert.equal(looseKey('ĐỨC'), 'duc');
});

test('looseKey gộp cả Dũng và Dung — vì thế nó KHÔNG được dùng để chống trùng', () => {
  assert.equal(looseKey('Dũng'), looseKey('Dung'));
});

// ---------- So sánh ----------

test('isSamePerson chỉ đúng khi cùng danh tính thật', () => {
  assert.equal(isSamePerson('Phương', 'phương'), true);
  assert.equal(isSamePerson('Dũng', 'Dung'), false);
});

test('maybeSamePerson chỉ đúng khi cùng bỏ dấu nhưng khác dấu', () => {
  assert.equal(maybeSamePerson('Phương', 'phuong'), true); // cần người xác nhận
  assert.equal(maybeSamePerson('Phương', 'Phương'), false); // đã chắc chắn giống, không cần hỏi
  assert.equal(maybeSamePerson('Dũng', 'Dung'), true);     // cần hỏi — nhưng mặc định KHÔNG gộp
  assert.equal(maybeSamePerson('Lan', 'Hoa'), false);
});

// ---------- Hiển thị ----------

test('displayName viết hoa đầu từ, giữ dấu', () => {
  assert.equal(displayName('  phan   hương '), 'Phan Hương');
  assert.equal(displayName('đào'), 'Đào');
});
