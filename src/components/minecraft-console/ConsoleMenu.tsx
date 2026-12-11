'use client';

import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useRouter } from '@/i18n/navigation';
import { browserWorldStore, type ConsoleWorldMetadata, type CreateConsoleWorldOptions } from '@/lib/minecraft-switch/persistence/browser-world-store';
import { DEFAULT_SETTINGS, readSettings } from '@/lib/minecraft-console/settings';
import { SettingsPanel } from './SettingsPanel';
import { useMenuNavigation } from './useMenuNavigation';
import styles from './ConsoleMenu.module.css';

type Screen = 'title' | 'worlds' | 'create' | 'settings' | 'tutorial';
type TextTarget = 'name' | 'seed' | 'rename';
const MODES = { survival: 'サバイバル', creative: 'クリエイティブ' };
const DIFFICULTIES = { peaceful: 'ピースフル', easy: 'イージー', normal: 'ノーマル', hard: 'ハード' };

export default function ConsoleMenu() {
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const [screen, setScreen] = useState<Screen>('title');
  const [worlds, setWorlds] = useState<ConsoleWorldMetadata[]>([]);
  const [loadingWorlds, setLoadingWorlds] = useState(true);
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [form, setForm] = useState<CreateConsoleWorldOptions>({ name: '新しいワールド', seed: '', mode: 'survival', difficulty: 'normal', settings: { keepInventory: false } });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<ConsoleWorldMetadata | null>(null);
  const [renaming, setRenaming] = useState<ConsoleWorldMetadata | null>(null);
  const [rename, setRename] = useState('');
  const [keyboard, setKeyboard] = useState<{ target: TextTarget; value: string } | null>(null);
  const [uppercase, setUppercase] = useState(false);
  const back = () => {
    if (busy) return;
    if (keyboard) { setKeyboard(null); return; }
    if (confirmDelete) { setConfirmDelete(null); return; }
    if (renaming) { setRenaming(null); return; }
    setError(''); setNotice(''); setScreen(screen === 'create' ? 'worlds' : 'title');
  };
  const { inputDevice, gamepadConnected } = useMenuNavigation(root, back, `${screen}-${keyboard?.target || ''}-${renaming?.id || ''}-${confirmDelete?.id || ''}`, {
    enabled: screen !== 'settings' && !busy,
    onTextEdit: (input) => {
      const target = input.dataset.textTarget as TextTarget | undefined;
      if (target) setKeyboard({ target, value: input.value });
    },
  });
  useEffect(() => {
    let mounted = true;
    const frame = requestAnimationFrame(() => setSettings(readSettings()));
    browserWorldStore.listWorlds().then((result) => { if (mounted) setWorlds(result); })
      .catch((cause: unknown) => { if (mounted) setError(cause instanceof Error ? cause.message : 'ワールド一覧を読み込めませんでした。'); })
      .finally(() => { if (mounted) setLoadingWorlds(false); });
    return () => { mounted = false; cancelAnimationFrame(frame); };
  }, []);
  async function refreshWorlds() {
    setLoadingWorlds(true); setError('');
    try { setWorlds(await browserWorldStore.listWorlds()); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'ワールド一覧を読み込めませんでした。'); }
    finally { setLoadingWorlds(false); }
  }
  async function run(operation: () => Promise<void>) {
    if (busy) return;
    setBusy(true); setError(''); setNotice('');
    try { await operation(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : '操作を完了できませんでした。もう一度お試しください。'); }
    finally { setBusy(false); }
  }
  function launch(id: string, tutorial = false) {
    router.push(`/minecraft/play?${new URLSearchParams({ world: id, ...(tutorial ? { tutorial: '1' } : {}) })}`);
  }
  function create(tutorial = false) {
    void run(async () => {
      const options = tutorial ? {
        name: 'はじめてのワールド', seed: 'console-tutorial-118', mode: 'survival' as const,
        difficulty: 'peaceful' as const, settings: { keepInventory: true },
      } : { ...form, name: form.name.trim(), seed: form.seed || String(crypto.getRandomValues(new Uint32Array(1))[0]) };
      const world = await browserWorldStore.createWorld(options);
      launch(world.id, tutorial);
    });
  }
  function applyKeyboard() {
    if (!keyboard) return;
    if (keyboard.target === 'rename') setRename(keyboard.value);
    else setForm((previous) => ({ ...previous, [keyboard.target]: keyboard.value }));
    setKeyboard(null);
  }

  return <div ref={root} className={styles.screen} style={{ '--console-ui-scale': settings.uiScale } as CSSProperties}>
    <div className={styles.landscape} aria-hidden="true" />
    {screen === 'settings' ? <div style={{ position: 'relative' }}><SettingsPanel settings={settings} onChange={setSettings} onBack={() => setScreen('title')} /></div> : <main className={styles.content}>
      {screen === 'title' ? <>
        <h1 className={styles.title}>MINECRAFT</h1><p className={styles.subtitle}>CONSOLE INSPIRED · WEB EDITION</p>
        <nav className={styles.mainMenu} aria-label="メインメニュー"><button className={`${styles.button} ${styles.primary}`} onClick={() => { setScreen('worlds'); void refreshWorlds(); }}>ゲームを始める</button><button className={styles.button} onClick={() => setScreen('settings')}>設定</button><button className={styles.button} onClick={() => setScreen('tutorial')}>遊び方 / チュートリアル</button><button className={styles.button} onClick={() => router.push('/games')}>ゲーム一覧へ戻る</button></nav>
        <p className={styles.credit}>Legacy Console Edition を参考にした独自実装。<br />ゲームルールの基準: Java Edition 1.18 初版。<br />Mojang / Microsoft の公式製品・移植ではありません。</p>
      </> : <section className={styles.panel}>
        <h2>{screen === 'worlds' ? 'ワールドを選ぶ' : screen === 'create' ? '新しいワールド' : 'はじめてのサバイバル'}</h2>
        {screen === 'worlds' && <>
          <div className={styles.row}><button className={`${styles.button} ${styles.primary}`} onClick={() => { setScreen('create'); setError(''); }}>新しいワールド</button><button className={styles.button} disabled={loadingWorlds} onClick={() => void refreshWorlds()}>一覧を更新</button></div>
          {loadingWorlds ? <p role="status">ワールドを読み込み中…</p> : worlds.length === 0 ? <p className={styles.note}>保存済みワールドはありません。「新しいワールド」から始められます。</p> : <div className={styles.stack} style={{ marginTop: 20 }}>{worlds.map((world) => <article key={world.id} className={styles.world}>
            <span className={styles.worldTitle}>{world.name}</span><p className={styles.worldDetails}>{MODES[world.mode]} · {DIFFICULTIES[world.difficulty]}<br />最終保存: {new Date(world.updatedAt).toLocaleString('ja-JP')}<br />シード: {world.seed}</p>
            <div className={styles.row}><button className={`${styles.button} ${styles.primary}`} disabled={busy} onClick={() => launch(world.id)}>続きから遊ぶ</button><button className={styles.button} disabled={busy} onClick={() => { setRenaming(world); setRename(world.name); }}>名前変更</button><button className={styles.button} disabled={busy} onClick={() => setConfirmDelete(world)}>削除</button></div>
          </article>)}</div>}
          <p className={styles.note}>このブラウザーに保存されます。閲覧データを削除するとワールドも削除されます。</p><button className={styles.button} onClick={back}>戻る</button>
        </>}
        {screen === 'create' && <form className={styles.stack} onSubmit={(event) => { event.preventDefault(); create(); }}>
          <label className={styles.field}>ワールド名<input data-text-target="name" aria-label="ワールド名" type="text" value={form.name} maxLength={64} required onChange={(event) => setForm({ ...form, name: event.target.value })} /></label>
          <label className={styles.field}>シード<input data-text-target="seed" aria-label="シード" type="text" value={form.seed} maxLength={256} placeholder="空欄ならランダム" onChange={(event) => setForm({ ...form, seed: event.target.value })} /></label>
          <div className={styles.twoColumns}><label className={styles.field}>ゲームモード<select value={form.mode} onChange={(event) => setForm({ ...form, mode: event.target.value as CreateConsoleWorldOptions['mode'] })}>{Object.entries(MODES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label><label className={styles.field}>難易度<select value={form.difficulty} onChange={(event) => setForm({ ...form, difficulty: event.target.value as CreateConsoleWorldOptions['difficulty'] })}>{Object.entries(DIFFICULTIES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label></div>
          <label className={styles.check}><input type="checkbox" checked={form.settings?.keepInventory || false} onChange={(event) => setForm({ ...form, settings: { ...form.settings, keepInventory: event.target.checked } })} />死亡しても持ち物を保持</label>
          <p className={styles.note}>サバイバルは持ち物なしで開始します。原木から道具を作りましょう。<br />独自の地形生成・保存形式です。原作と同じシードでも地形は一致しません。</p>
          <div className={styles.row}><button type="button" className={styles.button} disabled={busy} onClick={back}>戻る</button><button type="submit" className={`${styles.button} ${styles.primary}`} disabled={busy || !form.name.trim()}>{busy ? '保存領域を準備中…' : 'ワールドを作成'}</button></div>
        </form>}
        {screen === 'tutorial' && <>
          <p>持ち物のない状態から、採掘・クラフト・建築・保存を順番に体験します。</p>
          <ol className={styles.tutorialList}><li>WASD / 左スティックで歩き、マウス / 右スティックで周囲を見る。</li><li>原木を狙い、左クリック / RT を押し続けて採る。</li><li>持ち物を開き、原木から板材、棒、作業台を作る。</li><li>作業台を置いて使い、木のツルハシを作る。</li><li>石を掘り、石の道具とかまどを作る。</li><li>かまどに材料と燃料を入れ、精錬する。食料を使い、家を建てる。</li><li>ポーズ画面から「保存して終了」。ワールド一覧で続きから再開する。</li></ol>
          <p className={styles.note}>チュートリアルはピースフル、死亡時の持ち物保持を有効にした通常ワールドです。教材用アイテムの付与はありません。</p>
          <div className={styles.row}><button className={styles.button} disabled={busy} onClick={back}>戻る</button><button className={`${styles.button} ${styles.primary}`} disabled={busy} onClick={() => create(true)}>チュートリアルを始める</button></div>
        </>}
      </section>}
      {busy && <p className={styles.status} role="status">処理中…</p>}{notice && <p className={styles.status} role="status">{notice}</p>}{error && <p className={`${styles.status} ${styles.error}`} role="alert">{error}</p>}
    </main>}
    <footer className={styles.footer}><div className={styles.guide}>{inputDevice === 'gamepad' ? <><span><kbd>✚</kbd>選択</span><span><kbd>A</kbd>決定 / 文字入力</span><span><kbd>B</kbd>戻る</span></> : <><span><kbd>Tab / ↑↓</kbd>選択</span><span><kbd>Enter</kbd>決定</span><span><kbd>Esc</kbd>戻る</span></>}</div><span>{gamepadConnected ? 'ゲームパッド接続中' : 'キーボード + マウス / ゲームパッド対応'} · 独自保存 v1</span></footer>
    {(confirmDelete || renaming) && !keyboard && <div className={styles.dialogBackdrop}><section role="dialog" aria-modal="true" aria-labelledby="world-dialog-title" data-menu-scope="active" className={`${styles.panel} ${styles.dialog}`}>
      <h2 id="world-dialog-title">{confirmDelete ? 'ワールドを削除しますか？' : 'ワールドの名前を変更'}</h2>
      {confirmDelete ? <p>「{confirmDelete.name}」とその建築物・持ち物・保存データを削除します。この操作は取り消せません。</p> : <label className={styles.field}>新しい名前<input data-text-target="rename" value={rename} maxLength={64} onChange={(event) => setRename(event.target.value)} /></label>}
      {error && <p className={`${styles.status} ${styles.error}`} role="alert">{error}</p>}
      <div className={styles.row} style={{ marginTop: 18 }}><button data-menu-focus className={styles.button} disabled={busy} onClick={back}>キャンセル</button><button className={`${styles.button} ${confirmDelete ? styles.danger : styles.primary}`} disabled={busy || (!!renaming && !rename.trim())} onClick={() => void run(async () => {
        if (confirmDelete) { await browserWorldStore.deleteWorld(confirmDelete.id); setConfirmDelete(null); setNotice('ワールドを削除しました。'); }
        else if (renaming) { await browserWorldStore.renameWorld(renaming.id, rename.trim()); setRenaming(null); setNotice('名前を変更しました。'); }
        setWorlds(await browserWorldStore.listWorlds());
      })}>{busy ? '保存中…' : confirmDelete ? '削除する' : '変更を保存'}</button></div>
    </section></div>}
    {keyboard && <div className={styles.dialogBackdrop}><section role="dialog" aria-modal="true" aria-labelledby="keyboard-title" data-menu-scope="active" className={`${styles.panel} ${styles.dialog}`}>
      <h2 id="keyboard-title">{keyboard.target === 'seed' ? 'シード' : 'ワールド名'}を入力</h2><div className={styles.preview} aria-live="polite">{keyboard.value || ' '}</div>
      <div className={styles.keyboard}>{`${uppercase ? 'ABCDEFGHIJKLMNOPQRSTUVWXYZ' : 'abcdefghijklmnopqrstuvwxyz'}0123456789-_`.split('').map((character) => <button className={styles.button} key={character} onClick={() => setKeyboard({ ...keyboard, value: (keyboard.value + character).slice(0, keyboard.target === 'seed' ? 256 : 64) })}>{character}</button>)}</div>
      <div className={styles.row}><button className={styles.button} onClick={() => setUppercase(!uppercase)}>a / A</button><button className={styles.button} onClick={() => setKeyboard({ ...keyboard, value: (keyboard.value + ' ').slice(0, keyboard.target === 'seed' ? 256 : 64) })}>空白</button><button className={styles.button} onClick={() => setKeyboard({ ...keyboard, value: keyboard.value.slice(0, -1) })}>1 字削除</button><button className={styles.button} onClick={() => setKeyboard({ ...keyboard, value: '' })}>クリア</button></div>
      <div className={styles.row} style={{ marginTop: 12 }}><button className={styles.button} onClick={() => setKeyboard(null)}>キャンセル</button><button className={`${styles.button} ${styles.primary}`} onClick={applyKeyboard}>入力を確定</button></div>
    </section></div>}
  </div>;
}
