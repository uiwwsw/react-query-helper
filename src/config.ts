import type { AnalyzerConfig } from "./core/analyzer.js";
import type { TemplateConfig } from "./core/generator.js";

export interface AutoQueryConfig {
  sourceDir: string;
  outputDir: string;
  templateDir?: string;
  sourceImportAlias?: string;
  ignoredFiles?: string[];
  analyzer?: AnalyzerConfig;
  template?: TemplateConfig;
  customAnalyzerPath?: string;
  customTemplatePath?: string;
  /** Write rqhRoutes.ts: generated keys paired with API paths. */
  routes?: boolean;
  /** Next-test-mode mock files: create skeletons, check paths. */
  mocks?: { dir: string };
}
