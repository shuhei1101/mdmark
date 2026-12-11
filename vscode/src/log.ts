/** 各処理に依存として指定するログの出力先。`LogOutputChannel` のうち使用するメソッドだけを持つ */
export type Logger = {
  /** 経過 */
  info: (...args: [message: string, ...args: unknown[]]) => void;
  /** 代わりの値で続けた失敗 */
  warn: (...args: [message: string, ...args: unknown[]]) => void;
  /** 利用者の操作が果たせなかった失敗 */
  error: (...args: [error: string | Error, ...args: unknown[]]) => void;
};
