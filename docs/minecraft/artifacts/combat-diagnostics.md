# Survival の牛への攻撃: 診断記録

記録日: 2026-10-09。実画面の観察は root 担当、以下の fixture とソース調査は world_runtime 担当。これは内部試験の記録であり、通常 UI の E2E 成功記録ではない。

## 実 UI で報告された症状

- Survival の自然生成された牛を、プレイヤー位置 `(-6.7, 100, 24.1)` 付近から約 1 m の距離で狙った。牛は一段高い地面上に見えた。
- 胴体の見える部分にクロスヘアを合わせて `Z` を押し、100 ms 以上の解除も挟んだが、逃走・ノックバックを目視できなかった。`Z 600 ms → Shift 150 ms → Z 600 ms` でも同様だった。
- 牛は約 1 分間ほぼ同じ場所におり、脚だけ動いていた。同じ操作経路で背景の土を採掘できた実績がある。
- 別の敵からのダメージと死亡は発生したため、これだけで全エンティティ更新停止とは判断していない。後にプレイヤーが死亡し、同じ牛の状態を維持した比較はできていない。

## fixture で確認できたことと修正

| 対象 | 修正前の結果 / 原因 | 修正 |
| --- | --- | --- |
| ダメージ後の逃走 | 平地の牛を攻撃して 15 tick 進めても `z=-2` のままで、期待した `z < -2.5` に失敗。設定した逃走速度が次 tick の旧 passive wander AI に消され、移動に反映されなかった。 | `ecosystem.ts` で panic 中は攻撃者から離れる速度を決め、旧 wander AI を通さず `applyMovement` を実行する。 |
| 描画と攻撃判定 | 独自モデルの頭・胴体が選択用の境界箱を超えていた。向きによって見えている頭を狙っても境界箱に当たらない配置が成立した。子どもも大人と同じ描画サイズだった。 | `mob-dimensions.ts` の寸法を選択と描画で共有。`renderer.ts` の `fitMobVisual` で頭・脚を含むモデルを全 yaw で境界内へ収め、`updateMobVisual` で子どもの倍率を適用する。 |
| 被ダメージの視覚反応 | renderer に渡された `hurt` が色へ反映されず、静止中も脚だけを振っていた。 | `hurt` 時の赤い色と解除時の復元を接続。常時の脚振りを除去した。歩行アニメーションの原作再現ではない。 |

**段差上の牛を `ConsoleSession.tick` の採掘/攻撃入力で繰り返し攻撃する fixture は、修正前から `cow.health === 0` と `raw_beef` のドロップまで成立した。** したがって、実 UI の「何度攻撃しても反応しない」という症状全体は fixture で再現できていない。修正後の fixture では逃げる牛が射程外へ出ないよう実ブロックの背面壁を設け、逃走そのものは別の平地試験で検証した。

## 実行した検証

PowerShell / Windows、リポジトリ直下で実行。システム一時ディレクトリの権限制約を避けるため、既存のローカル試験用ディレクトリを使用した。

```powershell
$runtimeTestTmp = Join-Path (Get-Location).Path '.next\cache\world-tests-temp'
$env:TEMP = $runtimeTestTmp
$env:TMP = $runtimeTestTmp
npx vitest run src/lib/minecraft-console/__tests__/mob-visual-hitbox.test.ts src/lib/minecraft-console/__tests__/mob-combat-integration.test.ts src/lib/minecraft-console/__tests__/ecosystem.test.ts src/lib/minecraft-console/__tests__/renderer-height.test.ts src/lib/minecraft-console/__tests__/renderer-portals.test.ts
npx eslint src/lib/minecraft-console/ecosystem.ts src/lib/minecraft-console/renderer.ts src/lib/minecraft-console/mob-dimensions.ts src/lib/minecraft-console/__tests__/mob-visual-hitbox.test.ts src/lib/minecraft-console/__tests__/mob-combat-integration.test.ts
```

- Vitest: **5 ファイル、17 テスト成功**（表示された総時間 1.03 秒）。内訳: combat integration 2、visual hitbox 2、ecosystem 9、renderer height 3、renderer portals 1。
- ESLint: 上記 5 ファイルを対象に終了コード 0、指摘なし。
- 追加試験は逃走、段差上の攻撃と肉ドロップ、成人/子どもの複数 yaw での描画境界、hurt 色の復元、横向きの見える頭への攻撃を確認する。Three.js の数学・形状 fixture は GPU スクリーンショット試験ではない。
- この記録の時点では、修正後の全体テスト・型検査・本番ビルドは別担当へ引き継ぎ済み。ここには未完了の結果を加算していない。

## 残る確認

再ビルド後、自然生成された牛を通常の画面操作で狙い、ダメージ表示・逃走・撃破・食料拾得を確認する必要がある。**修正後の実 UI 攻撃、食料取得、摂食はこの記録時点で未検証**。独自モデル、当たり判定寸法、逃走 AI/速度は近似実装であり、原作の完全な戦闘・モデル再現とは扱わない。
