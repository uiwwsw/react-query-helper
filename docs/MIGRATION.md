# 1.x에서 2.x로 올리기

[README로 돌아가기](../README.ko.md) · [English](MIGRATION_EN.md) · [설정과 사용 가이드](REFERENCE.md) · [변경 이력](../CHANGELOG.md)

1.x를 쓰는 프로젝트를 위한 안내입니다. `templateDir`에 직접 만든 헬퍼 모듈을 지정한
경우도 다룹니다. 단계는 하나씩 나눠서 할 수 있고, 각 단계가 끝나면 타입 검사가 통과합니다.

[시작 전](#시작-전) · [예전 생성 파일](#1-예전-생성-파일-넘겨받기) · [직접 만든 헬퍼 모듈](#2-직접-만든-헬퍼-모듈) · [mutation 변수](#3-mutation-변수) · [쿼리 키](#4-쿼리-키와-저장된-캐시) · [기본값](#5-더-이상-강제하지-않는-기본값)

## 시작 전

- Node 22 이상, TanStack Query 5.102.8 이상이 필요합니다.
- 2.2.0 이상을 설치합니다. 여기서 설명하는 `--adopt-legacy`, `mutationVariables`,
  `RQH_KEY_VERSION`, 헬퍼 모듈 검사는 2.0과 2.1에는 없습니다.

## 1. 예전 생성 파일 넘겨받기

1.x가 만든 파일에는 소유 표시가 없어서 2.x가 덮어쓰기를 거부합니다.

```text
Refusing to overwrite 12 unowned file(s), for example: src/options/users/apiOptions.ts. If 1.x generated them, run generate --adopt-legacy; otherwise move them aside.
```

`--adopt-legacy`를 붙여 한 번 생성합니다.

```sh
npx react-query-helper generate --adopt-legacy
```

파일의 모든 문장이 1.x가 쓰던 형태일 때만 넘겨받습니다. import,
`export const <이름>Key = [...] as const`, `helper(<이름>Key, <이름>)` 형태의 헬퍼 호출,
1.3의 `<이름>MutationVariables` 타입이 그 형태입니다. 이런 파일은 2.x 소유 표시와 함께
다시 쓰고, 원본 소스가 없어진 파일은 지웁니다. 손으로 추가한 함수처럼 다른 내용이 있는
파일은 건드리지 않고 지금처럼 소유 표시가 없다고 알립니다.

한 번 실행하면 모든 파일에 소유 표시가 생기므로 그 뒤에는 옵션이 필요 없습니다. 출력
폴더를 커밋하지 않는 팀이라면 모두가 한 번씩 실행할 때까지 생성 스크립트에 옵션을 넣어 둡니다.

## 2. 직접 만든 헬퍼 모듈

`templateDir`은 생성 파일이 `queryOption`, `mutationOption`, `infiniteOption`을 가져오는
모듈입니다. 직접 만든 모듈을 쓰면 생성된 호출이 그 함수 시그니처와 맞아야 합니다.
2.x가 생성하는 호출은 다음과 같습니다.

| 함수                                       | 생성되는 호출                                                      |
| ------------------------------------------ | ------------------------------------------------------------------ |
| 쿼리, 무한 쿼리                            | `helper(key, fn)`                                                  |
| 인자가 없거나 하나인 mutation              | `helper(key, fn)`                                                  |
| 인자가 여럿인 mutation, 기본값(`"object"`) | `helper<Args, Result, Variables>(key, fn, { mapVariablesToArgs })` |
| 인자가 여럿인 mutation, `"first-arg"`      | `helper(key, fn, { variablesMode: "first-arg" })`                  |
| 인자가 여럿인 mutation, `"tuple"`          | `helper(key, fn, { variablesMode: "tuple" })`                      |

1.x는 항상 `helper(key, fn)`만 생성했습니다. 그래서 1.x용 `mutationOption`은 타입 인자가
둘, 인자가 둘이고, 2.x 기본 출력은 인자가 여럿인 mutation마다
"Expected 2 type arguments, but got 3" 오류를 냅니다.

### 가장 작은 변경: 1.x 호출 형식 유지

헬퍼가 mutation 변수를 API 함수의 첫 인자로 넘기는 구조라면
`mutationVariables: "first-arg"`를 설정하고([3절](#3-mutation-변수)) 세 번째 인자만 받으면 됩니다.

```ts
// 변경 전 (1.x)
export const mutationOption =
  <TArgs extends unknown[], TResult>(
    key: readonly unknown[],
    fn: (...args: TArgs) => Promise<TResult>,
  ) =>
  () => ({
    mutationKey: key,
    mutationFn: (variables: TArgs[0]) =>
      fn(...([variables] as unknown as TArgs)),
  });
```

```ts
// 변경 후: 인자 하나 추가, 동작은 같음
export const mutationOption =
  <TArgs extends unknown[], TResult>(
    key: readonly unknown[],
    fn: (...args: TArgs) => Promise<TResult>,
    _config?: { variablesMode: "first-arg" | "tuple" },
  ) =>
  () => ({
    mutationKey: key,
    mutationFn: (variables: TArgs[0]) =>
      fn(...([variables] as unknown as TArgs)),
  });
```

### 전체 계약

기본값인 객체 변수를 쓰려면 세 번째 타입 인자와 mapper를 받습니다.

```ts
import type { MutationVariables } from "@uiwwsw/react-query-helper";

export const mutationOption =
  <TArgs extends unknown[], TResult, TVariables = MutationVariables<TArgs>>(
    key: readonly unknown[],
    fn: (...args: TArgs) => Promise<TResult>,
    config?:
      | { mapVariablesToArgs: (variables: TVariables) => TArgs }
      | { variablesMode: "tuple" | "first-arg" },
  ) =>
  () => ({
    mutationKey: key,
    mutationFn: (variables: TVariables) => {
      const args =
        config && "mapVariablesToArgs" in config
          ? config.mapVariablesToArgs(variables)
          : config?.variablesMode === "tuple"
            ? (variables as unknown as TArgs)
            : ([variables] as unknown as TArgs);
      return fn(...args);
    },
  });
```

모듈이 쿼리 쪽만 바꾼다면 mutation 헬퍼는 다시 구현하지 말고 내장 헬퍼를 그대로 내보냅니다.

```ts
export { mutationOption } from "@uiwwsw/react-query-helper";
```

### `tsc` 전에 모듈 검사하기

패키지가 계약을 타입으로 내보냅니다. 헬퍼 모듈에 한 줄을 추가합니다.

```ts
import type { TemplateContract } from "@uiwwsw/react-query-helper";

({ queryOption, mutationOption, infiniteOption }) satisfies TemplateContract;
```

`satisfies`는 전체 계약을 검사합니다. 인자와 옵션의 타입, 그리고 `mutationOption`이
세 번째 인자를 받는지를 봅니다. 위의 가장 작은 변경처럼 `{ variablesMode }`만 처리하는
모듈은 통과하지 못합니다. 그런 모듈은 출력에 mapper 호출이 없는 동안에만 맞습니다.
"타입 인자를 셋 받는다"는 TypeScript의 대입 규칙으로 표현할 수 없습니다.

이 두 빈틈은 CLI가 메웁니다. `generate`를 실행할 때와 `watch`를 시작할 때, 실제 출력에
들어 있는 호출 형태만 골라 예시 호출을 모듈에 대고 컴파일하고, 맞지 않는 점을 앱 코드
타입 검사 전에 출력합니다.

```text
templateDir "@/lib/query/options" does not accept the helper calls this version generates:
  Expected 2 type arguments, but got 3.
```

| `template.contractCheck` | 동작                                     |
| ------------------------ | ---------------------------------------- |
| `"warn"` (기본값)        | 맞지 않는 점을 출력하고 생성은 계속      |
| `"error"`                | 출력하고 파일을 쓰지 않은 채 종료 코드 1 |
| `"off"`                  | 검사하지 않음                            |

검사는 가장 가까운 `tsconfig.json`으로 alias를 해석합니다. 거기서 모듈을 찾을 수 없으면
(예: references만 나열한 `tsconfig.json`) 검사를 건너뛰고 그 사실을 알립니다. 내장 헬퍼를
쓰거나 `customTemplatePath`를 쓰는 경우에는 실행하지 않습니다.

## 3. mutation 변수

인자가 여럿인 API 함수에서 `mutate()`가 무엇을 받을지 `template.mutationVariables`로 고릅니다.

```ts
// libs/users/api.ts
export const updateUser = (
  body: { id: string; name: string },
  config?: RequestConfig,
) => http.put("/users/" + body.id, body, config);
export const moveUser = (id: string, teamId: string) =>
  http.post("/users/" + id + "/move", { teamId });
```

| 설정                | `updateUser`               | `moveUser`                           |
| ------------------- | -------------------------- | ------------------------------------ |
| `"object"` (기본값) | `mutate({ body, config })` | `mutate({ id, teamId })`             |
| `"first-arg"`       | `mutate(body)`             | `mutate({ id, teamId })` (기본 형식) |
| `"tuple"`           | `mutate([body, config])`   | `mutate([id, teamId])`               |

`"first-arg"`가 1.x 호출 형식입니다. 변수는 첫 인자이고 나머지는 넘기지 않습니다. 첫 인자
뒤의 인자가 모두 선택 인자일 때만 적용됩니다. `moveUser`처럼 필수 인자가 있으면 그 함수는
기본 형식으로 생성되고, 생성 파일의 해당 함수 위에 주석으로 표시됩니다.

```ts
// rqh.config.ts
export default {
  sourceDir: "./libs",
  outputDir: "./src/options",
  template: { mutationVariables: "first-arg" },
} satisfies AutoQueryConfig;
```

객체 변수로 단계적으로 옮기려면 먼저 `"first-arg"`로 기존 호출부가 그대로 컴파일되게 하고,
새 형식을 먼저 쓰고 싶은 곳은 `.withOptions({ mapVariablesToArgs })`로 기능 단위로 바꾼 뒤,
마지막에 설정을 지웁니다.

인자가 하나인 함수는 어느 설정에서나 `mutate(body)`입니다. 배열 인자 하나는 그대로 한
인자로 전달되고 더 이상 펼쳐지지 않습니다.

## 4. 쿼리 키와 저장된 캐시

| `users/api.ts#getUser("1")` 기준 | 1.x                         | 2.x                                              |
| -------------------------------- | --------------------------- | ------------------------------------------------ |
| 키 상수 `getUserKey`             | `["users", "getUser"]`      | `["users", "api", "getUser"]`                    |
| 쿼리 키                          | `["users", "getUser", "1"]` | `["users", "api", "getUser", "query", ["1"]]`    |
| 무한 쿼리 키                     | 쿼리 키와 같음              | `["users", "api", "getUser", "infinite", ["1"]]` |

생성된 상수로 하는 무효화는 그대로 동작합니다. `getUserKey`가 여전히 두 키의 앞부분이기
때문입니다. 손으로 쓴 키는 새 형태로 고쳐야 합니다.

1.x에서 저장한 캐시에는 예전 키가 들어 있습니다. `RQH_KEY_VERSION`은 생성되는 키 형태가
바뀔 때마다 바뀌는 값이라 persister의 buster로 쓸 수 있습니다.

```ts
import { RQH_KEY_VERSION } from "@uiwwsw/react-query-helper";

persistQueryClient({ queryClient, persister, buster: RQH_KEY_VERSION });
```

이미 buster를 쓰고 있다면 뒤에 붙입니다: `buster: appVersion + "-" + RQH_KEY_VERSION`.
이 상수는 생성기와 내장 헬퍼의 키 형태를 나타냅니다. `keyStyle`을 바꾸거나 직접 만든 헬퍼
모듈이 키를 다르게 만든다면 그만큼은 buster를 직접 바꿔야 합니다.

## 5. 더 이상 강제하지 않는 기본값

1.x 헬퍼는 쿼리에 `gcTime: Infinity`와 `refetchOnWindowFocus: false`를, 무한 쿼리에
`staleTime: Infinity`를 넣었습니다. 2.x는 `QueryClient` 설정에 맡깁니다. 예전 동작을
유지하려면 한 번만 지정합니다.

```ts
new QueryClient({
  defaultOptions: {
    queries: { gcTime: Infinity, refetchOnWindowFocus: false },
  },
});
```

## 체크리스트

1. 2.2.0 이상을 설치합니다.
2. `npx react-query-helper generate --adopt-legacy`를 실행합니다.
3. 직접 만든 헬퍼 모듈이 있으면 CLI가 알려 주는 내용을 보고 모듈을 고치거나, `mutationVariables: "first-arg"`를 설정하고 세 번째 인자를 추가합니다.
4. 타입 검사를 돌리고 손으로 쓴 키를 고칩니다.
5. persister buster에 `RQH_KEY_VERSION`을 넣거나 저장된 캐시를 비웁니다.
6. 강제 캐시 설정에 기대고 있었다면 `QueryClient` 기본값을 지정합니다.
