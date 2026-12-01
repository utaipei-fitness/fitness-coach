// config/exercises.json（阻力訓練動作庫）的格式規格與檢查。
// 純函式（輸入檔案文字、輸出結果），不碰畫面，方便測試；錯誤訊息格式和其他設定檔相同。
import { parse, type ParseError } from 'jsonc-parser';
import { z } from 'zod';
import { formatLocation, type ConfigError } from './load';
import { friendlyErrorMap, lineCol, parseErrorMessage, unknownKeysMessage } from './messages';

const FILE = 'exercises.json';

function strict<T extends z.ZodRawShape>(shape: T) {
  const known = Object.keys(shape);
  return z.strictObject(shape, {
    error: (iss) => (iss.code === 'unrecognized_keys' ? unknownKeysMessage(iss.keys, known) : undefined),
  });
}

export const VIEW_NAMES = { side: '側面', front: '正面', floor: '地板（側面）' } as const;

const exerciseSchema = strict({
  /** 代號 = 影片檔名（assets/exercises/代號.mp4），例如 L01、U03 */
  id: z.string().regex(/^[A-Z][0-9]{2}[a-z]?$/, { error: '動作代號要是「一個大寫字母＋兩位數字」（例如 L01、U03）' }),
  category: z.string().min(1),
  name: z.string().min(1),
  en: z.string().min(1),
  pattern: z.string().min(1),
  equipment: z.string().min(1),
  view: z.enum(['side', 'front', 'floor'], { error: 'view 只能填 side（側面）、front（正面）或 floor（地板動作）' }),
});

const exercisesFileSchema = strict({
  loops: z.number().int().min(1).max(20),
  categories: z.array(strict({ id: z.string().min(1), name: z.string().min(1) })).min(1),
  exercises: z.array(exerciseSchema).min(1),
}).superRefine((file, ctx) => {
  const cats = new Set(file.categories.map((c) => c.id));
  const seen = new Map<string, number>();
  file.exercises.forEach((e, i) => {
    if (!cats.has(e.category)) {
      ctx.addIssue({ code: 'custom', path: ['exercises', i, 'category'], message: `分類「${e.category}」沒有定義，可用的分類：${[...cats].join('、')}` });
    }
    const first = seen.get(e.id);
    if (first !== undefined) {
      ctx.addIssue({ code: 'custom', path: ['exercises', i, 'id'], message: `代號「${e.id}」重複了，第 ${first + 1} 個動作已經用過` });
    } else seen.set(e.id, i);
  });
});

export type Exercise = z.infer<typeof exerciseSchema>;
export type ExercisesFile = z.infer<typeof exercisesFileSchema>;
export type ExercisesResult = { ok: true; file: ExercisesFile } | { ok: false; errors: ConfigError[] };

export function parseExercises(text: string | undefined): ExercisesResult {
  if (text === undefined) return { ok: false, errors: [{ file: FILE, where: '', field: '', message: `找不到這個檔案，請確認 config/${FILE} 存在` }] };
  const parseErrors: ParseError[] = [];
  const data: unknown = parse(text, parseErrors, { allowTrailingComma: true, disallowComments: false });
  const first = parseErrors[0];
  if (first) {
    const { line, col } = lineCol(text, first.offset);
    return {
      ok: false,
      errors: [{ file: FILE, where: `第 ${line} 行第 ${col} 個字附近`, field: '', message: parseErrorMessage(first.error, text, first.offset, first.length) }],
    };
  }
  const result = exercisesFileSchema.safeParse(data, { error: friendlyErrorMap, reportInput: true });
  if (result.success) return { ok: true, file: result.data };
  return {
    ok: false,
    errors: result.error.issues.map((issue) => {
      const path = [...issue.path];
      let where = '';
      if (path[0] === 'exercises' && typeof path[1] === 'number') {
        const item = (data as { exercises?: { name?: unknown; id?: unknown }[] }).exercises?.[path[1]];
        const names = [item?.name, item?.id].filter((x): x is string => typeof x === 'string' && x !== '');
        where = `第 ${path[1] + 1} 個動作` + (names.length ? `（${names.join('，')}）` : '');
        path.splice(0, 2);
      }
      return { file: FILE, where, field: formatLocation(FILE, path, data).field, message: issue.message };
    }),
  };
}
