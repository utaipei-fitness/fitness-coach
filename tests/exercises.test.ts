// 阻力訓練動作庫的設定檔（config/exercises.json）。
// 第一組測試檢查「真正的」設定檔與影片檔，所以新增動作後跑 npm test 就能抓到打錯字或忘了放影片。
import { describe, expect, it } from 'vitest';
import { parseExercises } from '../src/config/exercises';

const realText = import.meta.glob<string>('/config/exercises.json', { query: '?raw', import: 'default', eager: true })['/config/exercises.json'];
const videos = import.meta.glob<string>('/assets/exercises/*.mp4', { query: '?url', import: 'default', eager: true });

const sample = (extra = '') => `{
  "loops": 4,
  "categories": [{ "id": "lower", "name": "下肢" }],
  "exercises": [
    { "id": "L01", "category": "lower", "name": "徒手深蹲", "en": "Bodyweight Squat", "pattern": "雙側蹲", "equipment": "無", "view": "side" },
    ${extra}
  ],
}`;

describe('config/exercises.json', () => {
  it('真正的設定檔正確', () => {
    const r = parseExercises(realText);
    expect(r.ok ? [] : r.errors).toEqual([]);
  });

  it('每個動作都有示範影片 assets/exercises/代號.mp4', () => {
    const r = parseExercises(realText);
    if (!r.ok) throw new Error('設定檔有錯');
    const missing = r.file.exercises.filter((e) => !(`/assets/exercises/${e.id}.mp4` in videos)).map((e) => `${e.id} ${e.name}`);
    expect(missing, '這些動作還沒有影片：把影片放進 assets/exercises/，或先從 exercises.json 拿掉').toEqual([]);
  });
});

describe('exercises.json 的錯誤訊息', () => {
  it('可以寫註解和結尾逗號', () => {
    expect(parseExercises(`// 註解\n${sample()}`).ok).toBe(true);
  });

  it('代號重複會指出是第幾個動作', () => {
    const r = parseExercises(sample('{ "id": "L01", "category": "lower", "name": "分腿蹲", "en": "Split Squat", "pattern": "分腿蹲", "equipment": "無", "view": "side" },'));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors[0]!.where).toContain('第 2 個動作');
    expect(r.errors[0]!.message).toContain('重複');
  });

  it('分類沒有定義會列出可用的分類', () => {
    const r = parseExercises(sample('{ "id": "U01", "category": "uper", "name": "伏地挺身", "en": "Push-Up", "pattern": "水平推", "equipment": "無", "view": "floor" },'));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]!.message).toContain('lower');
  });

  it('欄位打錯字會被抓出來', () => {
    const r = parseExercises(sample().replace('"loops"', '"loop"'));
    expect(r.ok).toBe(false);
  });

  it('找不到檔案', () => {
    const r = parseExercises(undefined);
    expect(r.ok).toBe(false);
  });
});
