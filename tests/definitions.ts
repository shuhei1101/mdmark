import {
  checkDefinitionValue,
  isParamDefinition,
  type MdmarkChartDefinition,
  type MdmarkParamDefinition,
} from "../src/diagram/definition.ts";

/** 見本のグラフの定義の JSON を読み込み、グラフの定義の構造なら返却する。構造が違えば例外を投げる */
export const chartDefinitionOf = (text: string): MdmarkChartDefinition => {
  const value: unknown = JSON.parse(text);
  const result = checkDefinitionValue({ directive: "chart", value });
  const { definition } = result;
  if (definition === undefined || isParamDefinition(definition)) {
    throw new TypeError(`グラフの定義ではない: ${result.problems.join("・")}`);
  }
  return definition;
};

/** 見本の操作できる部品の定義の JSON を読み込み、操作できる部品の定義の構造なら返却する。構造が違えば例外を投げる */
export const paramDefinitionOf = (text: string): MdmarkParamDefinition => {
  const value: unknown = JSON.parse(text);
  const result = checkDefinitionValue({ directive: "param", value });
  const { definition } = result;
  if (definition === undefined || !isParamDefinition(definition)) {
    throw new TypeError(
      `操作できる部品の定義ではない: ${result.problems.join("・")}`,
    );
  }
  return definition;
};
