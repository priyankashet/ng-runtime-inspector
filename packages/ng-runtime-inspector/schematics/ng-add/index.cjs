'use strict';

function addImport(content) {
  if (content.includes("from 'ng-runtime-inspector'") || content.includes('from "ng-runtime-inspector"')) return content;
  const importLine = "import { provideNgRuntimeInspector } from 'ng-runtime-inspector';\n";
  const imports = [...content.matchAll(/^import .*?;\s*$/gm)];
  if (imports.length) {
    const last = imports[imports.length - 1];
    const index = last.index + last[0].length;
    return content.slice(0, index) + '\n' + importLine + content.slice(index);
  }
  return importLine + content;
}

function addProvider(content) {
  if (content.includes('provideNgRuntimeInspector(')) return { content, changed: false };
  const providersArray = /(providers\s*:\s*\[)/m;
  if (providersArray.test(content)) {
    return { content: content.replace(providersArray, '$1\n    provideNgRuntimeInspector(),'), changed: true };
  }
  const appConfigObject = /(export\s+const\s+\w+\s*:\s*ApplicationConfig\s*=\s*\{)/m;
  if (appConfigObject.test(content)) {
    return { content: content.replace(appConfigObject, '$1\n  providers: [provideNgRuntimeInspector()],'), changed: true };
  }
  return { content, changed: false };
}

module.exports = function ngAdd() {
  return (tree, context) => {
    const candidates = [
      '/src/app/app.config.ts',
    ];
    const target = candidates.find((file) => tree.exists(file));
    if (!target) {
      context.logger.warn('ng-runtime-inspector: Could not find src/app/app.config.ts. Add provideNgRuntimeInspector() manually to the standalone application providers; see the package README.');
      return tree;
    }
    const original = tree.read(target).toString('utf8');
    const result = addProvider(original);
    if (!result.changed) {
      context.logger.info('ng-runtime-inspector: Provider already exists or no providers array was found. No file was changed.');
      return tree;
    }
    tree.overwrite(target, addImport(result.content));
    context.logger.info(`ng-runtime-inspector: Added provideNgRuntimeInspector() to ${target}.`);
    context.logger.info('For HTTP request telemetry, also add ngRuntimeInspectorInterceptor to provideHttpClient(withInterceptors([...])).');
    return tree;
  };
};
