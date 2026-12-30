// Dependency-free source verification when npm access is unavailable.
// Node 24+ strips TypeScript; this hook resolves the source's build-oriented imports.
import { registerHooks } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
registerHooks({
  resolve(specifier, context, nextResolve) {
    try { return nextResolve(specifier, context); }
    catch (error) {
      if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier)) return nextResolve(specifier + '.ts', context);
      throw error;
    }
  },
  load(url, context, nextLoad) {
    const result = nextLoad(url, context);
    if (url.endsWith('/src/diagnostics.ts') && result.format === 'module-typescript') {
      // The compiled CommonJS module normally gets __dirname from Node.
      // Point the source-only run at tools, where the collector is maintained.
      const tools = dirname(fileURLToPath(new URL('../tools/collect-windows.ps1', url)));
      return { ...result, source: `const __dirname = ${JSON.stringify(tools)};\n` + result.source };
    }
    return result;
  }
});
