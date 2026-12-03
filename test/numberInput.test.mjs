import test from 'node:test';
import assert from 'node:assert/strict';
import { stripLeadingZeros, isZeroNumberText } from '../src/lib/numberInput.js';

test('stripLeadingZeros bỏ số 0 thừa ở đầu — ca "20 thành 020"', () => {
  assert.equal(stripLeadingZeros('020'), '20');
  assert.equal(stripLeadingZeros('0020'), '20');
  assert.equal(stripLeadingZeros('00'), '0');
  assert.equal(stripLeadingZeros('-020'), '-20');
});

test('stripLeadingZeros không phá số thập phân, số 0 đơn lẻ hay ký hiệu khoa học', () => {
  assert.equal(stripLeadingZeros('0'), '0');
  assert.equal(stripLeadingZeros('0.5'), '0.5');
  assert.equal(stripLeadingZeros('0,5'), '0,5');
  assert.equal(stripLeadingZeros('1e3'), '1e3');
  assert.equal(stripLeadingZeros(''), '');
  assert.equal(stripLeadingZeros(null), '');
});

test('isZeroNumberText nhận diện ô chỉ có số 0', () => {
  assert.equal(isZeroNumberText('0'), true);
  assert.equal(isZeroNumberText('00'), true);
  assert.equal(isZeroNumberText('0.0'), true);
  assert.equal(isZeroNumberText('0,0'), true);
  assert.equal(isZeroNumberText('-0'), true);
});

test('isZeroNumberText không coi số thật hoặc ô trống là 0', () => {
  assert.equal(isZeroNumberText('20'), false);
  assert.equal(isZeroNumberText('0.5'), false);
  assert.equal(isZeroNumberText(''), false);
  assert.equal(isZeroNumberText(null), false);
});
