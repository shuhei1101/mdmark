import { useEffect, useEffectEvent } from "react";
import {
  TimeoutError,
  type TimeoutLimit,
  withTimeout,
} from "../../../../../../../src/shared/timeout.logic.ts";
import { remainingDelayMs } from "../../../../../loading.ts";
import {
  classifyLoadFailure,
  type LoadFailure,
  loadStylesheet,
  type Mdmark,
} from "../load-mdmark.ts";

/** 待ち始めてから `LOADING_DELAY_MS` が経ったら `onSlow` を呼ぶ。`distJs` があれば配布物と `distCss` の CSS を読み込み、読み込めたら `onLoaded`、読み込めなければ理由を見分けて `onFailed` を呼ぶ */
export const useLoadMdmark = ({
  distJs,
  distCss,
  pending,
  startedAt,
  limit: limitOption,
  load: loadOption,
  onLoaded: onLoadedOption,
  onFailed: onFailedOption,
  onSlow: onSlowOption,
}: {
  /** 読み込む配布物の URL。無ければ読み込まない */
  distJs: string | undefined;
  /** `distJs` と一緒に読み込む CSS の URL。無ければ読み込まない */
  distCss: string | undefined;
  /** registry の応答を待つ間か */
  pending: boolean;
  /** 待ち始めた時刻（ミリ秒） */
  startedAt: number;
  /** 配布物と CSS の読み込みと、読み込めない理由の確認の、それぞれの上限 */
  limit: TimeoutLimit;
  /** 配布物を読み込む関数 */
  load: (url: string) => Promise<Mdmark>;
  /** 読み込めたとき */
  onLoaded: (mdmark: Mdmark) => void;
  /** 読み込めなかったとき */
  onFailed: (failure: LoadFailure) => void;
  /** 待ち始めてから `LOADING_DELAY_MS` 経ったとき */
  onSlow: () => void;
}): void => {
  const load = useEffectEvent((url: string) =>
    withTimeout({
      run: async () => {
        const [mdmark] = await Promise.all([
          loadOption(url),
          distCss === undefined ? undefined : loadStylesheet(distCss),
        ]);
        return mdmark;
      },
      limit: limitOption,
    }),
  );
  /** 上限を超えた読み込み先へは、`HEAD` を送信しない */
  const classify = useEffectEvent(
    ({ url, error }: { url: string; error: unknown }): Promise<LoadFailure> =>
      error instanceof TimeoutError
        ? Promise.resolve({ reason: "offline", timedOut: true })
        : classifyLoadFailure({
            url,
            fetch: window.fetch.bind(window),
            limit: limitOption,
          }),
  );
  const onLoaded = useEffectEvent(onLoadedOption);
  const onFailed = useEffectEvent(onFailedOption);
  const onSlow = useEffectEvent(onSlowOption);
  useEffect(() => {
    if (distJs === undefined && !pending) {
      return;
    }
    const delay = remainingDelayMs({ startedAt, now: Date.now() });
    if (delay === 0) {
      onSlow();
      return;
    }
    const timer = setTimeout(() => {
      onSlow();
    }, delay);
    return () => {
      clearTimeout(timer);
    };
  }, [distJs, pending, startedAt]);
  useEffect(() => {
    if (distJs === undefined) {
      return;
    }
    // 削除した後に届いた結果は捨てる
    let active = true;
    load(distJs).then(
      (mdmark) => {
        if (active) {
          onLoaded(mdmark);
        }
      },
      async (error: unknown) => {
        const failure = await classify({ url: distJs, error });
        if (active) {
          onFailed(failure);
        }
      },
    );
    return () => {
      active = false;
    };
  }, [distJs]);
};
