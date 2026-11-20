// Load the same TypeScript modules and @/ paths that the application uses.
process.env.APP_AI_MODE = 'fixture';
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
const source = path.resolve(__dirname, '../src');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (name, ...args) {
  return resolve.call(this, name.startsWith('@/') ? path.join(source, name.slice(2)) : name, ...args);
};
// Component behavior tests run in Node. The production browser suite loads the real stylesheets.
require.extensions['.module.css'] = function (mod) {
  mod.exports = {};
};
for (const ext of ['.ts', '.tsx']) {
  require.extensions[ext] = function (mod, file) {
    const output = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
      fileName: file, compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true }
    });
    mod._compile(output.outputText, file);
  };
}
