// 阻力訓練動作庫的畫面：首頁的動作清單、單一動作頁（看示範影片 → 開始跟練）。
// 跟練沿用「自選影片跟練」的畫面與計分（ui/follow、follow/follow-scorer）。
import { VIEW_NAMES, type Exercise, type ExercisesFile } from '../../config/exercises';
import type { AppConfig } from '../../config/load';
import { cachedAnalysis, exerciseVideoUrl, libraryId, storeAnalysis } from '../../exercise/library';
import { extractPoses } from '../../reference/extract';
import type { SavedVideo } from '../../storage/video-library';
import { el } from '../dom';
import '../follow/follow.css';
import './exercise.css';

/** 首頁的「阻力訓練動作庫」區塊 */
export function exerciseLibrarySection(file: ExercisesFile, onOpen: (exercise: Exercise) => void): HTMLElement {
  const groups = file.categories
    .map((cat) => ({ cat, items: file.exercises.filter((e) => e.category === cat.id) }))
    .filter((g) => g.items.length > 0);
  return el(
    'section',
    { class: 'home-follow exercise-library' },
    el('h2', {}, '💪 阻力訓練動作庫'),
    el('p', { class: 'muted' }, `共 ${file.exercises.length} 個動作。點任一動作看示範影片，再跟著練、即時比對並打分數。`),
    ...groups.flatMap(({ cat, items }) => [
      el('h3', { class: 'ex-cat' }, cat.name, el('span', { class: 'muted' }, `　${items.length} 個`)),
      el(
        'ol',
        { class: 'home-steps' },
        ...items.map((e) => {
          const card = el(
            'button',
            { class: 'home-step', title: `${e.name}（${e.en}）\n動作模式：${e.pattern}\n器材：${e.equipment}` },
            el('span', { class: 'home-step-no ex-code' }, e.id),
            el('span', { class: 'home-step-name' }, e.name),
            el('span', { class: 'home-step-cond' }, e.pattern),
            el('span', { class: 'home-step-go' }, '▶'),
          );
          card.disabled = exerciseVideoUrl(e.id) === null;
          card.addEventListener('click', () => onOpen(e));
          return el('li', {}, card);
        }),
      ),
    ]),
  );
}

export interface ExerciseDetailActions {
  /** 按「開始跟練」（在點擊當下呼叫，才能播放影片） */
  onStart(saved: SavedVideo, video: Blob): void;
  onBack(): void;
}

/** 單一動作頁：示範影片循環播放；第一次會先分析示範動作（只在這台裝置上做一次） */
export function renderExerciseDetail(root: HTMLElement, config: AppConfig, exercise: Exercise, loops: number, actions: ExerciseDetailActions): void {
  const url = exerciseVideoUrl(exercise.id);
  const video = el('video', { class: 'fs-video', muted: '', playsinline: '', preload: 'auto' });
  video.muted = true;
  const startButton = el('button', { class: 'primary big' }, '▶ 開始跟練');
  startButton.disabled = true;
  const backButton = el('button', {}, '回首頁');
  const bar = el('div', { class: 'fs-bar' }, el('div', { class: 'fs-bar-fill' }));
  const status = el('p', { class: 'muted' }, '載入示範影片中…');
  const progressBox = el('div', { class: 'fs-progress' }, bar, status);

  const aborter = new AbortController();
  let objectUrl: string | null = null;
  const leave = () => {
    aborter.abort();
    video.pause();
    if (objectUrl) URL.revokeObjectURL(objectUrl);
  };
  backButton.addEventListener('click', () => {
    leave();
    actions.onBack();
  });

  root.replaceChildren(
    el(
      'main',
      { class: 'follow-setup exercise-detail' },
      el('p', { class: 'home-kicker' }, `阻力訓練動作庫・${exercise.id}`),
      el('h1', {}, exercise.name),
      el('p', { class: 'muted' }, exercise.en),
      el('div', { class: 'fs-preview' }, video),
      el(
        'dl',
        { class: 'ex-facts' },
        el('dt', {}, '動作模式'),
        el('dd', {}, exercise.pattern),
        el('dt', {}, '器材'),
        el('dd', {}, exercise.equipment),
        el('dt', {}, '示範方向'),
        el('dd', {}, `${VIEW_NAMES[exercise.view]}　請用和示範者一樣的方向面對鏡頭，全身入鏡`),
        el('dt', {}, '跟練'),
        el('dd', {}, `示範影片重複 ${loops} 次，邊播邊比對你的動作`),
      ),
      el('div', { class: 'actions' }, startButton, backButton),
      progressBox,
    ),
  );

  const ready = (saved: SavedVideo, blob: Blob) => {
    progressBox.hidden = true;
    video.loop = true;
    void video.play().catch(() => {});
    startButton.disabled = false;
    startButton.addEventListener('click', () => {
      leave();
      actions.onStart(saved, blob);
    });
  };

  void (async () => {
    if (!url) throw new Error(`找不到示範影片 assets/exercises/${exercise.id}.mp4`);
    const res = await fetch(url, { signal: aborter.signal });
    if (!res.ok) throw new Error('示範影片下載失敗，請檢查網路後再試一次');
    const blob = await res.blob();
    objectUrl = URL.createObjectURL(blob);
    video.src = objectUrl;

    const cached = await cachedAnalysis(exercise, blob, config.settings);
    if (cached) return ready(cached, blob);

    status.textContent = '第一次練這個動作：分析示範動作中…（只需要做一次）';
    const analysis = await extractPoses(video, {
      pose: config.settings.pose,
      area: [0, 1],
      fps: config.settings.follow.fps,
      videoName: exercise.name,
      signal: aborter.signal,
      onProgress: (done, total) => {
        (bar.firstChild as HTMLElement).style.width = `${(done / total) * 100}%`;
        status.textContent = `第一次練這個動作：分析示範動作中… ${Math.round((done / total) * 100)}%（只需要做一次）`;
      },
    });
    const saved: SavedVideo = {
      id: libraryId(exercise),
      name: exercise.name,
      createdAt: new Date().toISOString(),
      durationSec: video.duration,
      analysis,
      fileSize: blob.size,
    };
    await storeAnalysis(saved);
    video.currentTime = 0;
    ready(saved, blob);
  })().catch((err: unknown) => {
    if (err instanceof DOMException && err.name === 'AbortError') return;
    status.className = 'error-banner';
    status.textContent = `⚠ ${err instanceof Error ? err.message : String(err)}`;
  });
}
