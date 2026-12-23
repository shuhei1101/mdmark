/** 先頭が二重引用符か単一引用符の文字から、同じ引用符で閉じるまでの中の文字と、両端の引用符を含む長さを返却する。先頭が引用符でないか、閉じる引用符が無ければ `undefined` */
export declare const readQuotedText: (text: string) => {
    value: string;
    length: number;
} | undefined;
