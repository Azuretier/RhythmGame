'use client';

import { useRef, useState } from 'react';
import { DEFAULT_SETTINGS, KEY_CHOICES, keyLabel, writeSettings, type ConsoleSettings } from '@/lib/minecraft-console/settings';
import { useMenuNavigation } from './useMenuNavigation';
import styles from './ConsoleMenu.module.css';

const ACTION_LABELS: Record<keyof ConsoleSettings['bindings'], string> = {
  forward: '前進', backward: '後退', left: '左移動', right: '右移動', jump: 'ジャンプ / 上昇',
  sneak: 'スニーク / 下降', sprint: '走る', inventory: '持ち物', crafting: '手持ちクラフト', drop: '1 個捨てる', perspective: '視点切替',
};

export function SettingsPanel({ settings, onChange, onBack }: {
  settings: ConsoleSettings; onChange: (settings: ConsoleSettings) => void; onBack: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const { inputDevice } = useMenuNavigation(ref, onBack, 'settings');
  function update(next: ConsoleSettings) {
    onChange(next);
    try { writeSettings(next); setError(''); setSaved(true); }
    catch { setSaved(false); setError('設定は適用されましたが保存できません。ブラウザーの保存領域を確認してください。'); }
  }
  function range(key: 'volume' | 'mouseSensitivity' | 'gamepadSensitivity' | 'fov' | 'renderDistance' | 'uiScale' | 'deadzone', label: string, min: number, max: number, step: number, display: string) {
    return <label className={styles.rangeRow} key={key}><span>{label}</span><input className={styles.range} type="range" min={min} max={max} step={step} value={settings[key]} onChange={(event) => update({ ...settings, [key]: Number(event.target.value) })} /><output>{display}</output></label>;
  }
  return <div ref={ref} className={`${styles.panel} ${styles.settings}`} aria-label="ゲーム設定">
    <h2>設定</h2>
    <p className={styles.note}>変更はすぐに適用され、ブラウザーに保存されます。</p>
    {range('volume', '効果音の音量', 0, 1, 0.05, `${Math.round(settings.volume * 100)}%`)}
    {range('mouseSensitivity', 'マウス感度', 0.1, 3, 0.1, settings.mouseSensitivity.toFixed(1))}
    {range('fov', '視野角', 50, 110, 5, `${settings.fov}°`)}
    {range('renderDistance', '描画距離（チャンク）', 2, 6, 1, String(settings.renderDistance))}
    {range('uiScale', 'UI サイズ', 0.8, 1.5, 0.1, `${Math.round(settings.uiScale * 100)}%`)}
    <label className={styles.field}>画質<select value={settings.quality} onChange={(event) => update({ ...settings, quality: event.target.value as ConsoleSettings['quality'] })}><option value="fast">軽量</option><option value="fancy">高精細</option></select></label>
    <h3>ゲームパッド</h3>
    {range('gamepadSensitivity', '右スティック感度', 0.1, 3, 0.1, settings.gamepadSensitivity.toFixed(1))}
    {range('deadzone', 'スティックのデッドゾーン', 0.05, 0.45, 0.01, `${Math.round(settings.deadzone * 100)}%`)}
    <label className={styles.check}><input type="checkbox" checked={settings.invertY} onChange={(event) => update({ ...settings, invertY: event.target.checked })} />上下の視点操作を反転</label>
    <h3>キー割り当て</h3>
    <div className={styles.bindings}>{Object.entries(ACTION_LABELS).map(([action, label]) => <label className={styles.field} key={action}>{label}<select className={styles.binding} value={settings.bindings[action as keyof ConsoleSettings['bindings']]} onChange={(event) => {
      const bindings = { ...settings.bindings };
      const selected = action as keyof typeof bindings;
      const previous = bindings[selected];
      for (const key of Object.keys(bindings) as (keyof typeof bindings)[]) if (bindings[key] === event.target.value) bindings[key] = previous;
      bindings[selected] = event.target.value;
      update({ ...settings, bindings });
    }}>{KEY_CHOICES.map((key) => <option key={key} value={key}>{keyLabel(key)}</option>)}</select></label>)}</div>
    {error && <p role="alert" className={`${styles.status} ${styles.error}`}>{error}</p>}
    {!error && saved && <p role="status" className={styles.note}>設定を保存しました。</p>}
    <div className={styles.row} style={{ marginTop: 20 }}><button className={styles.button} onClick={() => update({ ...DEFAULT_SETTINGS, bindings: { ...DEFAULT_SETTINGS.bindings } })}>初期設定に戻す</button><button className={`${styles.button} ${styles.primary}`} onClick={onBack}>戻る</button></div>
    <p className={styles.note}>{inputDevice === 'gamepad' ? '方向キー: 選択 / 左右: 設定変更 / A: 決定 / B: 戻る' : 'Tab / 矢印: 選択 · 左右: 設定変更 · Enter: 決定 · Esc: 戻る'}</p>
  </div>;
}

export { SettingsPanel as ConsoleSettingsPanel };
