/** 工程の種類（レイアウトの書き込みか読み取り） */
type LayoutStepKind = "write" | "read";
/** レイアウトの書き込みと読み取りの切り替わりで、次の工程の種類を `yield` する処理。最初の `yield` までは書き込みの工程として扱う */
export type LayoutSteps<T> = Generator<LayoutStepKind, T, void>;
/** 指定した全ての処理を、書き込みの工程と読み取りの工程にまとめた 1 つの処理にする。戻り値は処理ごとの戻り値の並び */
export declare const joinLayoutSteps: <T>(steps: Array<LayoutSteps<T>>) => LayoutSteps<T[]>;
/** 指定した全ての処理を、書き込みの工程と読み取りの工程にまとめて進め、全ての処理が終わったら、処理ごとの戻り値を並びの順で返却する */
export declare const runLayoutSteps: <T>(steps: Array<LayoutSteps<T>>) => T[];
/** 処理が投げた例外を `onError` に渡して、その処理だけを終える（ほかの処理とまとめても、ほかの処理を止めない） */
export declare const guardSteps: ({ steps, onError, }: {
    steps: LayoutSteps<unknown>;
    onError: (error: unknown) => void;
}) => LayoutSteps<void>;
export {};
