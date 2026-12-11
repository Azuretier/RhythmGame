# 長時間動作の停止時間: 読み取り診断

記録日: 2026-10-09。ソースと既存ログの読み取りのみ。追加プロファイル・試験・ビルド・ソース変更は実施していない。参照行番号はこの記録時点のもの。

## 観測値と計測の限界

`browser-postfix-long-run.json` の最終値は active 614 秒、61,774 フレーム、平均 9.94 ms、最大 2,794 ms、50 ms 超 4,489 フレーム、破棄されたシミュレーション時間 53,891 ms。計測された各処理の最大は tick 128 ms、draw 102 ms、単一 chunk mesh 266 ms、generation 46 ms。ヒープの記録値は 109～632 MiB で増減している。

`src/components/minecraft-console/ConsoleGame.tsx:91–105` は RAF 間隔と一部の処理区間を計測する。保存処理、stream、UI 更新等の時間は個別計測に含まれず、遅いフレームと各処理を結びつける時刻付き trace もない。**以下はコードで確認した負荷要因と原因候補であり、2,794 ms の停止原因を特定した結果ではない。** 最終 p95 は直近最大 12,000 サンプルの値で、全期間の分位値ではない。

## 優先して調べる箇所

| 優先 | コードから確認できること | 影響と安全な次の一手 |
| --- | --- | --- |
| 1 | `ConsoleGame.tsx:72` の30秒オートセーブは、`session.ts:389–398,453` で全 snapshot を作る。`fluid-simulation.ts:405–408` は全 pending fluid をソートして複製する。`persistence/browser-world-store.ts:382–403` は現在値の検証・`structuredClone`、旧保存の読み出し・検証、バックアップと本体の書き込みを行う。これらは tick/mesh/draw/generation の計測外。 | 大きな編集・fluid データでは同期処理とコピーが停止候補になる。まず snapshot、fluid serialize、検証、clone、IDB transaction の区間を分けて時刻付き計測する。整合性検証やバックアップを削る対処は提案しない。 |
| 2 | `renderer.ts:137` は `floor(y/16)*16-48` が変わるたび全ロード済みチャンクを invalidate する。地表 Y95 からジャンプして Y96 を跨ぎ、戻るだけで floor 32→48→32 と全体再メッシュが2回予約される。 | 地下移動・ジャンプ中の継続的な負荷源。最小の改善候補は上下判定への hysteresis と、実際の `chunkMeshFloor` が変わらないチャンクの再キュー省略。境界では余分な地下セクションを暫く残す方向とし、必要な洞窟描画を欠かさない。未実装・効果未計測。 |
| 3 | `world-gen/java118-world.ts:131–148,178–181` はブロック変更時に周囲3×3チャンクの光キャッシュ全セクションを破棄する。`renderer.ts:156–200` はメッシュの JS number 配列と typed array を作り直し、光の再計算は `java118-world.ts:196–245` で最大約106 KBの halo と BFS 配列を一時生成する。 | 採掘・液体更新・チャンク移動による繰り返し再構築と GC の候補。ヒープの上下だけでは GC の停止時間やメモリリークは確定できない。光更新範囲や配列再利用を変える前に再構築回数と GC を含む trace を取る。 |

上表で省略したパスの基点は `src/lib/minecraft-console/`。ただし `fluid-simulation.ts`、`persistence/browser-world-store.ts`、`world-gen/java118-world.ts` の基点は `src/lib/minecraft-switch/`、`ConsoleGame.tsx` は `src/components/minecraft-console/`。

## 除外・保留した推測

- `renderer.ts:144–150` は1回の `updateMeshes` で1チャンクだけ処理する。全メッシュキューの無制限一括消化ではない。
- `session.ts:160–169` は約300 msごとに必要チャンクを計算・アンロードし、`generateNext` は1回1チャンクを生成する。stream 自体は未計測だが、生成を一度に全件実行する構造ではない。
- `ConsoleGame.tsx:93` は最大約5 tickを追いつき実行できるため、フレーム時間と単一 tick 最大は直接一致しない。ブラウザのスケジューリング、GC、保存処理等も含む RAF 間隔だけから単一原因を断定しない。
- 元の10分計測をやり直したり、改善効果を測った記録ではない。保存後の再読み込み・同じ位置/時刻/新規チェスト内16個の保持は root の通常 UI 検証で確認されたが、停止時間の原因特定や解消の証拠とは分ける。
