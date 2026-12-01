// 阻力訓練動作庫：把 config/exercises.json 和 assets/exercises/ 的示範影片接起來。
// 示範影片的骨架在「第一次練這個動作」時於這台裝置分析一次，結果存在瀏覽器資料庫，之後直接用。
import { parseExercises, type Exercise, type ExercisesResult } from '../config/exercises';
import type { Settings } from '../config/schema';
import { getVideo, LIBRARY_PREFIX, saveVideo, type SavedVideo } from '../storage/video-library';

const rawFile = import.meta.glob<string>('/config/exercises.json', { query: '?raw', import: 'default', eager: true })['/config/exercises.json'];
const videoUrls = import.meta.glob<string>('/assets/exercises/*.mp4', { query: '?url', import: 'default', eager: true });

export function loadBundledExercises(): ExercisesResult {
  return parseExercises(rawFile);
}

/** 這個動作的示範影片網址；影片還沒放進 assets/exercises/ 時為 null */
export function exerciseVideoUrl(id: string): string | null {
  return videoUrls[`/assets/exercises/${id}.mp4`] ?? null;
}

export function libraryId(exercise: Exercise): string {
  return `${LIBRARY_PREFIX}${exercise.id}`;
}

/** 之前分析過、而且影片與分析設定都沒變，才能直接用 */
export async function cachedAnalysis(exercise: Exercise, video: Blob, settings: Settings): Promise<SavedVideo | null> {
  try {
    const saved = await getVideo(libraryId(exercise));
    if (!saved) return null;
    const same = saved.fileSize === video.size && saved.analysis.fps === settings.follow.fps && saved.analysis.model === settings.pose.model;
    return same ? { ...saved, name: exercise.name } : null;
  } catch {
    return null;
  }
}

/** 存分析結果（不存影片本身：影片已經在網站裡了） */
export async function storeAnalysis(saved: SavedVideo): Promise<void> {
  try {
    const { video: _video, ...withoutVideo } = saved;
    await saveVideo(withoutVideo);
  } catch {
    /* 存不下來沒關係，下次再分析一次 */
  }
}
