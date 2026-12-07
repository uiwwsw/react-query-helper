import { resolve } from "node:path";
import ts from "typescript";
import { analyzeSource } from "./core/analyzer.js";
import { generateOptionsCode } from "./core/generator.js";
import type { ResolvedAutoQueryConfig } from "./config-loader.js";

const probeName = "__rqhContractProbeApi";
// One function per call form the generator can emit.
const probeApi = `export const getProbe = async (id: string) => ({ id });
export const createProbe = async (body: { name: string }) => ({ ok: true, body });
export const updateProbe = async (id: string, body: { name: string }) => ({ id, body });
export const patchProbe = async (body: { name: string }, config?: { retry?: number }) => ({ body, config });
export const removeProbes = async (...ids: string[]) => ids.length;
`;
const forms = [
  "mapVariablesToArgs:",
  'variablesMode: "tuple"',
  'variablesMode: "first-arg"',
];
const formOf = (code: string) => forms.find((form) => code.includes(form));
const unresolved = new Set([2307, 2792]);

export type ContractResult = {
  status: "ok" | "skipped" | "mismatch";
  messages: string[];
};

/**
 * Compiles sample generated calls against the user's helper module, in memory.
 * Only call forms present in `outputs` are probed, so a module that handles
 * just the forms in use is not reported.
 */
export function checkTemplateContract(
  config: ResolvedAutoQueryConfig,
  templateImportPath: string,
  outputs: Iterable<string>,
): ContractResult {
  if (
    config.template?.contractCheck === "off" ||
    config.resolvedCustomTemplatePath ||
    config.templateDir === "@uiwwsw/react-query-helper"
  )
    return { status: "skipped", messages: [] };
  try {
    const used = new Set<string>();
    for (const output of outputs)
      for (const form of forms) if (output.includes(form)) used.add(form);
    const template = {
      ...config.template,
      artifactsByName: undefined,
      artifactStrategy: "smart" as const,
    };
    const generateProbe = (infos: ReturnType<typeof analyzeSource>) =>
      generateOptionsCode(infos, `./${probeName}`, {
        keySegments: [],
        fileName: probeName,
        templateImportPath,
        template,
      });
    const infos = analyzeSource(`${probeName}.ts`, probeApi).filter((info) => {
      const form = formOf(generateProbe([info]));
      return !form || used.has(form);
    });
    const files = new Map([
      [resolve(config.resolvedOutputDir, `${probeName}.ts`), probeApi],
      [
        resolve(config.resolvedOutputDir, `${probeName}Options.ts`),
        generateProbe(infos),
      ],
    ]);
    const [, optionsPath] = [...files.keys()] as [string, string];

    const tsconfig = ts.findConfigFile(config.configDir, ts.sys.fileExists);
    const parsed = tsconfig
      ? ts.getParsedCommandLineOfConfigFile(
          tsconfig,
          {},
          {
            ...ts.sys,
            onUnRecoverableConfigFileDiagnostic: () => {},
          },
        )
      : undefined;
    const options: ts.CompilerOptions = {
      ...(parsed?.options ?? {
        strict: true,
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext,
        moduleResolution: ts.ModuleResolutionKind.Bundler,
      }),
      noEmit: true,
      skipLibCheck: true,
      incremental: false,
      composite: false,
      declaration: false,
      tsBuildInfoFile: undefined,
    };
    const host = ts.createCompilerHost(options);
    const { fileExists, readFile, getSourceFile, directoryExists } = host;
    // The output directory may not exist yet on a first run.
    const outputDir = resolve(config.resolvedOutputDir);
    host.directoryExists = (name) =>
      resolve(name) === outputDir ||
      (directoryExists?.call(host, name) ?? true);
    host.fileExists = (name) =>
      files.has(resolve(name)) || fileExists.call(host, name);
    host.readFile = (name) =>
      files.get(resolve(name)) ?? readFile.call(host, name);
    host.getSourceFile = (name, version, ...rest) => {
      const text = files.get(resolve(name));
      return text === undefined
        ? getSourceFile.call(host, name, version, ...rest)
        : ts.createSourceFile(name, text, version, true);
    };
    const program = ts.createProgram([optionsPath], options, host);
    const diagnostics = [
      ...program.getSyntacticDiagnostics(),
      ...program.getSemanticDiagnostics(),
    ].filter(
      (diagnostic) =>
        diagnostic.file &&
        resolve(diagnostic.file.fileName) === optionsPath &&
        // A ".ts" import extension is a project setting, not a helper mismatch.
        diagnostic.code !== 5097,
    );
    if (diagnostics.some((diagnostic) => unresolved.has(diagnostic.code)))
      return {
        status: "skipped",
        messages: [
          `Could not resolve ${templateImportPath} from the nearest tsconfig.json; helper module check skipped.`,
        ],
      };
    const messages = [
      ...new Set(
        diagnostics.map(
          (diagnostic) =>
            ts
              .flattenDiagnosticMessageText(diagnostic.messageText, "\n")
              .split("\n")[0]!,
        ),
      ),
    ].slice(0, 5);
    return { status: messages.length ? "mismatch" : "ok", messages };
  } catch (error) {
    return {
      status: "skipped",
      messages: [
        `Helper module check skipped: ${error instanceof Error ? error.message : String(error)}`,
      ],
    };
  }
}
